import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  VaultDocument,
  VaultDocumentSchema,
  VaultSettings,
  VaultSettingsSchema,
} from './schemas/vault-document.schema';
import { VaultService } from './vault.service';
import { VaultController } from './vault.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: VaultDocument.name, schema: VaultDocumentSchema },
      { name: VaultSettings.name, schema: VaultSettingsSchema },
    ]),
  ],
  controllers: [VaultController],
  providers: [VaultService],
  exports: [VaultService], // the app-wide search
})
export class VaultModule {}
