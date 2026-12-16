import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { AiError, type AiErrorKind } from './providers/chat-provider';

export const ERROR_MAP: Record<
  AiErrorKind,
  { status: number; message: string }
> = {
  rate_limit: {
    status: 429,
    message: 'AI is busy right now. Please try again in a minute.',
  },
  quota: {
    status: 503,
    message:
      "AI isn't available right now — the AI quota or billing needs attention.",
  },
  unavailable: {
    status: 503,
    message: 'AI service is currently down. Please try again later.',
  },
  auth: {
    status: 500,
    message: 'AI is not configured. Please contact the admin.',
  },
  invalid_request: { status: 400, message: 'Invalid request' },
  unknown: { status: 500, message: 'An unknown error occurred' },
};

@Catch(AiError) // ← Nest calls this ONLY for AiError, everything else is untouched
export class AiErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('AI');

  catch(error: AiError, host: ArgumentsHost) {
    this.logger.error(
      ` kind :[${error.kind}] ,Message: ${error.message}`,
      error.stack,
    );

    const { status, message } = ERROR_MAP[error.kind];

    const res = host.switchToHttp().getResponse<Response>();
    res.status(status).json({
      statusCode: status,
      error: error.kind,
      message: message,
    });
  }
}
