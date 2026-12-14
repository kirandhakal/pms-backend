"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Capacity1797200000000 = void 0;
class Capacity1797200000000 {
    async up(m) {
        await m.query(`CREATE TABLE member_capacity (organization_id uuid REFERENCES organizations(id), user_id uuid REFERENCES users(id), hours numeric NOT NULL CHECK(hours>=0 AND hours<=24), days integer[] NOT NULL, PRIMARY KEY(organization_id,user_id))`);
        await m.query(`CREATE TABLE capacity_audit (id bigserial PRIMARY KEY, organization_id uuid NOT NULL, user_id uuid NOT NULL, actor uuid NOT NULL, settings jsonb NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now())`);
    }
    async down(m) { await m.query('DROP TABLE capacity_audit,member_capacity'); }
}
exports.Capacity1797200000000 = Capacity1797200000000;
