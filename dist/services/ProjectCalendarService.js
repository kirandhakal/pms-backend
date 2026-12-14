"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.projectCalendar = projectCalendar;
const data_source_1 = require("../config/data-source");
const ProjectAccess_1 = require("./ProjectAccess");
const Meeting_1 = require("../entities/Meeting");
async function projectCalendar(actor, org, id) {
    const access = await (0, ProjectAccess_1.projectAccess)(actor, id, org);
    const [tasks, stages, meetings, iterations, schedules] = await Promise.all([
        (0, ProjectAccess_1.projectTasks)(access, actor), (0, ProjectAccess_1.visibleStages)(access, actor),
        data_source_1.AppDataSource.manager.find(Meeting_1.Meeting, { where: { projectId: id, organizationId: org }, relations: ['participants'] }),
        data_source_1.AppDataSource.query('SELECT id,name,starts::text,ends::text FROM project_iterations WHERE project_id=$1', [id]),
        access.can('reports') ? data_source_1.AppDataSource.query('SELECT id,next_run::text FROM project_report_schedules WHERE project_id=$1 AND enabled', [id]) : Promise.resolve([])
    ]);
    const events = [];
    const add = (key, name, date, kind) => { if (date)
        events.push({ id: key, name, day: new Date(date).toISOString().slice(0, 10), kind }); };
    add(`project:${id}:start`, 'Project start', access.project.startDate, 'project');
    add(`project:${id}:end`, 'Project end', access.project.endDate, 'project');
    for (const t of tasks)
        add(`task:${t.id}`, t.name, t.dueDate, 'task');
    for (const s of stages)
        add(`stage:${s.id}`, s.name, s.settings?.rules?.deadline, 'stage');
    for (const m of meetings)
        if (m.visibility === 'PUBLIC' || m.createdById === actor || m.participants.some(p => p.userId === actor))
            add(`meeting:${m.id}`, m.title, m.scheduledAt, 'meeting');
    for (const i of iterations) {
        add(`iteration:${i.id}:start`, `${i.name} starts`, i.starts, 'iteration');
        add(`iteration:${i.id}:end`, `${i.name} ends`, i.ends, 'iteration');
    }
    for (const s of schedules)
        add(`report:${s.id}`, 'Scheduled report', s.next_run, 'report');
    return events.sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
}
