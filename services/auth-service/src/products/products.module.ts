import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from '../database/entities/product.entity';
import { Tenant } from '../database/entities/tenant.entity';
import { RegistrationConfig } from '../database/entities/registration-config.entity';
import { ProductService } from '../database/entities/product-service.entity';
import { ServiceRouteRule } from '../database/entities/service-route-rule.entity';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { ProductServicesService } from './product-services.service';

@Module({
  imports: [TypeOrmModule.forFeature([Product, Tenant, RegistrationConfig, ProductService, ServiceRouteRule])],
  controllers: [ProductsController],
  providers: [ProductsService, ProductServicesService],
  exports: [ProductsService, ProductServicesService],
})
export class ProductsModule {}
