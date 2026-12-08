import { MigrationInterface, QueryRunner } from 'typeorm';
export class Workload1797300000000 implements MigrationInterface {
 async up(m:QueryRunner) {
  await m.query(`CREATE TABLE capacity_exceptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organization_id uuid NOT NULL REFERENCES organizations(id), user_id uuid REFERENCES users(id), starts date NOT NULL, ends date NOT NULL CHECK(ends>=starts), hours numeric NOT NULL CHECK(hours>=0 AND hours<=24), reason text NOT NULL, actor uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now())`);
  await m.query('CREATE INDEX capacity_exception_period ON capacity_exceptions(organization_id,starts,ends)');
  await m.query(`CREATE TABLE workload_settings(organization_id uuid PRIMARY KEY REFERENCES organizations(id), thresholds jsonb NOT NULL)`);
 }
 async down(m:QueryRunner) {await m.query('DROP TABLE workload_settings,capacity_exceptions');}
}
