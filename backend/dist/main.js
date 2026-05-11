"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@nestjs/core");
const common_1 = require("@nestjs/common");
const app_module_1 = require("./app.module");
const http_exception_filter_1 = require("./common/filters/http-exception.filter");
const bootstrapLogger = new common_1.Logger('Bootstrap');
async function bootstrap() {
    const app = await core_1.NestFactory.create(app_module_1.AppModule, { bodyParser: false });
    app.enableShutdownHooks();
    const frontend = process.env.FRONTEND_URL || 'http://localhost:3000';
    app.enableCors({
        origin: frontend,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'Cookie'],
    });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new common_1.ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
    }));
    app.useGlobalFilters(new http_exception_filter_1.HttpExceptionFilter());
    const rawPort = process.env.PORT ?? '3001';
    const port = Number(rawPort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        bootstrapLogger.warn(`PORT="${rawPort}" tidak valid — memakai 3001 (set PORT=bilangan 1–65535)`);
    }
    const listenPort = Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 3001;
    try {
        await app.listen(listenPort);
    }
    catch (err) {
        const e = err;
        if (e?.code === 'EADDRINUSE') {
            bootstrapLogger.error(`Port ${listenPort} sudah dipakai proses lain (biasanya instance backend kedua). ` +
                `Hentikan server yang lama, atau set PORT ke port lain di .env. ` +
                `Windows: netstat -ano | findstr :${listenPort} lalu taskkill /PID <pid> /F`);
        }
        throw err;
    }
    bootstrapLogger.log(`HTTP server mendengarkan di port ${listenPort}`);
}
bootstrap().catch((err) => {
    bootstrapLogger.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
});
//# sourceMappingURL=main.js.map