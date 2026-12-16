import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  VaultDocument,
  VaultDocumentSchema,
} from './schemas/vault-document.schema';
import { VaultService } from './vault.service';
import { VaultController } from './vault.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: VaultDocument.name, schema: VaultDocumentSchema },
    ]),
  ],
  controllers: [VaultController],
  providers: [VaultService],
})
export class VaultModule {}
