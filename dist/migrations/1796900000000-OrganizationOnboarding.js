"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrganizationOnboarding1796900000000 = void 0;
class OrganizationOnboarding1796900000000 {
    async up(db) {
        await db.query(`CREATE TABLE organization_profiles (
            org_id uuid PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
            code text NOT NULL UNIQUE, policy text NOT NULL DEFAULT 'approval' CHECK(policy IN ('approval','invitation')),
            details jsonb NOT NULL DEFAULT '{}'
        )`);
        await db.query(`INSERT INTO organization_profiles(org_id,code)
            SELECT id, upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)) FROM organizations`);
        await db.query(`CREATE TABLE organization_workgroups (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
            name text NOT NULL, department_ids uuid[] NOT NULL DEFAULT '{}', leader_id uuid REFERENCES users(id),
            member_ids uuid[] NOT NULL DEFAULT '{}', UNIQUE(org_id,name)
        )`);
        await db.query(`CREATE TABLE organization_role_permissions (
            role_id uuid PRIMARY KEY REFERENCES team_roles(id) ON DELETE CASCADE, permissions text[] NOT NULL DEFAULT '{}'
        )`);
        await db.query(`CREATE TABLE organization_join_requests (
            org_id uuid REFERENCES organizations(id) ON DELETE CASCADE, user_id uuid REFERENCES users(id) ON DELETE CASCADE,
            requested_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(org_id,user_id)
        )`);
    }
    async down(db) {
        await db.query("DROP TABLE organization_join_requests, organization_role_permissions, organization_workgroups, organization_profiles");
    }
}
exports.OrganizationOnboarding1796900000000 = OrganizationOnboarding1796900000000;
