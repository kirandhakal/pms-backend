import {MigrationInterface,QueryRunner} from 'typeorm';
export class DocumentLinks1797600000000 implements MigrationInterface {
 async up(m:QueryRunner){
  await m.query('ALTER TABLE project_documents ADD COLUMN "stageId" uuid REFERENCES workflow_stages(id), ADD COLUMN "taskId" uuid REFERENCES tasks(id), ADD COLUMN "meetingId" uuid REFERENCES meetings(id), ADD COLUMN "previousVersionId" uuid REFERENCES project_documents(id)');
  await m.query('CREATE INDEX document_stage ON project_documents("stageId")');
 }
 async down(m:QueryRunner){await m.query('ALTER TABLE project_documents DROP COLUMN "stageId", DROP COLUMN "taskId", DROP COLUMN "meetingId", DROP COLUMN "previousVersionId"');}
}
