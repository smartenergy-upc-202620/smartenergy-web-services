import {
  Inject,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  ForbiddenException,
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
    if (hasBody && service !== 'user-service') Object.assign(headers, await this.operatorHeaders(request.headers.authorization));

    let upstream: Response;
    try {
      upstream = await fetch(
        new URL(request.originalUrl, this.baseUrls[service]),
        {
          method: request.method,
          headers,
          body: hasBody ? JSON.stringify(request.body ?? {}) : undefined,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
    } catch {
      throw new ServiceUnavailableException(`${service} is unavailable`);
    }

    response.status(upstream.status);
    const text = await upstream.text();
    if (!text) return undefined;
    return upstream.headers.get('content-type')?.includes('application/json')
      ? (JSON.parse(text) as unknown)
      : text;
  }

  /** A single business operation: persist first, then evaluate. Never retry writes automatically. */
  async registerAndEvaluate(reading: {deviceId:string; consumptionKwh:number; measuredAt:string}, authorization?: string) {
    const security = await this.operatorHeaders(authorization, true);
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
