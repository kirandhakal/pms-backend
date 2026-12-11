"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrganizationEmployees1798300000000 = void 0;
class OrganizationEmployees1798300000000 {
    async up(db) {
        await db.query(`ALTER TABLE departments ADD COLUMN code varchar(40),
            ADD COLUMN "parentId" uuid REFERENCES departments(id);
            CREATE UNIQUE INDEX department_code ON departments ("organizationId", lower(code)) WHERE code IS NOT NULL;
            ALTER TABLE user_organizations ADD COLUMN "primaryDepartmentId" uuid REFERENCES departments(id),
            ADD COLUMN "employeeIdentifier" varchar(80), ADD COLUMN designation varchar(100),
            ADD COLUMN grade varchar(80), ADD COLUMN "reportingManagerId" uuid REFERENCES users(id),
            ADD COLUMN "employmentStatus" varchar(20) NOT NULL DEFAULT 'active';
            UPDATE user_organizations membership SET "primaryDepartmentId"=department.id
                FROM users employee JOIN departments department ON department.id=employee."departmentId"
                WHERE membership."userId"=employee.id AND membership."organizationId"=department."organizationId";
            CREATE UNIQUE INDEX employee_identifier ON user_organizations ("organizationId", lower("employeeIdentifier"))
                WHERE "employeeIdentifier" IS NOT NULL;
            CREATE TABLE employment_changes (
                id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
                org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
                user_id uuid NOT NULL, actor_id uuid NOT NULL,
                kind text NOT NULL, reason text NOT NULL,
                effective_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
                status text NOT NULL, previous jsonb, changes jsonb NOT NULL
            );
            CREATE INDEX employment_timeline ON employment_changes (org_id, user_id, effective_at DESC);
            CREATE INDEX employment_due ON employment_changes (effective_at) WHERE status = 'scheduled';`);
    }
    async down(db) {
        await db.query(`DROP TABLE employment_changes;
            DROP INDEX employee_identifier;
            ALTER TABLE user_organizations DROP COLUMN "primaryDepartmentId", DROP COLUMN "employeeIdentifier",
                DROP COLUMN designation, DROP COLUMN grade, DROP COLUMN "reportingManagerId", DROP COLUMN "employmentStatus";
            DROP INDEX department_code;
            ALTER TABLE departments DROP COLUMN code, DROP COLUMN "parentId";`);
    }
}
exports.OrganizationEmployees1798300000000 = OrganizationEmployees1798300000000;
