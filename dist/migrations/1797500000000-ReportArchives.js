"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportArchives1797500000000 = void 0;
class ReportArchives1797500000000 {
    async up(m) {
        await m.query(`CREATE TABLE project_report_archives(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id), kind text NOT NULL, starts date NOT NULL, ends date NOT NULL CHECK(ends>=starts), workflow_version integer NOT NULL, kpi_version integer NOT NULL, content jsonb NOT NULL, actor uuid NOT NULL REFERENCES users(id), deduplication_key text UNIQUE, created_at timestamptz NOT NULL DEFAULT now())`);
        await m.query('CREATE INDEX report_archive_project ON project_report_archives(project_id,created_at DESC)');
        await m.query(`CREATE TABLE project_report_schedules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL REFERENCES projects(id), actor uuid NOT NULL REFERENCES users(id), interval_days integer NOT NULL CHECK(interval_days BETWEEN 1 AND 366), next_run date NOT NULL, enabled boolean NOT NULL DEFAULT true, last_error text, UNIQUE(project_id))`);
    }
    async down(m) { await m.query('DROP TABLE project_report_schedules,project_report_archives'); }
}
exports.ReportArchives1797500000000 = ReportArchives1797500000000;
