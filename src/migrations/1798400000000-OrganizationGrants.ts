import {MigrationInterface, QueryRunner} from "typeorm";

const added = ["ORG_SETTINGS", "DEPARTMENT_MANAGE", "EMPLOYEE_ASSIGN", "EMPLOYEE_TRANSFER", "EMPLOYEE_PROMOTE", "EMPLOYMENT_HISTORY", "ORG_WORKLOAD", "ORG_REPORT_EXPORT"];

export class OrganizationGrants1798400000000 implements MigrationInterface {
    async up(db:QueryRunner) {
        for (const key of added) {
            await db.query(`ALTER TYPE organization_permissions_permission_enum ADD VALUE IF NOT EXISTS '${key}'`);
        }
    }

    async down(db:QueryRunner) {
        await db.query("DELETE FROM organization_permissions WHERE permission::text=ANY($1)",[added]);
        await db.query(`UPDATE organization_role_permissions SET permissions=ARRAY(
            SELECT item FROM unnest(permissions) item WHERE NOT item=ANY($1::text[])
        ) WHERE permissions && $1::text[]`,[added]);
        // Keep the PostgreSQL enum values so rollback can preserve other permission records.
    }
}
