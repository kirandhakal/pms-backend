"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportJobs1797800000000 = void 0;
class ReportJobs1797800000000 {
    async up(m) {
        await m.query(`CREATE TABLE project_report_jobs(id bigserial PRIMARY KEY, project_id uuid NOT NULL REFERENCES projects(id), event_key text NOT NULL UNIQUE, kind text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, last_error text)`);
        await m.query(`CREATE INDEX pending_report_jobs ON project_report_jobs(id) WHERE processed_at IS NULL`);
        await m.query(`CREATE FUNCTION enqueue_project_report() RETURNS trigger LANGUAGE plpgsql AS $$
   BEGIN
    IF TG_TABLE_NAME='project_phase_events' THEN
     IF NEW.state='complete' THEN INSERT INTO project_report_jobs(project_id,event_key,kind) VALUES(NEW.project_id,'phase:'||NEW.id,'phase'); END IF;
    ELSIF TG_TABLE_NAME='project_iterations' THEN
     IF NEW.closed_at IS NOT NULL AND OLD.closed_at IS NULL THEN INSERT INTO project_report_jobs(project_id,event_key,kind) VALUES(NEW.project_id,'iteration:'||NEW.id,'sprint') ON CONFLICT DO NOTHING; END IF;
    ELSE
     IF NEW.status='completed' AND OLD.status IS DISTINCT FROM NEW.status THEN INSERT INTO project_report_jobs(project_id,event_key,kind) VALUES(NEW.id,'completion:'||NEW.id||':'||NEW."updatedAt",'completion') ON CONFLICT DO NOTHING; END IF;
    END IF;
    RETURN NEW;
   END $$`);
        await m.query('CREATE TRIGGER phase_report AFTER INSERT ON project_phase_events FOR EACH ROW EXECUTE FUNCTION enqueue_project_report()');
        await m.query('CREATE TRIGGER sprint_report AFTER UPDATE ON project_iterations FOR EACH ROW EXECUTE FUNCTION enqueue_project_report()');
        await m.query('CREATE TRIGGER completion_report AFTER UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION enqueue_project_report()');
    }
    async down(m) { await m.query('DROP TRIGGER phase_report ON project_phase_events'); await m.query('DROP TRIGGER sprint_report ON project_iterations'); await m.query('DROP TRIGGER completion_report ON projects'); await m.query('DROP FUNCTION enqueue_project_report()'); await m.query('DROP TABLE project_report_jobs'); }
}
exports.ReportJobs1797800000000 = ReportJobs1797800000000;
