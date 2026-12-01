import {
  Inject,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import { API_GLOBAL_PREFIX } from '@app/common';
import type {
  Request as ExpressRequest,
  Response as ExpressResponse,
} from 'express';
import { gatewayConfig } from '../configuration/gateway.config';

export type DownstreamService =
  'user-service' | 'energy-monitoring-service' | 'alert-service';

export interface ServiceHealth {
  service: DownstreamService;
  status: 'up' | 'down';
}

const REQUEST_TIMEOUT_MS = 10_000;
const HEALTH_TIMEOUT_MS = 3_000;
const METHODS_WITHOUT_BODY = ['GET', 'HEAD'];

/**
 * Forwards HTTP requests to the downstream services unchanged: same method,
 * path, query string, JSON body and Authorization header. The downstream
 * status code and body are returned as they are.
 */
@Injectable()
export class DownstreamProxy {
  private readonly baseUrls: Record<DownstreamService, string>;

  constructor(
    @Inject(gatewayConfig.KEY) config: ConfigType<typeof gatewayConfig>,
  ) {
    this.baseUrls = {
      'user-service': config.userServiceUrl,
      'energy-monitoring-service': config.energyMonitoringServiceUrl,
      'alert-service': config.alertServiceUrl,
    };
  }

  /** Production writes require an authenticated, explicitly authorised operator. */
  async operatorHeaders(authorization?: string, always = false): Promise<Record<string, string>> {
    const key = process.env.SMARTENERGY_WRITE_KEY;
    const operators = (process.env.SMARTENERGY_OPERATOR_IDS ?? '').split(',').map(x => x.trim()).filter(Boolean);
    const secure = always || process.env.NODE_ENV === 'production' || Boolean(key);
    if (!secure) return {};
    if (!key || key.length < 32 || operators.length === 0) {
      throw new ServiceUnavailableException('Operator writes are not configured');
    }
    if (!authorization || !/^Bearer [^\s]+$/i.test(authorization)) {
      throw new UnauthorizedException('Operator authentication required');
    }
    let profile: Response;
    try {
      profile = await fetch(new URL('/api/v1/users/me', this.baseUrls['user-service']), {
        headers: { authorization }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      throw new ServiceUnavailableException('Identity verification unavailable');
    }
    if (profile.status === 401 || profile.status === 404) throw new UnauthorizedException('Invalid operator session');
    if (!profile.ok) throw new ServiceUnavailableException('Identity verification unavailable');
    const user = await profile.json() as { id?: string };
    if (!user.id || !operators.includes(user.id)) throw new ForbiddenException('Operator permission required');
    return { 'x-smartenergy-write-key': key };
  }

  private readonly auditLogger = new Logger(DownstreamProxy.name);

  private academicDevices(): Set<string> | null {
    if (process.env.SMARTENERGY_ACADEMIC_SCOPE !== 'true') return null;
    const ids = new Set((process.env.SMARTENERGY_PUBLIC_DEVICE_IDS ?? '').split(',').map(v=>v.trim()).filter(Boolean));
    if (!ids.size) throw new ServiceUnavailableException('Academic device scope is not configured');
    return ids;
  }

  private denyScope(): never {
    this.auditLogger.warn('Rejected business request outside the approved academic data scope');
    throw new ForbiddenException('Device is outside the academic data scope');
  }

  private verifyScopedDevice(deviceId: unknown, allowed: Set<string>): void {
    if (typeof deviceId !== 'string' || !allowed.has(deviceId)) this.denyScope();
  }

  async forward(
    service: DownstreamService,
    request: ExpressRequest,
    response: ExpressResponse,
  ): Promise<unknown> {
    const hasBody = !METHODS_WITHOUT_BODY.includes(request.method);
    const headers: Record<string, string> = { accept: 'application/json' };
    if (request.headers.authorization) {
      headers.authorization = request.headers.authorization;
    }
    if (hasBody) headers['content-type'] = 'application/json';
    const url = new URL(request.originalUrl, this.baseUrls[service]);
    if (url.origin !== new URL(this.baseUrls[service]).origin) throw new BadRequestException('Invalid downstream path');
    const scoped = service !== 'user-service' ? this.academicDevices() : null;
    let path: string;
    try { path = decodeURIComponent(url.pathname).replace(/\/$/, '').toLowerCase(); }
    catch { throw new BadRequestException('Invalid downstream path'); }
    if (scoped && (path.includes('%') || path.includes('\\') || path.includes('//'))) throw new BadRequestException('Invalid downstream path');
    if (hasBody && service !== 'user-service') Object.assign(headers, await this.operatorHeaders(request.headers.authorization));
    if (scoped) {
      const key = process.env.SMARTENERGY_WRITE_KEY;
      if (!key || key.length < 32) throw new ServiceUnavailableException('Academic service access is not configured');
      headers['x-smartenergy-write-key'] = key;
      if (hasBody && (path === '/api/v1/measurements' || path === '/api/v1/alerts/evaluate')) {
        this.verifyScopedDevice(request.body?.deviceId, scoped);
      }
      if (!hasBody && path === '/api/v1/alert-rules') {
        Object.assign(headers, await this.operatorHeaders(request.headers.authorization, true));
      }
      if (!hasBody && path.startsWith('/api/v1/measurements')) {
        const byId = /^\/api\/v1\/measurements\/[0-9a-f-]{36}$/.test(path);
        if (!byId) {
          const values = url.searchParams.getAll('deviceId');
          if (values.length !== 1) this.denyScope();
          this.verifyScopedDevice(values[0], scoped);
        }
      }
    }

    let upstream: Response;
    try {
      upstream = await fetch(
        url,
        {
          method: request.method,
          headers,
          body: hasBody ? JSON.stringify(request.body ?? {}) : undefined,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
          redirect: 'error',
        },
      );
    } catch {
      throw new ServiceUnavailableException(`${service} is unavailable`);
    }

    response.status(upstream.status);
    const text = await upstream.text();
    if (!text) return undefined;
    const data: unknown = upstream.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text;
    if (scoped && upstream.ok && !hasBody) {
      if (path === '/api/v1/alerts') {
        if (!Array.isArray(data)) throw new ServiceUnavailableException('Unexpected alert response');
        return data.filter(x=>x && typeof x.deviceId === 'string' && scoped.has(x.deviceId));
      }
      if (/^\/api\/v1\/(measurements|alerts)\/[0-9a-f-]{36}$/.test(path)) {
        const record=data as {deviceId?:string};
        if (!record?.deviceId || !scoped.has(record.deviceId)) {
          this.auditLogger.warn('Rejected record lookup outside the approved academic data scope');
          throw new NotFoundException('Record not found');
        }
      }
    }
    return data;
  }

  /** A single business operation: persist first, then evaluate. Never retry writes automatically. */
  async registerAndEvaluate(reading: {deviceId:string; consumptionKwh:number; measuredAt:string}, authorization?: string) {
    const security = await this.operatorHeaders(authorization, true);
    const scoped = this.academicDevices();
    if (scoped) this.verifyScopedDevice(reading.deviceId, scoped);
    const headers = { ...security, 'content-type': 'application/json', accept: 'application/json' };
    const send = (service: DownstreamService, path: string, body: unknown) => fetch(
      new URL(path, this.baseUrls[service]), { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
    );
    let saved: Response;
    try { saved = await send('energy-monitoring-service', '/api/v1/measurements', reading); }
    catch { throw new ServiceUnavailableException('Measurement write outcome unknown; inspect records before retrying'); }
    if (!saved.ok) {
      if (saved.status === 400) throw new BadRequestException('Invalid measurement');
      throw new ServiceUnavailableException('Measurement write failed or outcome unknown; inspect records before retrying');
    }
    let measurement: unknown;
    try { measurement = await saved.json(); }
    catch { throw new ServiceUnavailableException('Measurement may be saved; inspect records before retrying'); }
    try {
      const evaluated = await send('alert-service', '/api/v1/alerts/evaluate', {deviceId:reading.deviceId, consumptionKwh:reading.consumptionKwh});
      if (!evaluated.ok) throw new Error('Evaluation failed');
      return { measurement, alertEvaluationStatus:'completed', evaluation:await evaluated.json() as unknown };
    } catch {
      return { measurement, alertEvaluationStatus:'unknown', evaluation:null, message:'Measurement persisted. Alert evaluation failed or outcome is unknown; inspect alerts before retrying.' };
    }
  }

  checkHealth(probe: 'health'|'readiness' = 'health'): Promise<ServiceHealth[]> {
    return Promise.all(
      (Object.keys(this.baseUrls) as DownstreamService[]).map(
        async (service) => {
          try {
            const res = await fetch(
              `${this.baseUrls[service]}/${API_GLOBAL_PREFIX}/${probe}`,
              { signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS) },
            );
            return { service, status: res.ok ? 'up' : 'down' } as const;
          } catch {
            return { service, status: 'down' } as const;
          }
        },
      ),
    );
  }
}
