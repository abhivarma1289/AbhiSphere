import { ValidationPipe } from '@nestjs/common';

/**
 * The one validation config for the whole API (used by AppModule and by tests).
 *
 * - whitelist: strip properties that have no class-validator decorator on the DTO
 * - forbidNonWhitelisted: reject (400) instead of silently stripping — makes attacks/bugs visible
 * - transform: turn plain JSON into DTO class instances and convert query-string types
 */
export function createValidationPipe() {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
}
