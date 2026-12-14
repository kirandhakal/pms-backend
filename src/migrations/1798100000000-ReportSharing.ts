import {MigrationInterface,QueryRunner} from 'typeorm';
export class ReportSharing1798100000000 implements MigrationInterface {
 async up(m:QueryRunner){await m.query(`CREATE TABLE project_report_shares(report_id uuid NOT NULL REFERENCES project_report_archives(id),user_id uuid NOT NULL REFERENCES users(id),actor uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(report_id,user_id))`);}
 async down(m:QueryRunner){await m.query('DROP TABLE project_report_shares');}
}
