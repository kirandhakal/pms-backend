"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const auth_1 = require("../middlewares/auth");
const data_source_1 = require("../config/data-source");
const Project_1 = require("../entities/Project");
const ProjectAccess_1 = require("../services/ProjectAccess");
const errorHandler_1 = require("../middlewares/errorHandler");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
const name = zod_1.z.string().trim().min(1);
const projectInput = zod_1.z.object({ name: name.max(150) }).strict();
const taskInput = zod_1.z.object({ name: name.max(200) }).strict();
const taskUpdate = zod_1.z.object({ status: zod_1.z.enum(["Todo", "In Progress", "Done"]) }).strict();
router.get("/my-work", async (req, res) => {
    const userId = req.user.id;
    const projects = await data_source_1.AppDataSource.getRepository(Project_1.Project).createQueryBuilder("p")
        .innerJoin("tasks", "t", '(t."projectId"=p.id OR (t."projectId" IS NULL AND t."workflowId"=p."workflowId"))')
        .where('t."assigneeId"=:userId AND t."isArchived"=false', { userId }).distinct(true).getMany();
    const rows = [];
    for (const project of projects) {
        try {
            const access = await (0, ProjectAccess_1.projectAccess)(userId, project.id, project.teamId);
            const stages = (await (0, ProjectAccess_1.visibleStages)(access, userId)).map(stage => stage.id);
            const tasks = await data_source_1.AppDataSource.query(`SELECT t.id, t.name, t.status,
                COALESCE(o.name, team.name) AS organization, p.name AS project
                FROM projects p JOIN teams team ON team.id=p."teamId"
                LEFT JOIN organizations o ON o.id=p."teamId"
                JOIN tasks t ON (t."projectId"=p.id OR (t."projectId" IS NULL AND t."workflowId"=p."workflowId"))
                WHERE p.id=$1 AND t."assigneeId"=$2 AND NOT t."isArchived"
                AND (t."teamId" IS NULL OR t."teamId"=p."teamId")
                AND (t."stageId" IS NULL OR t."stageId"=ANY($3::uuid[])) ORDER BY t.name,t.id`, [project.id, userId, stages]);
            rows.push(...tasks);
        }
        catch (error) {
            if (!(error instanceof errorHandler_1.ApiError) || ![403, 404].includes(error.statusCode))
                throw error;
        }
    }
    res.json(rows);
});
router.get("/projects", async (req, res) => {
    const rows = await data_source_1.AppDataSource.query(`
        SELECT p.id, p.name, COALESCE(jsonb_agg(jsonb_build_object(
            'id', t.id, 'name', t.name, 'status', t.status, 'subtasks', COALESCE((
                SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'done', s.done)
                                 ORDER BY s.created_at, s.id)
                FROM personal_subtasks s WHERE s.task_id = t.id
            ), '[]')
        ) ORDER BY t.created_at, t.id) FILTER (WHERE t.id IS NOT NULL), '[]') AS tasks
        FROM personal_projects p LEFT JOIN personal_tasks t ON t.project_id = p.id
        WHERE p.owner_id = $1 GROUP BY p.id ORDER BY p.created_at, p.id
    `, [req.user.id]);
    res.json(rows);
});
router.post("/projects", async (req, res) => {
    const input = projectInput.safeParse(req.body);
    if (!input.success)
        return res.status(400).json({ message: "Enter a project name (1–150 characters)." });
    const [project] = await data_source_1.AppDataSource.query("INSERT INTO personal_projects(owner_id, name) VALUES ($1,$2) RETURNING id, name", [req.user.id, input.data.name]);
    res.status(201).json({ ...project, tasks: [] });
});
router.post("/projects/:id/tasks", async (req, res) => {
    const input = taskInput.safeParse(req.body);
    if (!input.success || !zod_1.z.uuid().safeParse(req.params.id).success)
        return res.status(400).json({ message: "Invalid project or task name." });
    const [task] = await data_source_1.AppDataSource.query(`INSERT INTO personal_tasks(project_id,name)
        SELECT id,$3 FROM personal_projects WHERE id=$1 AND owner_id=$2 RETURNING id,name,status`, [req.params.id, req.user.id, input.data.name]);
    if (!task)
        return res.status(404).json({ message: "Project not found." });
    res.status(201).json({ ...task, subtasks: [] });
});
router.patch("/tasks/:id", async (req, res) => {
    const input = taskUpdate.safeParse(req.body);
    if (!input.success || !zod_1.z.uuid().safeParse(req.params.id).success)
        return res.status(400).json({ message: "Invalid task or status." });
    const [rows] = await data_source_1.AppDataSource.query(`UPDATE personal_tasks t SET status=$3 FROM personal_projects p
        WHERE t.project_id=p.id AND t.id=$1 AND p.owner_id=$2 RETURNING t.id,t.name,t.status`, [req.params.id, req.user.id, input.data.status]);
    if (!rows.length)
        return res.status(404).json({ message: "Task not found." });
    res.json(rows[0]);
});
router.post("/tasks/:id/subtasks", async (req, res) => {
    const input = taskInput.safeParse(req.body);
    if (!input.success || !zod_1.z.uuid().safeParse(req.params.id).success)
        return res.status(400).json({ message: "Invalid task or subtask name." });
    const [subtask] = await data_source_1.AppDataSource.query(`INSERT INTO personal_subtasks(task_id,name)
        SELECT t.id,$3 FROM personal_tasks t JOIN personal_projects p ON p.id=t.project_id
        WHERE t.id=$1 AND p.owner_id=$2 RETURNING id,name,done`, [req.params.id, req.user.id, input.data.name]);
    if (!subtask)
        return res.status(404).json({ message: "Task not found." });
    res.status(201).json(subtask);
});
router.patch("/subtasks/:id", async (req, res) => {
    const input = zod_1.z.object({ done: zod_1.z.boolean() }).strict().safeParse(req.body);
    if (!input.success || !zod_1.z.uuid().safeParse(req.params.id).success)
        return res.status(400).json({ message: "Invalid subtask update." });
    const [rows] = await data_source_1.AppDataSource.query(`UPDATE personal_subtasks s SET done=$3
        FROM personal_tasks t JOIN personal_projects p ON p.id=t.project_id
        WHERE s.task_id=t.id AND s.id=$1 AND p.owner_id=$2 RETURNING s.id,s.name,s.done`, [req.params.id, req.user.id, input.data.done]);
    if (!rows.length)
        return res.status(404).json({ message: "Subtask not found." });
    res.json(rows[0]);
});
exports.default = router;
