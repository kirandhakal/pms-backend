"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.Performance1797400000000 = void 0;
class Performance1797400000000 {
    async up(m) {
        await m.query(`CREATE TABLE project_kpi_configs(project_id uuid REFERENCES projects(id), version integer NOT NULL, definitions jsonb NOT NULL, actor uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(project_id,version))`);
        await m.query(`CREATE TABLE project_kpi_evaluations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id), config_version integer NOT NULL, subject_id uuid REFERENCES users(id), starts date NOT NULL, ends date NOT NULL CHECK(ends>=starts), result jsonb NOT NULL, actor uuid NOT NULL REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(project_id,config_version) REFERENCES project_kpi_configs(project_id,version))`);
        await m.query('CREATE INDEX kpi_history ON project_kpi_evaluations(project_id,created_at DESC)');
        await m.query(`CREATE TABLE project_kpi_corrections(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), evaluation_id uuid NOT NULL REFERENCES project_kpi_evaluations(id), actor uuid NOT NULL REFERENCES users(id), message text NOT NULL, response text, resolved_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz)`);
    }
    async down(m) { await m.query('DROP TABLE project_kpi_corrections,project_kpi_evaluations,project_kpi_configs'); }
}
exports.Performance1797400000000 = Performance1797400000000;
