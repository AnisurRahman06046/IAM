import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Ip,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequestUser } from '../common/interfaces/jwt-payload.interface';
import { ProductsService } from './products.service';
import { ProductServicesService } from './product-services.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { CreateClientRoleDto } from './dto/create-client-role.dto';
import { CreateCompositeRoleDto } from './dto/create-composite-role.dto';
import { UpdateRouteDto } from './dto/update-route.dto';
import { ProductResponseDto } from './dto/product-response.dto';
import { CreateProductServiceDto } from './dto/create-product-service.dto';
import { UpdateProductServiceDto } from './dto/update-product-service.dto';
import { CreateRouteRuleDto } from './dto/create-route-rule.dto';
import { UpdateRouteRuleDto } from './dto/update-route-rule.dto';

@ApiTags('Products')
@ApiBearerAuth()
@Controller('api/admin/products')
@Roles('platform_admin')
export class ProductsController {
  constructor(
    private readonly productsService: ProductsService,
    private readonly productServicesService: ProductServicesService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create product (full onboarding orchestration)' })
  async create(
    @Body() dto: CreateProductDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    // SECURITY: Strip secrets from response
    const product = await this.productsService.create(dto, user, ip);
    return ProductResponseDto.from(product);
  }

  @Get()
  @ApiOperation({ summary: 'List all products' })
  async findAll() {
    const products = await this.productsService.findAll();
    return ProductResponseDto.fromMany(products);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get product detail' })
  async findOne(@Param('id') id: string) {
    const product = await this.productsService.findOne(id);
    return ProductResponseDto.from(product);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Update product metadata' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    const product = await this.productsService.update(id, dto, user, ip);
    return ProductResponseDto.from(product);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Deactivate product' })
  async deactivate(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    const product = await this.productsService.deactivate(id, user, ip);
    return ProductResponseDto.from(product);
  }

  // ─── Client Roles ───────────────────────────────────────

  @Get(':id/roles')
  @ApiOperation({ summary: 'List client roles for product' })
  getRoles(@Param('id') id: string) {
    return this.productsService.getRoles(id);
  }

  @Post(':id/roles')
  @ApiOperation({ summary: 'Create a client role' })
  createRole(
    @Param('id') id: string,
    @Body() dto: CreateClientRoleDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productsService.createRole(id, dto, user, ip);
  }

  @Delete(':id/roles/:roleName')
  @ApiOperation({ summary: 'Delete a client role' })
  deleteRole(
    @Param('id') id: string,
    @Param('roleName') roleName: string,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productsService.deleteRole(id, roleName, user, ip);
  }

  @Post(':id/roles/:roleName/composites')
  @ApiOperation({ summary: 'Add composite roles' })
  addComposites(
    @Param('id') id: string,
    @Param('roleName') roleName: string,
    @Body() dto: CreateCompositeRoleDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productsService.addComposites(id, roleName, dto.roleNames, user, ip);
  }

  @Get(':id/roles/:roleName/composites')
  @ApiOperation({ summary: 'Get composite roles' })
  getComposites(
    @Param('id') id: string,
    @Param('roleName') roleName: string,
  ) {
    return this.productsService.getComposites(id, roleName);
  }

  // ─── Route Config ───────────────────────────────────────

  @Get(':id/route')
  @ApiOperation({ summary: 'Get APISIX route config' })
  getRoute(@Param('id') id: string) {
    return this.productsService.getRoute(id);
  }

  @Put(':id/route')
  @ApiOperation({ summary: 'Update APISIX route config' })
  updateRoute(
    @Param('id') id: string,
    @Body() dto: UpdateRouteDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productsService.updateRoute(id, dto as unknown as Record<string, unknown>, user, ip);
  }

  @Post(':id/route/toggle')
  @ApiOperation({ summary: 'Enable/disable APISIX route' })
  toggleRoute(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productsService.toggleRoute(id, user, ip);
  }

  // ─── Tenants ────────────────────────────────────────────

  @Get(':id/tenants')
  @ApiOperation({ summary: 'List tenants for this product' })
  getProductTenants(@Param('id') id: string) {
    return this.productsService.getProductTenants(id);
  }

  // ─── Product Services (Multi-Service Routing) ────────

  @Post(':id/services')
  @ApiOperation({ summary: 'Add a microservice to this product' })
  addService(
    @Param('id') id: string,
    @Body() dto: CreateProductServiceDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productServicesService.addService(id, dto, user, ip);
  }

  @Get(':id/services')
  @ApiOperation({ summary: 'List microservices for this product' })
  listServices(@Param('id') id: string) {
    return this.productServicesService.listServices(id);
  }

  @Get(':id/services/:serviceId')
  @ApiOperation({ summary: 'Get microservice details with RBAC rules' })
  getService(
    @Param('id') id: string,
    @Param('serviceId') serviceId: string,
  ) {
    return this.productServicesService.getService(id, serviceId);
  }

  @Put(':id/services/:serviceId')
  @ApiOperation({ summary: 'Update a microservice' })
  updateService(
    @Param('id') id: string,
    @Param('serviceId') serviceId: string,
    @Body() dto: UpdateProductServiceDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productServicesService.updateService(id, serviceId, dto, user, ip);
  }

  @Delete(':id/services/:serviceId')
  @ApiOperation({ summary: 'Remove a microservice' })
  removeService(
    @Param('id') id: string,
    @Param('serviceId') serviceId: string,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productServicesService.removeService(id, serviceId, user, ip);
  }

  // ─── Service Route Rules (RBAC) ──────────────────────

  @Post(':id/services/:serviceId/rules')
  @ApiOperation({ summary: 'Add an RBAC rule to a service' })
  addRouteRule(
    @Param('id') id: string,
    @Param('serviceId') serviceId: string,
    @Body() dto: CreateRouteRuleDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productServicesService.addRouteRule(id, serviceId, dto, user, ip);
  }

  @Put(':id/services/:serviceId/rules/:ruleId')
  @ApiOperation({ summary: 'Update an RBAC rule' })
  updateRouteRule(
    @Param('id') id: string,
    @Param('serviceId') serviceId: string,
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdateRouteRuleDto,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productServicesService.updateRouteRule(id, serviceId, ruleId, dto, user, ip);
  }

  @Delete(':id/services/:serviceId/rules/:ruleId')
  @ApiOperation({ summary: 'Delete an RBAC rule' })
  deleteRouteRule(
    @Param('id') id: string,
    @Param('serviceId') serviceId: string,
    @Param('ruleId') ruleId: string,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productServicesService.deleteRouteRule(id, serviceId, ruleId, user, ip);
  }

  @Post(':id/services/:serviceId/sync')
  @ApiOperation({ summary: 'Force re-sync APISIX route for a service' })
  syncServiceRoute(
    @Param('id') id: string,
    @Param('serviceId') serviceId: string,
    @CurrentUser() user: RequestUser,
    @Ip() ip: string,
  ) {
    return this.productServicesService.getService(id, serviceId).then((service) =>
      this.productServicesService.syncServiceRoute(service),
    );
  }
}
