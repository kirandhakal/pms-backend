"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PasswordRecovery1796600000000 = void 0;
class PasswordRecovery1796600000000 {
    async up(q) {
        await q.query(`CREATE TABLE password_recovery (email text PRIMARY KEY, otp_hash text NOT NULL, expires_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0, token_hash text, token_expires_at timestamptz)`);
        await q.query(`CREATE TABLE api_rate_limits (key text PRIMARY KEY, hits integer NOT NULL, expires_at timestamptz NOT NULL)`);
    }
    async down(q) { await q.query('DROP TABLE password_recovery'); await q.query('DROP TABLE api_rate_limits'); }
}
exports.PasswordRecovery1796600000000 = PasswordRecovery1796600000000;
