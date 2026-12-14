import { MigrationInterface, QueryRunner } from 'typeorm';
export class Capacity1797200000000 implements MigrationInterface {
 async up(m:QueryRunner) {
  await m.query(`CREATE TABLE member_capacity (organization_id uuid REFERENCES organizations(id), user_id uuid REFERENCES users(id), hours numeric NOT NULL CHECK(hours>=0 AND hours<=24), days integer[] NOT NULL, PRIMARY KEY(organization_id,user_id))`);
  await m.query(`CREATE TABLE capacity_audit (id bigserial PRIMARY KEY, organization_id uuid NOT NULL, user_id uuid NOT NULL, actor uuid NOT NULL, settings jsonb NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now())`);
 }
 async down(m:QueryRunner) {await m.query('DROP TABLE capacity_audit,member_capacity');}
}
