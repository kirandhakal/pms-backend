"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PersonalWorkspace1796700000000 = void 0;
class PersonalWorkspace1796700000000 {
    async up(db) {
        await db.query(`CREATE TABLE personal_projects (
            id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
            owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name varchar(150) NOT NULL,
            created_at timestamptz NOT NULL DEFAULT now()
        )`);
        await db.query("CREATE INDEX personal_project_owner ON personal_projects(owner_id, created_at)");
        await db.query(`CREATE TABLE personal_tasks (
            id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
            project_id uuid NOT NULL REFERENCES personal_projects(id) ON DELETE CASCADE,
            name varchar(200) NOT NULL,
            status text NOT NULL DEFAULT 'Todo' CHECK (status IN ('Todo','In Progress','Done')),
            created_at timestamptz NOT NULL DEFAULT now()
        )`);
        await db.query("CREATE INDEX personal_task_project ON personal_tasks(project_id)");
    }
    async down(db) {
        await db.query("DROP TABLE personal_tasks");
        await db.query("DROP TABLE personal_projects");
    }
}
exports.PersonalWorkspace1796700000000 = PersonalWorkspace1796700000000;
