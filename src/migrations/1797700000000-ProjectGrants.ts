import {MigrationInterface,QueryRunner} from 'typeorm';
export class ProjectGrants1797700000000 implements MigrationInterface {
 async up(m:QueryRunner){
  await m.query(`CREATE TABLE project_permission_grants(project_id uuid NOT NULL REFERENCES projects(id), user_id uuid NOT NULL REFERENCES users(id), permission text NOT NULL, actor uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(project_id,user_id,permission))`);
  await m.query(`CREATE TABLE project_permission_audit(id bigserial PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), user_id uuid NOT NULL REFERENCES users(id), permission text NOT NULL, granted boolean NOT NULL, actor uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now())`);
  await m.query('CREATE INDEX project_grant_history ON project_permission_audit(project_id,id DESC)');
 }
 async down(m:QueryRunner){await m.query('DROP TABLE project_permission_audit,project_permission_grants');}
}
