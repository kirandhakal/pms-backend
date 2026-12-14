import { MigrationInterface, QueryRunner } from 'typeorm';

export class RateLimitStore1798200000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS api_rate_limits (
      key text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL
    )`);
    await queryRunner.query('CREATE INDEX IF NOT EXISTS api_rate_limits_expiry ON api_rate_limits (expires_at)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // The table predates this repair migration and must survive rollback.
    await queryRunner.query('DROP INDEX IF EXISTS api_rate_limits_expiry');
  }
}
