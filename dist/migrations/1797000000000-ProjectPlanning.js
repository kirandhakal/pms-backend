"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProjectPlanning1797000000000 = void 0;
const templates = [
    ["agile", "Agile", "Deliver in iterations and adapt the backlog after feedback.", ["Product vision", "Backlog", "Planning", "Iterative development", "Testing", "Review", "Release", "Feedback"]],
    ["scrum", "Scrum", "An Agile framework organized around sprint goals and reviews.", ["Product backlog", "Sprint planning", "Sprint backlog", "In progress", "Review", "Done"]],
    ["waterfall", "Waterfall", "Progress through sequential phases with planned deliverables.", ["Requirement analysis", "System design", "Implementation", "Testing", "Deployment", "Maintenance"]],
    ["kanban", "Kanban", "Manage continuous flow and limit work in progress.", ["Backlog", "Ready", "In progress", "Review", "Done"]],
    ["hybrid", "Hybrid", "Choose the working method for each phase.", ["Research", "Delivery", "Maintenance"]],
    ["custom", "Custom", "Define the stages that fit your project.", []],
];
class ProjectPlanning1797000000000 {
    async up(db) {
        await db.query("CREATE TABLE project_methodologies (key text PRIMARY KEY, name text NOT NULL, description text NOT NULL, stages jsonb NOT NULL)");
        for (const [key, name, description, stages] of templates)
            await db.query("INSERT INTO project_methodologies VALUES($1,$2,$3,$4)", [key, name, description, JSON.stringify(stages)]);
        await db.query(`CREATE TABLE project_plans (
            project_id uuid PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
            organization_id uuid NOT NULL REFERENCES organizations(id), code text NOT NULL,
            methodology text NOT NULL REFERENCES project_methodologies(key), config jsonb NOT NULL,
            UNIQUE(organization_id,code))`);
        await db.query(`CREATE TABLE project_planning_reports (
            project_id uuid REFERENCES project_plans(project_id) ON DELETE CASCADE, version integer NOT NULL,
            generated_at timestamptz NOT NULL DEFAULT now(), generated_by uuid REFERENCES users(id),
            content jsonb NOT NULL, PRIMARY KEY(project_id,version))`);
    }
    async down(db) {
        await db.query("DROP TABLE project_planning_reports,project_plans,project_methodologies");
    }
}
exports.ProjectPlanning1797000000000 = ProjectPlanning1797000000000;
