import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Product } from '../database/entities/product.entity';
import { ProductService, ServiceStatus } from '../database/entities/product-service.entity';
import { ServiceRouteRule } from '../database/entities/service-route-rule.entity';
import { GatewayService } from '../gateway/gateway.service';
import { AuditService } from '../audit/audit.service';
import { ActorType } from '../database/entities/audit-log.entity';
import { RequestUser } from '../common/interfaces/jwt-payload.interface';
import { ConflictException, NotFoundException, ValidationException } from '../common/exceptions/domain-exceptions';
import { CreateProductServiceDto } from './dto/create-product-service.dto';
import { UpdateProductServiceDto } from './dto/update-product-service.dto';
import { CreateRouteRuleDto } from './dto/create-route-rule.dto';
import { UpdateRouteRuleDto } from './dto/update-route-rule.dto';

@Injectable()
export class ProductServicesService {
  private readonly logger = new Logger(ProductServicesService.name);
  private readonly kcBaseUrl: string;

  constructor(
    @InjectRepository(Product)
    private readonly productRepo: Repository<Product>,
    @InjectRepository(ProductService)
    private readonly serviceRepo: Repository<ProductService>,
    @InjectRepository(ServiceRouteRule)
    private readonly ruleRepo: Repository<ServiceRouteRule>,
    private readonly gateway: GatewayService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {
    this.kcBaseUrl = this.config.get<string>('keycloak.baseUrl') || 'http://localhost:8080';
  }

  private async findProduct(productId: string): Promise<Product> {
    const product = await this.productRepo.findOneBy({ id: productId });
    if (!product) throw new NotFoundException('Product', productId);
    return product;
  }

  private async findService(productId: string, serviceId: string): Promise<ProductService> {
    const service = await this.serviceRepo.findOne({
      where: { id: serviceId, productId },
      relations: ['rules'],
    });
    if (!service) throw new NotFoundException('ProductService', serviceId);
    return service;
  }

  // ─── Service CRUD ──────────────────────────────────────

  async addService(
    productId: string,
    dto: CreateProductServiceDto,
    actor: RequestUser,
    ip?: string,
  ): Promise<ProductService> {
    const product = await this.findProduct(productId);

    // Check slug uniqueness within product
    const existingSlug = await this.serviceRepo.findOneBy({ productId, slug: dto.slug });
    if (existingSlug) throw new ConflictException(`Service slug '${dto.slug}' already exists for this product`);

    // Check basePath uniqueness within product
    const existingPath = await this.serviceRepo.findOneBy({ productId, basePath: dto.basePath });
    if (existingPath) throw new ConflictException(`Base path '${dto.basePath}' already exists for this product`);

    // If this is the first service and the product had a legacy route, clean it up
    const existingServices = await this.serviceRepo.countBy({ productId });
    if (existingServices === 0 && product.apisixRouteId) {
      try {
        await this.gateway.deleteRoute(product.apisixRouteId);
        this.logger.log(`Deleted legacy route ${product.apisixRouteId} for product ${product.slug}`);
      } catch (err) {
        this.logger.warn(`Could not delete legacy route: ${(err as Error).message}`);
      }
      product.apisixRouteId = null as unknown as string;
      await this.productRepo.save(product);
    }

    const routeId = `product-${product.slug}-svc-${dto.slug}`;
    const service = this.serviceRepo.create({
      productId,
      name: dto.name,
      slug: dto.slug,
      description: dto.description,
      host: dto.host,
      port: dto.port,
      basePath: dto.basePath,
      apisixRouteId: routeId,
    });

    const saved = await this.serviceRepo.save(service);

    // Create APISIX route (no rules yet, so open by default)
    await this.syncServiceRoute(saved, product);

    await this.audit.log({
      actorId: actor.id,
      actorType: ActorType.USER,
      action: 'product.service.created',
      resourceType: 'product_service',
      resourceId: saved.id,
      metadata: { productId, name: dto.name, slug: dto.slug, basePath: dto.basePath },
      ipAddress: ip,
    });

    return saved;
  }

  async updateService(
    productId: string,
    serviceId: string,
    dto: UpdateProductServiceDto,
    actor: RequestUser,
    ip?: string,
  ): Promise<ProductService> {
    const product = await this.findProduct(productId);
    const service = await this.findService(productId, serviceId);

    if (dto.name !== undefined) service.name = dto.name;
    if (dto.description !== undefined) service.description = dto.description;
    if (dto.host !== undefined) service.host = dto.host;
    if (dto.port !== undefined) service.port = dto.port;

    const updated = await this.serviceRepo.save(service);

    // Re-sync APISIX route if host/port changed
    if (dto.host !== undefined || dto.port !== undefined) {
      await this.syncServiceRoute(updated, product);
    }

    await this.audit.log({
      actorId: actor.id,
      actorType: ActorType.USER,
      action: 'product.service.updated',
      resourceType: 'product_service',
      resourceId: serviceId,
      metadata: { productId, ...dto },
      ipAddress: ip,
    });

    return updated;
  }

  async removeService(
    productId: string,
    serviceId: string,
    actor: RequestUser,
    ip?: string,
  ): Promise<void> {
    const service = await this.findService(productId, serviceId);

    // Delete APISIX route
    if (service.apisixRouteId) {
      try {
        await this.gateway.deleteRoute(service.apisixRouteId);
      } catch (err) {
        this.logger.warn(`Could not delete APISIX route: ${(err as Error).message}`);
      }
    }

    await this.serviceRepo.remove(service);

    await this.audit.log({
      actorId: actor.id,
      actorType: ActorType.USER,
      action: 'product.service.deleted',
      resourceType: 'product_service',
      resourceId: serviceId,
      metadata: { productId, slug: service.slug },
      ipAddress: ip,
    });
  }

  async listServices(productId: string): Promise<(ProductService & { ruleCount: number })[]> {
    await this.findProduct(productId);

    const services = await this.serviceRepo
      .createQueryBuilder('svc')
      .leftJoin('svc.rules', 'rule')
      .addSelect('COUNT(rule.id)', 'ruleCount')
      .where('svc.productId = :productId', { productId })
      .groupBy('svc.id')
      .orderBy('svc.createdAt', 'ASC')
      .getRawAndEntities();

    return services.entities.map((entity, i) => ({
      ...entity,
      ruleCount: parseInt(services.raw[i].ruleCount, 10) || 0,
    }));
  }

  async getService(productId: string, serviceId: string): Promise<ProductService> {
    return this.findService(productId, serviceId);
  }

  // ─── Route Rules ───────────────────────────────────────

  async addRouteRule(
    productId: string,
    serviceId: string,
    dto: CreateRouteRuleDto,
    actor: RequestUser,
    ip?: string,
  ): Promise<ServiceRouteRule> {
    const product = await this.findProduct(productId);
    const service = await this.findService(productId, serviceId);

    // Validate path pattern for Lua safety
    if (!this.gateway.validatePathPattern(dto.pathPattern)) {
      throw new ValidationException('Path pattern contains invalid characters');
    }

    // Normalize HTTP methods to uppercase
    const httpMethods = dto.httpMethods.map((m) => m.toUpperCase());

    const rule = this.ruleRepo.create({
      serviceId,
      pathPattern: dto.pathPattern,
      httpMethods,
      requiredRoles: dto.requiredRoles,
      matchType: dto.matchType,
      description: dto.description,
      sortOrder: dto.sortOrder ?? 0,
    });

    const saved = await this.ruleRepo.save(rule);

    // Re-sync APISIX route with new rules
    const updatedService = await this.findService(productId, serviceId);
    await this.syncServiceRoute(updatedService, product);

    await this.audit.log({
      actorId: actor.id,
      actorType: ActorType.USER,
      action: 'product.service.rule.created',
      resourceType: 'service_route_rule',
      resourceId: saved.id,
      metadata: { productId, serviceId, pathPattern: dto.pathPattern, httpMethods },
      ipAddress: ip,
    });

    return saved;
  }

  async updateRouteRule(
    productId: string,
    serviceId: string,
    ruleId: string,
    dto: UpdateRouteRuleDto,
    actor: RequestUser,
    ip?: string,
  ): Promise<ServiceRouteRule> {
    const product = await this.findProduct(productId);
    await this.findService(productId, serviceId);

    const rule = await this.ruleRepo.findOne({ where: { id: ruleId, serviceId } });
    if (!rule) throw new NotFoundException('ServiceRouteRule', ruleId);

    if (dto.pathPattern !== undefined) {
      if (!this.gateway.validatePathPattern(dto.pathPattern)) {
        throw new ValidationException('Path pattern contains invalid characters');
      }
      rule.pathPattern = dto.pathPattern;
    }
    if (dto.httpMethods !== undefined) rule.httpMethods = dto.httpMethods.map((m) => m.toUpperCase());
    if (dto.requiredRoles !== undefined) rule.requiredRoles = dto.requiredRoles;
    if (dto.matchType !== undefined) rule.matchType = dto.matchType;
    if (dto.description !== undefined) rule.description = dto.description;
    if (dto.sortOrder !== undefined) rule.sortOrder = dto.sortOrder;

    const updated = await this.ruleRepo.save(rule);

    // Re-sync APISIX route
    const service = await this.findService(productId, serviceId);
    await this.syncServiceRoute(service, product);

    await this.audit.log({
      actorId: actor.id,
      actorType: ActorType.USER,
      action: 'product.service.rule.updated',
      resourceType: 'service_route_rule',
      resourceId: ruleId,
      metadata: { productId, serviceId, ...dto },
      ipAddress: ip,
    });

    return updated;
  }

  async deleteRouteRule(
    productId: string,
    serviceId: string,
    ruleId: string,
    actor: RequestUser,
    ip?: string,
  ): Promise<void> {
    const product = await this.findProduct(productId);
    await this.findService(productId, serviceId);

    const rule = await this.ruleRepo.findOne({ where: { id: ruleId, serviceId } });
    if (!rule) throw new NotFoundException('ServiceRouteRule', ruleId);

    await this.ruleRepo.remove(rule);

    // Re-sync APISIX route
    const service = await this.findService(productId, serviceId);
    await this.syncServiceRoute(service, product);

    await this.audit.log({
      actorId: actor.id,
      actorType: ActorType.USER,
      action: 'product.service.rule.deleted',
      resourceType: 'service_route_rule',
      resourceId: ruleId,
      metadata: { productId, serviceId },
      ipAddress: ip,
    });
  }

  // ─── APISIX Sync ──────────────────────────────────────

  async syncServiceRoute(service: ProductService, product?: Product): Promise<void> {
    if (!product) {
      product = await this.findProduct(service.productId);
    }

    if (!product.kcBackendClientId || !product.kcBackendClientSecret) {
      this.logger.warn(`Product ${product.slug} missing KC backend client config — skipping route sync`);
      return;
    }

    // Ensure rules are loaded
    if (!service.rules) {
      service = await this.findService(service.productId, service.id);
    }

    const routeId = service.apisixRouteId || `product-${product.slug}-svc-${service.slug}`;

    const routeConfig = this.gateway.buildServiceRouteConfig({
      productSlug: product.slug,
      serviceSlug: service.slug,
      basePath: service.basePath,
      serviceHost: service.host,
      servicePort: service.port,
      kcDiscovery: `${this.kcBaseUrl}/realms/doer/.well-known/openid-configuration`,
      oidcClientId: product.kcBackendClientId,
      oidcClientSecret: product.kcBackendClientSecret,
      rules: service.rules || [],
    });

    if (service.status === ServiceStatus.INACTIVE) {
      routeConfig.status = 0;
    }

    await this.gateway.upsertRoute(routeId, routeConfig);

    // Save route ID back if not yet persisted
    if (!service.apisixRouteId) {
      service.apisixRouteId = routeId;
      await this.serviceRepo.save(service);
    }
  }
}
