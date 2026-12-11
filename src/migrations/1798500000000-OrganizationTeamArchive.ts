import { MigrationInterface, QueryRunner } from "typeorm";

export class OrganizationTeamArchive1798500000000 implements MigrationInterface {
    async up(db:QueryRunner) {
        await db.query(`ALTER TABLE organization_workgroups ADD COLUMN archived_at timestamptz;
            ALTER TABLE employment_changes ADD COLUMN resolved_at timestamptz,
                ADD COLUMN resolved_by uuid, ADD COLUMN resolution text;`);
    }

    async down(db:QueryRunner) {
        await db.query(`ALTER TABLE employment_changes DROP COLUMN resolved_at, DROP COLUMN resolved_by, DROP COLUMN resolution;
            ALTER TABLE organization_workgroups DROP COLUMN archived_at;`);
    }
}
