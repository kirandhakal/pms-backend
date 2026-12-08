"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MeetingLinks1798000000000 = void 0;
class MeetingLinks1798000000000 {
    async up(m) { await m.query('ALTER TABLE meetings ADD COLUMN "taskId" uuid REFERENCES tasks(id), ADD COLUMN "stageId" uuid REFERENCES workflow_stages(id), ADD COLUMN "workgroupId" uuid REFERENCES organization_workgroups(id)'); }
    async down(m) { await m.query('ALTER TABLE meetings DROP COLUMN "taskId", DROP COLUMN "stageId", DROP COLUMN "workgroupId"'); }
}
exports.MeetingLinks1798000000000 = MeetingLinks1798000000000;
