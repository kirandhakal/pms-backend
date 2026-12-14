"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportSharing1798100000000 = void 0;
class ReportSharing1798100000000 {
    async up(m) { await m.query(`CREATE TABLE project_report_shares(report_id uuid NOT NULL REFERENCES project_report_archives(id),user_id uuid NOT NULL REFERENCES users(id),actor uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(report_id,user_id))`); }
    async down(m) { await m.query('DROP TABLE project_report_shares'); }
}
exports.ReportSharing1798100000000 = ReportSharing1798100000000;
