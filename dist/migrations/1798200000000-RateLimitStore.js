"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RateLimitStore1798200000000 = void 0;
class RateLimitStore1798200000000 {
    async up(queryRunner) {
        await queryRunner.query(`CREATE TABLE IF NOT EXISTS api_rate_limits (
      key text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL
    )`);
        await queryRunner.query('CREATE INDEX IF NOT EXISTS api_rate_limits_expiry ON api_rate_limits (expires_at)');
    }
    async down(queryRunner) {
        // The table predates this repair migration and must survive rollback.
        await queryRunner.query('DROP INDEX IF EXISTS api_rate_limits_expiry');
    }
}
exports.RateLimitStore1798200000000 = RateLimitStore1798200000000;
