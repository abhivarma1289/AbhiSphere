import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export const VAULT_FOLDERS = [
  'Identity',
  'Education',
  'Medical',
  'Finance',
  'Insurance',
  'Vehicle',
  'Property',
  'Other',
] as const;
export type VaultFolder = (typeof VAULT_FOLDERS)[number];

/** One encrypted file (a photo / scan / PDF) of a document — the bytes live encrypted in GridFS "vault_files". */
@Schema()
export class VaultFile {
  _id: Types.ObjectId;

  @Prop({ required: true })
  fileId: string; // GridFS id (ciphertext)

  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  mimeType: string;

  @Prop({ required: true })
  size: number; // original size

  @Prop({ required: true })
  iv: string;

  @Prop({ required: true })
  tag: string;

  @Prop({ required: true })
  key: string; // this file's key, wrapped with the master key

  @Prop({ default: () => new Date() })
  addedAt: Date;
}
export const VaultFileSchema = SchemaFactory.createForClass(VaultFile);

/**
 * 🗂️ A document in the vault (N8): "PAN card", "Car RC", "Health insurance 2026".
 * Readable: title, folder, dates (needed for the list + expiry reminders).
 * ENCRYPTED: the files, and `secret` = { number, notes }.
 * Never sent to the AI, never in search.
 */
@Schema({ timestamps: true, collection: 'vault_documents' })
export class VaultDocument {
  @Prop({ required: true, index: true })
  userId: string;

  @Prop({ required: true, trim: true })
  title: string;

  /** a built-in folder (VAULT_FOLDERS) or one of the user's own (VaultSettings.folders) */
  @Prop({ required: true, trim: true, maxlength: 30, default: 'Other' })
  folder: string;

  @Prop()
  secret?: string; // sealText({ number, notes })

  @Prop({ type: Date })
  issuedAt?: Date;

  @Prop({ type: Date })
  expiresAt?: Date;

  @Prop({ type: [VaultFileSchema], default: [] })
  files: VaultFile[];

  /** ⏰ expiry reminders: 30 / 7 / 1 days before + on the day (Wave 5 engine) */
  @Prop({ type: Date })
  nextRemindAt?: Date;
}
export const VaultDocumentSchema = SchemaFactory.createForClass(VaultDocument);
VaultDocumentSchema.index({ userId: 1, folder: 1, updatedAt: -1 });
VaultDocumentSchema.index(
  { nextRemindAt: 1 },
  { partialFilterExpression: { nextRemindAt: { $exists: true } } },
);

/** 📁 a folder the user made: "Pets 🐶", "Kids 🧒" — name + an emoji as its logo */
@Schema({ _id: false })
export class VaultFolderDef {
  @Prop({ required: true, trim: true, maxlength: 30 })
  name: string;

  @Prop({ required: true, maxlength: 16 })
  emoji: string;
}
export const VaultFolderDefSchema =
  SchemaFactory.createForClass(VaultFolderDef);

@Schema({ timestamps: true, collection: 'vault_settings' })
export class VaultSettings {
  @Prop({ required: true, unique: true })
  userId: string;

  @Prop({ type: [VaultFolderDefSchema], default: [] })
  folders: VaultFolderDef[];
}
export const VaultSettingsSchema = SchemaFactory.createForClass(VaultSettings);
