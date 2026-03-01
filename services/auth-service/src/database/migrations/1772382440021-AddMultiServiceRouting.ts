import { MigrationInterface, QueryRunner } from "typeorm";

export class AddMultiServiceRouting1772382440021 implements MigrationInterface {
    name = 'AddMultiServiceRouting1772382440021'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."product_services_status_enum" AS ENUM('active', 'inactive')`);
        await queryRunner.query(`CREATE TABLE "product_services" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "product_id" uuid NOT NULL, "name" character varying NOT NULL, "slug" character varying NOT NULL, "description" character varying, "host" character varying NOT NULL, "port" integer NOT NULL, "base_path" character varying NOT NULL, "apisix_route_id" character varying, "status" "public"."product_services_status_enum" NOT NULL DEFAULT 'active', "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "UQ_3a2e3669dd8d8eda61bf439814d" UNIQUE ("product_id", "base_path"), CONSTRAINT "UQ_bae969c58d515d53dc741f1ab02" UNIQUE ("product_id", "slug"), CONSTRAINT "PK_1e603afdc1e5fea6801c03a87da" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_cacb4dd5340e1e92513a3fe697" ON "product_services" ("product_id") `);
        await queryRunner.query(`CREATE TYPE "public"."service_route_rules_match_type_enum" AS ENUM('any', 'all')`);
        await queryRunner.query(`CREATE TABLE "service_route_rules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "service_id" uuid NOT NULL, "path_pattern" character varying NOT NULL, "http_methods" jsonb NOT NULL, "required_roles" jsonb NOT NULL, "match_type" "public"."service_route_rules_match_type_enum" NOT NULL DEFAULT 'any', "description" character varying, "sort_order" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_a1130ccf824d5fd7ecbd640bfdf" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_ad31828b0819ee65d0fa2831f3" ON "service_route_rules" ("service_id") `);
        await queryRunner.query(`ALTER TABLE "product_services" ADD CONSTRAINT "FK_cacb4dd5340e1e92513a3fe6971" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "service_route_rules" ADD CONSTRAINT "FK_ad31828b0819ee65d0fa2831f3b" FOREIGN KEY ("service_id") REFERENCES "product_services"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "service_route_rules" DROP CONSTRAINT "FK_ad31828b0819ee65d0fa2831f3b"`);
        await queryRunner.query(`ALTER TABLE "product_services" DROP CONSTRAINT "FK_cacb4dd5340e1e92513a3fe6971"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_ad31828b0819ee65d0fa2831f3"`);
        await queryRunner.query(`DROP TABLE "service_route_rules"`);
        await queryRunner.query(`DROP TYPE "public"."service_route_rules_match_type_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_cacb4dd5340e1e92513a3fe697"`);
        await queryRunner.query(`DROP TABLE "product_services"`);
        await queryRunner.query(`DROP TYPE "public"."product_services_status_enum"`);
    }

}
