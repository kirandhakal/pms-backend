import {MigrationInterface,QueryRunner} from 'typeorm';
export class MeetingLinks1798000000000 implements MigrationInterface {
 async up(m:QueryRunner){await m.query('ALTER TABLE meetings ADD COLUMN "taskId" uuid REFERENCES tasks(id), ADD COLUMN "stageId" uuid REFERENCES workflow_stages(id), ADD COLUMN "workgroupId" uuid REFERENCES organization_workgroups(id)');}
 async down(m:QueryRunner){await m.query('ALTER TABLE meetings DROP COLUMN "taskId", DROP COLUMN "stageId", DROP COLUMN "workgroupId"');}
}
