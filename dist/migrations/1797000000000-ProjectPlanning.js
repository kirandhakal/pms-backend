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
        await db.query('ALTER TABLE projects ADD COLUMN visibility varchar NOT NULL DEFAULT \'project\'');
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
        await db.query(`CREATE TABLE project_iterations (
            id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES project_plans(project_id) ON DELETE CASCADE,
            name text NOT NULL, goal text NOT NULL, starts date NOT NULL, ends date NOT NULL CHECK(ends>=starts),
            review text, retrospective text, closed_at timestamptz)`);
        await db.query(`CREATE TABLE iteration_tasks (
            iteration_id uuid REFERENCES project_iterations(id) ON DELETE CASCADE, task_id uuid REFERENCES tasks(id) ON DELETE CASCADE,
            points integer NOT NULL CHECK(points>=0), PRIMARY KEY(iteration_id,task_id))`);
        await db.query(`CREATE TABLE iteration_events (
            id bigserial PRIMARY KEY, iteration_id uuid REFERENCES project_iterations(id) ON DELETE CASCADE,
            task_id uuid NOT NULL, points integer NOT NULL, done boolean NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now())`);
        await db.query("CREATE INDEX iteration_event_history ON iteration_events(iteration_id,recorded_at,id)");
        await db.query(`CREATE FUNCTION record_iteration_progress() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF TG_TABLE_NAME='iteration_tasks' THEN
                    INSERT INTO iteration_events(iteration_id,task_id,points,done)
                    SELECT NEW.iteration_id,NEW.task_id,NEW.points,status='Done' FROM tasks WHERE id=NEW.task_id;
                ELSE
                    INSERT INTO iteration_events(iteration_id,task_id,points,done)
                    SELECT it.iteration_id,it.task_id,it.points,NEW.status='Done' FROM iteration_tasks it JOIN project_iterations i ON i.id=it.iteration_id WHERE it.task_id=NEW.id AND i.closed_at IS NULL;
                END IF;
                RETURN NEW;
            END $$`);
        await db.query("CREATE TRIGGER track_iteration_scope AFTER INSERT OR UPDATE ON iteration_tasks FOR EACH ROW EXECUTE FUNCTION record_iteration_progress()");
        await db.query("CREATE TRIGGER track_iteration_done AFTER UPDATE OF status ON tasks FOR EACH ROW WHEN(OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION record_iteration_progress()");
        await db.query(`CREATE TABLE project_phase_approvals (
            stage_id uuid PRIMARY KEY REFERENCES workflow_stages(id) ON DELETE CASCADE,
            approved_by uuid NOT NULL REFERENCES users(id), approved_at timestamptz NOT NULL DEFAULT now())`);
        await db.query(`CREATE FUNCTION enforce_planned_stage() RETURNS trigger LANGUAGE plpgsql AS $$
            DECLARE stage_limit integer; gated boolean;
            BEGIN
                IF NEW."stageId" IS NULL OR NEW."isArchived" THEN RETURN NEW; END IF;
                IF TG_OP='UPDATE' THEN
                    IF NEW."stageId" IS NOT DISTINCT FROM OLD."stageId" AND NOT OLD."isArchived" THEN RETURN NEW; END IF;
                END IF;
                IF NOT EXISTS(SELECT 1 FROM project_plans pp JOIN projects p ON p.id=pp.project_id WHERE p."workflowId"=NEW."workflowId") THEN RETURN NEW; END IF;
                IF TG_OP='UPDATE' THEN
                    SELECT coalesce((settings->>'requireApproval')::boolean,false) INTO gated FROM workflow_stages WHERE id=OLD."stageId";
                    IF gated AND OLD."stageId" IS DISTINCT FROM NEW."stageId" AND NOT EXISTS(SELECT 1 FROM project_phase_approvals WHERE stage_id=OLD."stageId") THEN
                        RAISE EXCEPTION 'Phase approval required before moving this task' USING ERRCODE='P0001';
                    END IF;
                END IF;
                SELECT (settings->>'maxWipLimit')::integer INTO stage_limit FROM workflow_stages WHERE id=NEW."stageId" FOR UPDATE;
                IF stage_limit IS NOT NULL AND (SELECT count(*) FROM tasks WHERE "stageId"=NEW."stageId" AND NOT "isArchived" AND id<>NEW.id)>=stage_limit THEN
                    RAISE EXCEPTION 'Stage work-in-progress limit reached' USING ERRCODE='P0001';
                END IF;
                RETURN NEW;
            END $$`);
        await db.query('CREATE TRIGGER check_planned_stage BEFORE INSERT OR UPDATE OF "stageId","isArchived" ON tasks FOR EACH ROW EXECUTE FUNCTION enforce_planned_stage()');
    }
    async down(db) {
        await db.query("DROP TRIGGER track_iteration_done ON tasks");
        await db.query("DROP TABLE iteration_events,iteration_tasks,project_iterations");
        await db.query("DROP FUNCTION record_iteration_progress()");
        await db.query("DROP TRIGGER check_planned_stage ON tasks");
        await db.query("DROP FUNCTION enforce_planned_stage()");
        await db.query("DROP TABLE project_phase_approvals");
        await db.query("ALTER TABLE projects DROP COLUMN visibility");
        await db.query("DROP TABLE project_planning_reports,project_plans,project_methodologies");
    }
}
exports.ProjectPlanning1797000000000 = ProjectPlanning1797000000000;
