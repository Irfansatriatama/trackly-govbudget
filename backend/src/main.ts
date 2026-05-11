import { NestFactory } from '@nestjs/core';
import { Logger, ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

const bootstrapLogger = new Logger('Bootstrap');

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  /** Lepas koneksi Prisma saat SIGINT/SIGTERM (kurangi “slot” penuh di Aiven). */
  app.enableShutdownHooks();
  const frontend = process.env.FRONTEND_URL || 'http://localhost:3000';
  app.enableCors({
    origin: frontend,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cookie'],
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  const rawPort = process.env.PORT ?? '3001';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    bootstrapLogger.warn(
      `PORT="${rawPort}" tidak valid — memakai 3001 (set PORT=bilangan 1–65535)`,
    );
  }
  const listenPort = Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 3001;
  try {
    await app.listen(listenPort);
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    if (e?.code === 'EADDRINUSE') {
      bootstrapLogger.error(
        `Port ${listenPort} sudah dipakai proses lain (biasanya instance backend kedua). ` +
          `Hentikan server yang lama, atau set PORT ke port lain di .env. ` +
          `Windows: netstat -ano | findstr :${listenPort} lalu taskkill /PID <pid> /F`,
      );
    }
    throw err;
  }
  bootstrapLogger.log(`HTTP server mendengarkan di port ${listenPort}`);
}
bootstrap().catch((err: unknown) => {
  bootstrapLogger.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
