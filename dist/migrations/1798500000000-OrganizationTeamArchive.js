"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrganizationTeamArchive1798500000000 = void 0;
class OrganizationTeamArchive1798500000000 {
    async up(db) {
        await db.query(`ALTER TABLE organization_workgroups ADD COLUMN archived_at timestamptz;
            ALTER TABLE employment_changes ADD COLUMN resolved_at timestamptz,
                ADD COLUMN resolved_by uuid, ADD COLUMN resolution text;`);
    }
    async down(db) {
        await db.query(`ALTER TABLE employment_changes DROP COLUMN resolved_at, DROP COLUMN resolved_by, DROP COLUMN resolution;
            ALTER TABLE organization_workgroups DROP COLUMN archived_at;`);
    }
}
exports.OrganizationTeamArchive1798500000000 = OrganizationTeamArchive1798500000000;
