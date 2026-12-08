"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DynamicWorkflows1797100000000 = void 0;
class DynamicWorkflows1797100000000 {
    async up(m) {
        await m.query(`CREATE TABLE project_workflow_versions (
            project_id uuid REFERENCES projects ON DELETE CASCADE, version integer NOT NULL,
            actor uuid REFERENCES users, recorded_at timestamptz NOT NULL DEFAULT now(),
            config jsonb NOT NULL, statuses jsonb NOT NULL, metrics jsonb NOT NULL, PRIMARY KEY(project_id,version))`);
        await m.query(`CREATE TABLE project_phase_events (
            id bigserial PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects ON DELETE CASCADE,
            stage_id uuid NOT NULL REFERENCES workflow_stages, stage_name text NOT NULL,
            version integer NOT NULL, actor uuid NOT NULL REFERENCES users,
            state text NOT NULL CHECK(state IN ('active','complete')),
            evidence text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
            elapsed_seconds double precision)`);
        await m.query(`UPDATE workflow_stages s SET settings=coalesce(s.settings,'{}'::jsonb) ||
            jsonb_build_object('rules',jsonb_strip_nulls(jsonb_build_object('deadline',planned->>'plannedEnd','deliverables',planned->>'deliverable')))
            FROM project_plans pp JOIN projects p ON p.id=pp.project_id
            CROSS JOIN LATERAL jsonb_array_elements(pp.config->'stages') planned
            WHERE s."workflowId"=p."workflowId" AND s.name=planned->>'name' AND NOT (coalesce(s.settings,'{}'::jsonb) ? 'rules')`);
        await m.query('CREATE INDEX phase_event_history ON project_phase_events(project_id,stage_id,id DESC)');
    }
    async down(m) {
        await m.query("DROP TABLE project_phase_events, project_workflow_versions");
    }
}
exports.DynamicWorkflows1797100000000 = DynamicWorkflows1797100000000;
