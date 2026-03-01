import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
  Unique,
  Index,
} from 'typeorm';
import { Product } from './product.entity';
import { ServiceRouteRule } from './service-route-rule.entity';

export enum ServiceStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

@Entity('product_services')
@Unique(['product', 'slug'])
@Unique(['product', 'basePath'])
export class ProductService {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Product, (product) => product.services, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Index()
  @Column({ name: 'product_id' })
  productId: string;

  @Column()
  name: string;

  @Column()
  slug: string;

  @Column({ nullable: true })
  description: string;

  @Column()
  host: string;

  @Column({ type: 'int' })
  port: number;

  @Column({ name: 'base_path' })
  basePath: string;

  @Column({ name: 'apisix_route_id', nullable: true })
  apisixRouteId: string;

  @Column({ type: 'enum', enum: ServiceStatus, default: ServiceStatus.ACTIVE })
  status: ServiceStatus;

  @OneToMany(() => ServiceRouteRule, (rule) => rule.service, { cascade: true })
  rules: ServiceRouteRule[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
