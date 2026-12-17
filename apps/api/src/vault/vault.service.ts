import {
  BadRequestException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, mongo } from 'mongoose';
import {
  VAULT_FOLDERS,
  VaultDocument,
  VaultSettings,
} from './schemas/vault-document.schema';
import {
  CreateVaultDocDto,
  UpdateVaultDocDto,
  VaultFolderDefDto,
} from './dto/vault.dto';
import { masterKeyFrom, open, openText, seal, sealText } from './vault-crypto';
import { nextExpiryRemind } from '../reminders/next-remind';
import { queryWords } from '../common/text-search';

export const MAX_VAULT_FILE = 10 * 1024 * 1024;
const TYPES: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};
const ext = (n: string) =>
  n.lastIndexOf('.') === -1 ? '' : n.slice(n.lastIndexOf('.')).toLowerCase();
const objectId = (id: string) => {
  if (!mongo.ObjectId.isValid(id)) throw new NotFoundException('Not found');
  return new mongo.ObjectId(id);
};

/**
 * 🗂️ The Documents vault: encrypted files + encrypted number/notes, per user.
 * 🔒 Every query filters by userId; files are sealed BEFORE they reach the database.
 */
@Injectable()
export class VaultService {
  private readonly master: Buffer | null;

  constructor(
    config: ConfigService,
    @InjectModel(VaultDocument.name)
    private readonly model: Model<VaultDocument>,
    @InjectModel(VaultSettings.name)
    private readonly settings: Model<VaultSettings>,
    @InjectConnection() private readonly connection: Connection,
  ) {
    this.master = masterKeyFrom(config.get<string>('VAULT_MASTER_KEY'));
  }

  get ready() {
    return !!this.master;
  }

  private key(): Buffer {
    if (!this.master)
      throw new ServiceUnavailableException(
        'The vault is not set up yet (missing master key).',
      );
    return this.master;
  }

  private get bucket() {
    return new mongo.GridFSBucket(this.connection.db!, {
      bucketName: 'vault_files',
    });
  }

  /** what the app sees: secret opened, no file keys */
  private view(
    d: VaultDocument & { _id: unknown; createdAt?: Date; updatedAt?: Date },
  ) {
    let number = '';
    let notes = '';
    if (d.secret) {
      try {
        ({ number = '', notes = '' } = JSON.parse(
          openText(this.key(), d.secret),
        ) as { number?: string; notes?: string });
      } catch {
        notes = '⚠️ could not be decrypted';
      }
    }
    return {
      _id: String(d._id),
      title: d.title,
      folder: d.folder,
      number,
      notes,
      issuedAt: d.issuedAt,
      expiresAt: d.expiresAt,
      files: d.files.map((f) => ({
        _id: String(f._id),
        name: f.name,
        mimeType: f.mimeType,
        size: f.size,
        addedAt: f.addedAt,
      })),
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    };
  }

  private secretOf(number?: string, notes?: string) {
    const n = number?.trim() ?? '';
    const t = notes?.trim() ?? '';
    return n || t
      ? sealText(this.key(), JSON.stringify({ number: n, notes: t }))
      : undefined;
  }

  async list(userId: string, folder?: string) {
    this.key();
    const docs = await this.model
      .find({ userId, ...(folder ? { folder } : {}) })
      .sort({ updatedAt: -1 })
      .limit(500)
      .lean();
    return docs.map((d) => this.view(d));
  }

  /** 📁 the user's own folders (name + emoji logo) */
  private async customFolders(userId: string) {
    const s = await this.settings.findOne({ userId }).lean();
    return (s?.folders ?? []).map((f) => ({ name: f.name, emoji: f.emoji }));
  }

  /** a document can only go into a built-in folder or one of YOUR folders */
  private async checkFolder(userId: string, folder: string) {
    const f = folder.trim();
    if ((VAULT_FOLDERS as readonly string[]).includes(f)) return f;
    const mine = await this.customFolders(userId);
    const hit = mine.find((m) => m.name.toLowerCase() === f.toLowerCase());
    if (!hit) throw new BadRequestException(`No folder called "${f}".`);
    return hit.name;
  }

  /**
   * ✏️ save the user's folder list. Names are tidied, built-in names and repeats dropped.
   * Documents in a folder that was removed move to "Other" — nothing is lost.
   */
  async setFolders(userId: string, input: VaultFolderDefDto[]) {
    const taken = new Set(VAULT_FOLDERS.map((f) => f.toLowerCase()));
    const folders: { name: string; emoji: string }[] = [];
    for (const f of input) {
      const name = f.name.replace(/\s+/g, ' ').trim().slice(0, 30);
      const emoji = f.emoji.trim() || '📁';
      if (!name || taken.has(name.toLowerCase())) continue;
      taken.add(name.toLowerCase());
      folders.push({ name, emoji });
    }
    await this.settings.updateOne(
      { userId },
      { $set: { folders } },
      { upsert: true },
    );
    const moved = await this.model.updateMany(
      {
        userId,
        folder: { $nin: [...VAULT_FOLDERS, ...folders.map((f) => f.name)] },
      },
      { $set: { folder: 'Other' } },
    );
    return { customFolders: folders, moved: moved.modifiedCount };
  }

  /**
   * 🔎 for the app-wide search: title, folder, file names, number, notes.
   * Number + notes are encrypted, so they're opened in memory here (your docs only) —
   * the result says WHAT matched, never the secret itself.
   */
  async search(userId: string, q: string, limit = 6) {
    if (!this.master) return [];
    const words = queryWords(q).map((w) => w.toLowerCase());
    if (!words.length) return [];
    const compact = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
    const docs = await this.model
      .find({ userId })
      .select('title folder files.name secret expiresAt updatedAt')
      .sort({ updatedAt: -1 })
      .limit(500)
      .lean();
    const out: {
      _id: string;
      title: string;
      folder: string;
      matched: string[];
      expiresAt?: Date;
    }[] = [];
    for (const d of docs) {
      let number = '';
      let notes = '';
      if (d.secret) {
        try {
          ({ number = '', notes = '' } = JSON.parse(
            openText(this.key(), d.secret),
          ) as { number?: string; notes?: string });
        } catch {
          /* unreadable → title / files only */
        }
      }
      const fields: [string, string][] = [
        ['title', d.title],
        ['folder', d.folder],
        ...d.files.map((f): [string, string] => [`file: ${f.name}`, f.name]),
        ['notes', notes],
      ];
      // a word matches the number with or without spaces / dashes ("1234 5678" ↔ "12345678")
      const hit = (w: string, label: string, text: string) =>
        label === 'number'
          ? !!number && compact(number).includes(compact(w))
          : text.toLowerCase().includes(w);
      fields.push(['number', number]);
      if (!words.every((w) => fields.some(([l, t]) => hit(w, l, t)))) continue;
      const matched = fields
        .filter(([l, t]) => l !== 'title' && words.some((w) => hit(w, l, t)))
        .map(([l]) => l);
      out.push({
        _id: String(d._id),
        title: d.title,
        folder: d.folder,
        matched,
        expiresAt: d.expiresAt,
      });
      if (out.length >= limit) break;
    }
    return out;
  }

  /** counts per folder + what expires in the next 60 days */
  async summary(userId: string) {
    const [folders, soon, customFolders] = await Promise.all([
      this.model.aggregate<{ _id: string; count: number }>([
        { $match: { userId } },
        { $group: { _id: '$folder', count: { $sum: 1 } } },
      ]),
      this.model
        .find({
          userId,
          expiresAt: { $lte: new Date(Date.now() + 60 * 86_400_000) },
        })
        .select('title folder expiresAt')
        .sort({ expiresAt: 1 })
        .limit(10)
        .lean(),
      this.customFolders(userId),
    ]);
    return {
      ready: this.ready,
      customFolders,
      folders: Object.fromEntries(folders.map((f) => [f._id, f.count])),
      expiringSoon: soon.map((d) => ({
        _id: String(d._id),
        title: d.title,
        folder: d.folder,
        expiresAt: d.expiresAt,
      })),
    };
  }

  async get(userId: string, id: string) {
    const d = await this.model.findOne({ _id: objectId(id), userId }).lean();
    if (!d) throw new NotFoundException('Not found');
    return this.view(d);
  }

  async create(userId: string, dto: CreateVaultDocDto) {
    const folder = await this.checkFolder(userId, dto.folder ?? 'Other');
    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : undefined;
    const doc = await this.model.create({
      userId,
      title: dto.title.trim(),
      folder,
      secret: this.secretOf(dto.number, dto.notes),
      issuedAt: dto.issuedAt ? new Date(dto.issuedAt) : undefined,
      expiresAt,
      nextRemindAt: expiresAt
        ? nextExpiryRemind(expiresAt, new Date())
        : undefined,
    });
    return this.view(doc.toObject());
  }

  async update(userId: string, id: string, dto: UpdateVaultDocDto) {
    const doc = await this.model.findOne({ _id: objectId(id), userId });
    if (!doc) throw new NotFoundException('Not found');
    if (dto.title !== undefined) doc.title = dto.title.trim();
    if (dto.folder !== undefined)
      doc.folder = await this.checkFolder(userId, dto.folder);
    if (dto.number !== undefined || dto.notes !== undefined) {
      const cur = this.view(doc.toObject());
      doc.secret = this.secretOf(
        dto.number ?? cur.number,
        dto.notes ?? cur.notes,
      );
    }
    if (dto.issuedAt !== undefined)
      doc.issuedAt = dto.issuedAt ? new Date(dto.issuedAt) : undefined;
    if (dto.expiresAt !== undefined) {
      doc.expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : undefined;
      doc.nextRemindAt = doc.expiresAt
        ? nextExpiryRemind(doc.expiresAt, new Date())
        : undefined;
    }
    await doc.save();
    return this.view(doc.toObject());
  }

  async remove(userId: string, id: string) {
    const doc = await this.model.findOne({ _id: objectId(id), userId }).lean();
    if (!doc) throw new NotFoundException('Not found');
    for (const f of doc.files)
      await this.bucket.delete(new mongo.ObjectId(f.fileId)).catch(() => {});
    await this.model.deleteOne({ _id: doc._id, userId });
    return { deleted: true };
  }

  /** 📎 add a photo / scan / PDF — encrypted before it's stored */
  async addFile(
    userId: string,
    id: string,
    file: { originalname: string; buffer: Buffer; size: number },
  ) {
    const mimeType = TYPES[ext(file.originalname)];
    if (!mimeType)
      throw new BadRequestException(
        'Add a PDF or a photo (JPG, PNG, WEBP, HEIC).',
      );
    if (file.size > MAX_VAULT_FILE)
      throw new PayloadTooLargeException('Max 10 MB per file.');
    const doc = await this.model.findOne({ _id: objectId(id), userId });
    if (!doc) throw new NotFoundException('Not found');
    if (doc.files.length >= 10)
      throw new BadRequestException('Max 10 files per document.');
    const sealed = seal(this.key(), file.buffer);
    const fileId = await new Promise<string>((resolve, reject) => {
      const up = this.bucket.openUploadStream('vault.bin', {
        metadata: { userId },
      }); // no real name in GridFS
      up.once('error', reject);
      up.once('finish', () => resolve(up.id.toString()));
      up.end(sealed.data);
    });
    doc.files.push({
      fileId,
      name: file.originalname.slice(0, 120),
      mimeType,
      size: file.size,
      iv: sealed.iv,
      tag: sealed.tag,
      key: sealed.key,
    } as never);
    await doc.save();
    return this.view(doc.toObject());
  }

  /** 👁 open one file: read the ciphertext, decrypt in memory */
  async readFile(userId: string, id: string, fileRef: string) {
    const doc = await this.model.findOne({ _id: objectId(id), userId }).lean();
    const f = doc?.files.find((x) => String(x._id) === String(fileRef));
    if (!doc || !f) throw new NotFoundException('Not found');
    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      this.bucket
        .openDownloadStream(new mongo.ObjectId(f.fileId))
        .on('data', (c: Buffer) => chunks.push(c))
        .once('error', reject)
        .once('end', () => resolve());
    });
    return {
      name: f.name,
      mimeType: f.mimeType,
      data: open(this.key(), {
        data: Buffer.concat(chunks),
        iv: f.iv,
        tag: f.tag,
        key: f.key,
      }),
    };
  }

  async removeFile(userId: string, id: string, fileRef: string) {
    const doc = await this.model.findOne({ _id: objectId(id), userId });
    const f = doc?.files.find((x) => String(x._id) === String(fileRef));
    if (!doc || !f) throw new NotFoundException('Not found');
    await this.bucket.delete(new mongo.ObjectId(f.fileId)).catch(() => {});
    doc.files = doc.files.filter(
      (x) => String(x._id) !== String(fileRef),
    ) as never;
    await doc.save();
    return this.view(doc.toObject());
  }
}
