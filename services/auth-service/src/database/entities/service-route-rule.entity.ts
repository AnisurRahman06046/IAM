import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { ProductService } from './product-service.entity';

export enum RuleMatchType {
  ANY = 'any',
  ALL = 'all',
}

@Entity('service_route_rules')
export class ServiceRouteRule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => ProductService, (service) => service.rules, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_id' })
  service: ProductService;

  @Index()
  @Column({ name: 'service_id' })
  serviceId: string;

  @Column({ name: 'path_pattern' })
  pathPattern: string;

  @Column({ name: 'http_methods', type: 'jsonb' })
  httpMethods: string[];

  @Column({ name: 'required_roles', type: 'jsonb' })
  requiredRoles: string[];

  @Column({ name: 'match_type', type: 'enum', enum: RuleMatchType, default: RuleMatchType.ANY })
  matchType: RuleMatchType;

  @Column({ nullable: true })
  description: string;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
