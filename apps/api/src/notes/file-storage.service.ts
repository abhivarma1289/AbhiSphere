import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, mongo } from 'mongoose';
import type { Readable } from 'node:stream';

/**
 * Keeps the ORIGINAL uploaded files (PDF, photo, DOCX…) in MongoDB GridFS.
 * GridFS = a file split into 255 KB pieces inside the same database
 * (collections note_files.files + note_files.chunks) — no extra service, backed up with the notes.
 * 🔒 Every file carries metadata.userId and every read/delete filters by it.
 */
@Injectable()
export class FileStorageService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  private get bucket() {
    return new mongo.GridFSBucket(this.connection.db!, {
      bucketName: 'note_files',
    });
  }

  /** Save bytes → returns the new file id. */
  save(userId: string, fileName: string, buffer: Buffer): Promise<string> {
    return new Promise((resolve, reject) => {
      const upload = this.bucket.openUploadStream(fileName, {
        metadata: { userId },
      });
      upload.once('error', reject);
      upload.once('finish', () => resolve(upload.id.toString()));
      upload.end(buffer);
    });
  }

  /** Open MY file for reading (404 if it doesn't exist or isn't mine). */
  async open(
    userId: string,
    fileId: string,
  ): Promise<{ stream: Readable; length: number }> {
    const _id = toObjectId(fileId);
    const [file] = await this.bucket
      .find({ _id, 'metadata.userId': userId })
      .limit(1)
      .toArray();
    if (!file) throw new NotFoundException('Original file not found');
    return { stream: this.bucket.openDownloadStream(_id), length: file.length };
  }

  /** Delete MY file (silently ignores "already gone"). */
  async remove(userId: string, fileId: string): Promise<void> {
    const _id = toObjectId(fileId);
    const [file] = await this.bucket
      .find({ _id, 'metadata.userId': userId })
      .limit(1)
      .toArray();
    if (file) await this.bucket.delete(_id);
  }
}

function toObjectId(id: string): mongo.ObjectId {
  if (!mongo.ObjectId.isValid(id)) {
    throw new NotFoundException('Original file not found');
  }
  return new mongo.ObjectId(id);
}
