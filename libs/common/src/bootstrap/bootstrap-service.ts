import { INestApplication, Logger, Type, ValidationPipe } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { NestFactory } from '@nestjs/core';
import {
  ApiExceptionFilter,
  ErrorStatusMap,
} from '../http/api-exception.filter';
import { API_GLOBAL_PREFIX, SWAGGER_PATH } from './api.constants';
import { resolvePort } from './resolve-port';
import { setupSwagger } from './setup-swagger';

export interface BootstrapServiceOptions {
  module: Type<unknown>;
  serviceName: string;
  title: string;
  description: string;
  /**
   * Service-specific port variable, used when `PORT` (set by cloud
   * providers) is absent.
   */
  portEnvKey: string;
  /** Local default port. */
  defaultPort: number;
  /** Errors of the inner layers translated to HTTP status codes. */
  errorStatuses?: ErrorStatusMap;
  /** Documents the `Authorization: Bearer <token>` scheme in Swagger. */
  bearerAuth?: boolean;
  protectWrites?: boolean;
  corsOrigins?: string[];
}

/**
 * HTTP conventions shared by every application (also used by HTTP tests):
 * global prefix, validation and consistent error responses.
 */
export function configureHttpApp(
  app: INestApplication,
  errorStatuses: ErrorStatusMap = [],
): void {
  app.setGlobalPrefix(API_GLOBAL_PREFIX);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter(errorStatuses));
}

/** Direct service writes must carry the gateway's internal key in production. */
export function writeProtection(req: Request, res: Response, next: NextFunction): void {
  const write = ['POST','PUT','PATCH','DELETE'].includes(req.method);
  const scope = process.env.SMARTENERGY_ACADEMIC_SCOPE === 'true' || process.env.SMARTENERGY_PRIVATE_SCOPE === 'true';
  // Only liveness, readiness and documentation are public downstream.
  const path = req.path ?? '';
  const publicRead = ['GET','HEAD'].includes(req.method) &&
    (['/api/v1/health','/api/v1/readiness','/docs','/docs-json','/docs-yaml'].includes(path) || path.startsWith('/docs/'));
  if (!write && (!scope || publicRead)) { next(); return; }
  const key = process.env.SMARTENERGY_WRITE_KEY;
  if (!key && !scope && process.env.NODE_ENV !== 'production') { next(); return; }
  if (!key || key.length < 32) { res.status(503).json({statusCode:503,message:'Service access is not configured'}); return; }
  const supplied = req.get('x-smartenergy-write-key') ?? '';
  const a = Buffer.from(key), b = Buffer.from(supplied);
  if (a.length !== b.length || !timingSafeEqual(a,b)) { res.status(403).json({statusCode:403,message:'Gateway authorization required'}); return; }
  next();
}

/**
 * Shared bootstrap for every service: HTTP conventions and Swagger.
 */
export async function bootstrapService(
  options: BootstrapServiceOptions,
): Promise<void> {
  const logger = new Logger(options.serviceName);

  try {
    const app = await NestFactory.create(options.module);

    if (options.corsOrigins?.length) app.enableCors({origin:options.corsOrigins,methods:['GET','POST','PUT','OPTIONS'],allowedHeaders:['Content-Type','Authorization'],credentials:false});
    if (options.protectWrites) app.use(writeProtection);
    configureHttpApp(app, options.errorStatuses);
    app.enableShutdownHooks();
    setupSwagger(app, {
      title: options.title,
      description: options.description,
      bearerAuth: options.bearerAuth,
    });

    const port = resolvePort(options.portEnvKey, options.defaultPort);
    await app.listen(port);

    logger.log(
      `Listening on port ${port}: /${API_GLOBAL_PREFIX}, /${SWAGGER_PATH}`,
    );
  } catch (error) {
    logger.error('Failed to start service', error);
    process.exit(1);
  }
}
