import { DataSource } from 'typeorm';
import { RegistrationConfig } from '../entities/registration-config.entity';

export async function seedRegistrationConfigs(_dataSource: DataSource) {
  // Registration configs are now created automatically when products are created
  // via the Admin Portal (see ProductsService.create). No hardcoded seed needed.
}
