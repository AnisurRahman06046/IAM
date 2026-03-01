import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { AxiosError } from 'axios';
import { ExternalServiceException } from '../common/exceptions/domain-exceptions';
import { ApisixRouteConfig } from './interfaces/apisix-route.interface';
import { ServiceRouteRule, RuleMatchType } from '../database/entities/service-route-rule.entity';

@Injectable()
export class GatewayService {
  private readonly logger = new Logger(GatewayService.name);
  private readonly adminUrl: string;
  private readonly adminKey: string;

  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
  ) {
    this.adminUrl = this.config.get<string>('apisix.adminUrl')!;
    this.adminKey = this.config.get<string>('apisix.adminKey')!;
  }

  private get headers(): Record<string, string> {
    return {
      'X-API-KEY': this.adminKey,
      'Content-Type': 'application/json',
    };
  }

  async upsertRoute(routeId: string, config: ApisixRouteConfig): Promise<void> {
    try {
      await firstValueFrom(
        this.http.put(
          `${this.adminUrl}/apisix/admin/routes/${routeId}`,
          config,
          { headers: this.headers },
        ),
      );
      this.logger.log(`Route ${routeId} upserted: ${config.name}`);
    } catch (err) {
      const detail = (err as AxiosError).response?.data;
      this.logger.error(`Failed to upsert route ${routeId}`, detail);
      throw new ExternalServiceException('APISIX', `Route upsert failed: ${JSON.stringify(detail)}`);
    }
  }

  async getRoute(routeId: string): Promise<Record<string, unknown> | null> {
    try {
      const { data } = await firstValueFrom(
        this.http.get(`${this.adminUrl}/apisix/admin/routes/${routeId}`, {
          headers: this.headers,
        }),
      );
      return data.value || data;
    } catch (err) {
      if ((err as AxiosError).response?.status === 404) return null;
      throw new ExternalServiceException('APISIX', 'Failed to get route');
    }
  }

  async listRoutes(): Promise<Record<string, unknown>[]> {
    try {
      const { data } = await firstValueFrom(
        this.http.get(`${this.adminUrl}/apisix/admin/routes`, {
          headers: this.headers,
        }),
      );
      return (data.list || []).map((r: Record<string, unknown>) => r.value || r);
    } catch (err) {
      throw new ExternalServiceException('APISIX', 'Failed to list routes');
    }
  }

  async deleteRoute(routeId: string): Promise<void> {
    try {
      await firstValueFrom(
        this.http.delete(`${this.adminUrl}/apisix/admin/routes/${routeId}`, {
          headers: this.headers,
        }),
      );
      this.logger.log(`Route ${routeId} deleted`);
    } catch (err) {
      if ((err as AxiosError).response?.status === 404) return;
      throw new ExternalServiceException('APISIX', 'Failed to delete route');
    }
  }

  async setRouteStatus(routeId: string, enabled: boolean): Promise<void> {
    try {
      await firstValueFrom(
        this.http.patch(
          `${this.adminUrl}/apisix/admin/routes/${routeId}`,
          { status: enabled ? 1 : 0 },
          { headers: this.headers },
        ),
      );
      this.logger.log(`Route ${routeId} ${enabled ? 'enabled' : 'disabled'}`);
    } catch (err) {
      throw new ExternalServiceException('APISIX', 'Failed to update route status');
    }
  }

  buildProductRouteConfig(params: {
    slug: string;
    backendHost: string;
    backendPort: number;
    kcDiscovery: string;
    oidcClientId: string;
    oidcClientSecret: string;
  }): ApisixRouteConfig {
    const { slug, backendHost, backendPort, kcDiscovery, oidcClientId, oidcClientSecret } = params;

    // Lua function to parse X-Userinfo and inject individual headers
    const luaFn = `return function(conf, ctx) local core = require("apisix.core"); local hdr = core.request.header(ctx, "X-Userinfo"); if not hdr then return end; local json_str = ngx.decode_base64(hdr); if not json_str then return end; local payload = require("cjson.safe").decode(json_str); if not payload then return end; if payload.sub then core.request.set_header(ctx, "X-User-Id", payload.sub) end; if payload.email then core.request.set_header(ctx, "X-User-Email", payload.email) end; if payload.realm_access and payload.realm_access.roles then core.request.set_header(ctx, "X-User-Roles", table.concat(payload.realm_access.roles, ",")) end; local ra = payload.resource_access; if ra and ra["${slug}"] and ra["${slug}"].roles then core.request.set_header(ctx, "X-Client-Roles", table.concat(ra["${slug}"].roles, ",")) end; if payload.organization then local org = payload.organization; if type(org) == "table" then if org[1] then core.request.set_header(ctx, "X-Organization-Id", org[1]) else for k, _ in pairs(org) do core.request.set_header(ctx, "X-Organization-Id", k); break end end end end; core.request.set_header(ctx, "X-Userinfo", nil) end`;

    return {
      name: `${slug}-api`,
      desc: `${slug} product API — JWT validated, claims injected as headers`,
      uris: [`/api/${slug.replace('doer-', '')}`, `/api/${slug.replace('doer-', '')}/*`],
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      upstream: {
        type: 'roundrobin',
        nodes: { [`${backendHost}:${backendPort}`]: 1 },
        timeout: { connect: 5, send: 10, read: 10 },
      },
      plugins: {
        'openid-connect': {
          discovery: kcDiscovery,
          client_id: oidcClientId,
          client_secret: oidcClientSecret,
          bearer_only: true,
          realm: 'doer',
          token_signing_alg_values_expected: 'RS256',
          set_userinfo_header: true,
          set_access_token_header: false,
        },
        'serverless-pre-function': {
          phase: 'before_proxy',
          functions: [luaFn],
        },
        'limit-count': {
          count: 1000,
          time_window: 60,
          key_type: 'var',
          key: 'remote_addr',
          rejected_code: 429,
          policy: 'local',
        },
        cors: {
          allow_origins: '**',
          allow_methods: 'GET,POST,PUT,DELETE,OPTIONS',
          allow_headers: 'Content-Type,Authorization,X-Request-Id',
          expose_headers: 'X-Request-Id',
          max_age: 3600,
          allow_credential: false,
        },
      },
    };
  }

  /**
   * Converts a glob-style path pattern to a Lua pattern.
   * - `**` → `.+` (matches anything including slashes)
   * - `*` → `[^/]+` (matches a single path segment)
   * Anchored with ^ and $
   */
  globToLuaPattern(glob: string): string {
    // Escape Lua magic characters (except * which we handle)
    let pattern = glob.replace(/([%()\[\].+\-?^$])/g, '%$1');
    // ** must be replaced before * — use placeholder
    pattern = pattern.replace(/\*\*/g, '{{GLOBSTAR}}');
    pattern = pattern.replace(/\*/g, '[^/]+');
    pattern = pattern.replace(/\{\{GLOBSTAR\}\}/g, '.+');
    return `^${pattern}$`;
  }

  /**
   * SECURITY: Validates path patterns to prevent Lua injection.
   * Only allows alphanumerics, slashes, dashes, underscores, and wildcards.
   */
  validatePathPattern(pattern: string): boolean {
    return /^[a-zA-Z0-9/\-_*]+$/.test(pattern);
  }

  /**
   * Builds an APISIX route config for a product microservice with:
   * - openid-connect JWT validation
   * - Lua serverless-pre-function for header injection + RBAC enforcement
   * - Rate limiting and CORS
   */
  buildServiceRouteConfig(params: {
    productSlug: string;
    serviceSlug: string;
    basePath: string;
    serviceHost: string;
    servicePort: number;
    kcDiscovery: string;
    oidcClientId: string;
    oidcClientSecret: string;
    rules: ServiceRouteRule[];
  }): ApisixRouteConfig {
    const {
      productSlug,
      serviceSlug,
      basePath,
      serviceHost,
      servicePort,
      kcDiscovery,
      oidcClientId,
      oidcClientSecret,
      rules,
    } = params;

    const apiPrefix = productSlug.replace('doer-', '');

    // Build the Lua rules table string
    const sortedRules = [...rules].sort((a, b) => a.sortOrder - b.sortOrder);
    const luaRules = sortedRules.map((rule) => {
      const methods = rule.httpMethods.map((m) => `"${m.toUpperCase()}"`).join(',');
      const roles = rule.requiredRoles.map((r) => `"${r}"`).join(',');
      const luaPattern = this.globToLuaPattern(rule.pathPattern);
      const matchAll = rule.matchType === RuleMatchType.ALL ? 'true' : 'false';
      return `{pattern="${luaPattern}",methods={${methods}},roles={${roles}},match_all=${matchAll}}`;
    }).join(',');

    // Combined Lua function: header injection + RBAC
    const luaFn = [
      `return function(conf, ctx)`,
      `  local core = require("apisix.core")`,
      `  local cjson = require("cjson.safe")`,
      ``,
      `  -- Step 1: Decode X-Userinfo and inject headers`,
      `  local hdr = core.request.header(ctx, "X-Userinfo")`,
      `  local payload`,
      `  if hdr then`,
      `    local json_str = ngx.decode_base64(hdr)`,
      `    if json_str then payload = cjson.decode(json_str) end`,
      `  end`,
      `  if not payload then`,
      `    return 401, core.json.encode({error="unauthorized",message="Missing or invalid user info"})`,
      `  end`,
      ``,
      `  if payload.sub then core.request.set_header(ctx, "X-User-Id", payload.sub) end`,
      `  if payload.email then core.request.set_header(ctx, "X-User-Email", payload.email) end`,
      `  local realm_roles = {}`,
      `  if payload.realm_access and payload.realm_access.roles then`,
      `    realm_roles = payload.realm_access.roles`,
      `    core.request.set_header(ctx, "X-User-Roles", table.concat(realm_roles, ","))`,
      `  end`,
      `  local client_roles = {}`,
      `  local ra = payload.resource_access`,
      `  if ra and ra["${productSlug}"] and ra["${productSlug}"].roles then`,
      `    client_roles = ra["${productSlug}"].roles`,
      `    core.request.set_header(ctx, "X-Client-Roles", table.concat(client_roles, ","))`,
      `  end`,
      `  if payload.organization then`,
      `    local org = payload.organization`,
      `    if type(org) == "table" then`,
      `      if org[1] then core.request.set_header(ctx, "X-Organization-Id", org[1])`,
      `      else for k, _ in pairs(org) do core.request.set_header(ctx, "X-Organization-Id", k); break end end`,
      `    end`,
      `  end`,
      `  core.request.set_header(ctx, "X-Userinfo", nil)`,
      ``,
      `  -- Step 2: RBAC enforcement`,
      `  -- Check platform_admin bypass`,
      `  for _, r in ipairs(realm_roles) do`,
      `    if r == "platform_admin" then return end`,
      `  end`,
      ``,
      `  local rules = {${luaRules}}`,
      `  if #rules == 0 then return end`,
      ``,
      `  -- Merge realm + client roles into a lookup set`,
      `  local user_roles = {}`,
      `  for _, r in ipairs(realm_roles) do user_roles[r] = true end`,
      `  for _, r in ipairs(client_roles) do user_roles[r] = true end`,
      ``,
      `  local req_method = ngx.req.get_method()`,
      `  -- Strip the API prefix to get the relative path for matching`,
      `  local req_uri = ngx.var.uri`,
      `  local prefix = "/api/${apiPrefix}${basePath}"`,
      `  local rel_path = ""`,
      `  if req_uri == prefix then`,
      `    rel_path = "/"`,
      `  elseif req_uri:sub(1, #prefix) == prefix then`,
      `    rel_path = req_uri:sub(#prefix + 1)`,
      `    if rel_path == "" then rel_path = "/" end`,
      `  end`,
      ``,
      `  local matched = false`,
      `  for _, rule in ipairs(rules) do`,
      `    -- Check method match`,
      `    local method_ok = false`,
      `    for _, m in ipairs(rule.methods) do`,
      `      if m == req_method then method_ok = true; break end`,
      `    end`,
      `    if method_ok then`,
      `      -- Check path match`,
      `      if rel_path:match(rule.pattern) then`,
      `        matched = true`,
      `        if rule.match_all then`,
      `          -- ALL: user needs every required role`,
      `          for _, role in ipairs(rule.roles) do`,
      `            if not user_roles[role] then`,
      `              return 403, core.json.encode({error="forbidden",message="Insufficient permissions"})`,
      `            end`,
      `          end`,
      `          return`,
      `        else`,
      `          -- ANY: user needs at least one required role`,
      `          for _, role in ipairs(rule.roles) do`,
      `            if user_roles[role] then return end`,
      `          end`,
      `          return 403, core.json.encode({error="forbidden",message="Insufficient permissions"})`,
      `        end`,
      `      end`,
      `    end`,
      `  end`,
      ``,
      `  -- Default-deny: if rules exist but none matched`,
      `  if not matched then`,
      `    return 403, core.json.encode({error="forbidden",message="No matching route rule"})`,
      `  end`,
      `end`,
    ].join('\n');

    return {
      name: `${productSlug}-svc-${serviceSlug}`,
      desc: `${productSlug} / ${serviceSlug} — JWT validated, RBAC enforced`,
      uris: [`/api/${apiPrefix}${basePath}`, `/api/${apiPrefix}${basePath}/*`],
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      upstream: {
        type: 'roundrobin',
        nodes: { [`${serviceHost}:${servicePort}`]: 1 },
        timeout: { connect: 5, send: 10, read: 10 },
      },
      plugins: {
        'openid-connect': {
          discovery: kcDiscovery,
          client_id: oidcClientId,
          client_secret: oidcClientSecret,
          bearer_only: true,
          realm: 'doer',
          token_signing_alg_values_expected: 'RS256',
          set_userinfo_header: true,
          set_access_token_header: false,
        },
        'serverless-pre-function': {
          phase: 'before_proxy',
          functions: [luaFn],
        },
        'limit-count': {
          count: 1000,
          time_window: 60,
          key_type: 'var',
          key: 'remote_addr',
          rejected_code: 429,
          policy: 'local',
        },
        cors: {
          allow_origins: '**',
          allow_methods: 'GET,POST,PUT,DELETE,PATCH,OPTIONS',
          allow_headers: 'Content-Type,Authorization,X-Request-Id',
          expose_headers: 'X-Request-Id',
          max_age: 3600,
          allow_credential: false,
        },
      },
    };
  }
}
