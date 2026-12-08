"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProjectCapacity1797900000000 = void 0;
class ProjectCapacity1797900000000 {
    async up(m) {
        await m.query(`CREATE TABLE project_member_capacity(project_id uuid NOT NULL REFERENCES projects(id),user_id uuid NOT NULL REFERENCES users(id),starts date NOT NULL,ends date NOT NULL CHECK(ends>=starts),percentage numeric NOT NULL CHECK(percentage BETWEEN 0 AND 100),actor uuid NOT NULL REFERENCES users(id),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(project_id,user_id,starts))`);
    }
    async down(m) { await m.query('DROP TABLE project_member_capacity'); }
}
exports.ProjectCapacity1797900000000 = ProjectCapacity1797900000000;
