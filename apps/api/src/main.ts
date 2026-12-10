import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import helmet from 'helmet';
import { setupSwagger } from './swagger';
import { validateEnv } from './common/env';

function parseOrigins(list?: string) {
  return (list ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function bootstrap() {
  validateEnv(); // missing settings → a clear error now, not a crash later
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const production = process.env.NODE_ENV === 'production';

  // 🔒 security headers (no CSP: this is a JSON API, not web pages)
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' }, // the web app (other domain) may load files
    }),
  );
  // Cloud Run sits behind Google's proxy → trust it, so we see the real client IP
  app.set('trust proxy', 1);
  // long notes / documents can be edited (default limit is only 100 KB)
  app.useBodyParser('json', { limit: '2mb' });

  // CORS
  const allowed = parseOrigins(process.env.CORS_ORIGIN) ?? [];
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // Postman/cURL
      if (allowed.includes(origin)) return callback(null, true);
      return callback(new Error(`CORS: ${origin} not allowed`), false);
    },
    credentials: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Authorization',
    optionsSuccessStatus: 204,
  });

  // API docs: on your computer only (hidden in production)
  if (!production || process.env.SWAGGER === 'on') setupSwagger(app);

  const port = Number(process.env.PORT ?? 8080);
  await app.listen(port, '0.0.0.0'); // 0.0.0.0 = reachable inside a container
  console.log(
    `API listening on port ${port}${production ? '' : '  |  Docs: /docs'}`,
  );
}
void bootstrap();
