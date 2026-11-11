import type { MigrationInterface, QueryRunner } from 'typeorm';

/** Images attached to rules: the list on the rule, the bytes in `rule_images`. */
export class RuleImages1763000000000 implements MigrationInterface {
  name = 'RuleImages1763000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "rules" ADD "images" jsonb NOT NULL DEFAULT '[]'`);
    await queryRunner.query(`CREATE TABLE "rule_images" ("user_id" uuid NOT NULL, "id" character varying(100) NOT NULL, "mime" character varying(50) NOT NULL, "data" bytea NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_rule_images" PRIMARY KEY ("user_id", "id"))`);
    await queryRunner.query(`ALTER TABLE "rule_images" ADD CONSTRAINT "FK_rule_images_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "rule_images"`);
    await queryRunner.query(`ALTER TABLE "rules" DROP COLUMN "images"`);
  }
}
