import { EntityManager } from "typeorm";
import { checkDependencies, notifyStageMember } from "./ProjectWorkflow";
import { AppDataSource } from "../config/data-source";
import { Workflow, WorkflowSettings, WorkflowTransition } from "../entities/Workflow";
import { WorkflowStage, StageSettings, StageVisibility } from "../entities/WorkflowStage";
import { WorkflowStageMember } from "../entities/WorkflowStageMember";
import { Task, TaskStatus } from "../entities/Task";
import { TaskActivity, TaskActivityType } from "../entities/TaskActivity";
import { ApiError } from "../middlewares/errorHandler";
import { PROJECT_WORKFLOW_STAGES, canViewStage, ProjectRole } from "../constants/workflow-stages";
import { worklogService } from "./WorklogService";

export interface StageTransitionResult {
    success: boolean;
    task: Task;
    fromStage: WorkflowStage;
    toStage: WorkflowStage;
    activity?: TaskActivity;
}

export interface CreateWorkflowDTO {
    name: string;
    description?: string;
    organizationId: string;
    createdById?: string;
    settings?: WorkflowSettings;
    stages?: Array<{
        name: string;
        order?: number;
        color?: string;
        isDefault?: boolean;
        isFinal?: boolean;
        settings?: StageSettings;
    }>;
    isDefault?: boolean;
}

/**
 * Default workflow stages
 */
export const DEFAULT_WORKFLOW_STAGES = [
    { name: "Backlog", order: 0, color: "#94a3b8", isDefault: true, isFinal: false },
    { name: "Developer", order: 1, color: "#3b82f6", isDefault: false, isFinal: false },
    { name: "DevOps", order: 2, color: "#8b5cf6", isDefault: false, isFinal: false },
    { name: "Tester", order: 3, color: "#f59e0b", isDefault: false, isFinal: false },
    { name: "Done", order: 4, color: "#22c55e", isDefault: false, isFinal: true }
];

/**
 * Workflow Engine - State Machine for Task Workflow Management
 * 
 * Provides:
 * - Workflow creation with customizable stages
 * - Stage transition validation
 * - Transition hooks (onEnter, onExit)
 * - Activity logging
 */
export class WorkflowEngine {
    private workflowRepo = AppDataSource.getRepository(Workflow);
    private stageRepo = AppDataSource.getRepository(WorkflowStage);
    private stageMemberRepo = AppDataSource.getRepository(WorkflowStageMember);
    private taskRepo = AppDataSource.getRepository(Task);
    private activityRepo = AppDataSource.getRepository(TaskActivity);

    /**
     * Create a new workflow with stages
     */
    async createWorkflow(data: CreateWorkflowDTO): Promise<Workflow> {
        const workflow = this.workflowRepo.create({
            name: data.name,
            description: data.description,
            organizationId: data.organizationId,
            createdById: data.createdById,
            settings: data.settings || {
                allowBackwardTransition: true,
                requireAssignee: false,
                notifyOnStageChange: true
            },
            isDefault: data.isDefault ?? false,
            isActive: true
        });

        const savedWorkflow = await this.workflowRepo.save(workflow);

        // Create stages
        const stagesData = data.stages?.length ? data.stages : DEFAULT_WORKFLOW_STAGES;

        const stages = stagesData.map((stage, index) => {
            return this.stageRepo.create({
                name: stage.name,
                order: stage.order ?? index,
                color: stage.color || "#6b7280",
                isDefault: stage.isDefault || false,
                isFinal: stage.isFinal || false,
                settings: 'settings' in stage ? stage.settings : undefined,
                workflowId: savedWorkflow.id,
                isActive: true
            });
        });

        await this.stageRepo.save(stages);

        // Generate default transitions (linear flow)
        const transitions = this.generateDefaultTransitions(stages);
        savedWorkflow.transitions = transitions;
        await this.workflowRepo.save(savedWorkflow);

        return this.getWorkflowById(savedWorkflow.id) as Promise<Workflow>;
    }

    /**
     * Create a project-specific workflow with role-based stage visibility
     */
    async createProjectWorkflow(
        projectName: string,
        organizationId: string,
        createdById?: string
    ): Promise<Workflow> {
        const stages = PROJECT_WORKFLOW_STAGES.map((stage) => ({
            name: stage.name,
            order: stage.order,
            color: stage.color,
            isDefault: stage.isDefault,
            isFinal: stage.isFinal,
            settings: {
                category: stage.category,
                assignedRole: stage.assignedRole,
                visibleToRoles: stage.visibleToRoles,
            },
        }));

        return this.createWorkflow({
            name: `${projectName} Workflow`,
            description: `Auto-generated workflow for ${projectName}`,
            organizationId,
            createdById,
            isDefault: false,
            settings: {
                allowBackwardTransition: true,
                requireAssignee: false,
                notifyOnStageChange: true,
            },
            stages,
        });
    }

    /**
     * Filter workflow stages by viewer's project role
     */
    async getVisibleStages(workflowId: string, viewerRole: ProjectRole): Promise<WorkflowStage[]> {
        const workflow = await this.getWorkflowById(workflowId);
        if (!workflow) {
            throw new ApiError("Workflow not found", 404);
        }

        return workflow.stages.filter((stage) =>
            canViewStage(
                { category: stage.settings?.category, settings: stage.settings },
                viewerRole
            )
        );
    }

    /**
     * Get workflow with stages
     */
    async getWorkflowById(workflowId: string): Promise<Workflow | null> {
        return this.workflowRepo.findOne({
            where: { id: workflowId },
            relations: ["stages", "stages.stageMembers"],
            order: { stages: { order: "ASC" } }
        });
    }

    /**
     * Get workflows for organization
     */
    async getWorkflowsByOrganization(organizationId: string): Promise<Workflow[]> {
        return this.workflowRepo.find({
            where: { organizationId, isActive: true },
            relations: ["stages"],
            order: { createdAt: "DESC", stages: { order: "ASC" } }
        });
    }

    /**
     * Get or create default workflow for organization
     */
    async getOrCreateDefaultWorkflow(organizationId: string, createdById?: string): Promise<Workflow> {
        // Check for existing default
        let workflow = await this.workflowRepo.findOne({
            where: { organizationId, isDefault: true, isActive: true },
            relations: ["stages"]
        });

        if (workflow) {
            return workflow;
        }

        // Create default workflow
        workflow = await this.createWorkflow({
            name: "Default Workflow",
            description: "Standard workflow with Developer, DevOps, and Tester stages",
            organizationId,
            createdById,
            settings: {
                allowBackwardTransition: true,
                requireAssignee: false,
                notifyOnStageChange: true
            }
        });

        workflow.isDefault = true;
        return this.workflowRepo.save(workflow);
    }

    /**
     * Add stage to workflow
     */
    async addStage(workflowId: string, data: {
        name: string;
        order?: number;
        color?: string;
        settings?: StageSettings;
    }): Promise<WorkflowStage> {
        const workflow = await this.workflowRepo.findOne({
            where: { id: workflowId },
            relations: ["stages"]
        });

        if (!workflow) {
            throw new ApiError("Workflow not found", 404);
        }

        // Determine order
        const maxOrder = Math.max(...workflow.stages.map(s => s.order), -1);

        const stage = this.stageRepo.create({
            name: data.name,
            order: data.order ?? maxOrder + 1,
            color: data.color || "#6b7280",
            workflowId,
            settings: data.settings,
            isActive: true
        });

        return this.stageRepo.save(stage);
    }

    /**
     * Update stage
     */
    async updateStage(stageId: string, data: Partial<{
        name: string;
        order: number;
        color: string;
        settings: StageSettings;
        isDefault: boolean;
        isFinal: boolean;
    }>): Promise<WorkflowStage> {
        const stage = await this.stageRepo.findOne({ where: { id: stageId } });

        if (!stage) {
            throw new ApiError("Stage not found", 404);
        }

        Object.assign(stage, data);
        return this.stageRepo.save(stage);
    }

    /**
     * Delete stage
     */
    async deleteStage(stageId: string): Promise<void> {
        const stage = await this.stageRepo.findOne({
            where: { id: stageId },
            relations: ["tasks", "workflow"]
        });

        if (!stage) {
            throw new ApiError("Stage not found", 404);
        }

        // Check if tasks exist in this stage
        if (stage.tasks?.length > 0) {
            throw new ApiError("Cannot delete stage with tasks. Move tasks first.", 400);
        }

        // Check if it's the only stage
        const stageCount = await this.stageRepo.count({
            where: { workflowId: stage.workflowId, isActive: true }
        });

        if (stageCount <= 1) {
            throw new ApiError("Cannot delete the last stage", 400);
        }

        stage.isActive = false;
        await this.stageRepo.save(stage);
    }

    /**
     * Reorder stages
     */
    async reorderStages(workflowId: string, stageOrders: Array<{ id: string; order: number }>): Promise<WorkflowStage[]> {
        const stages = await this.stageRepo.find({ where: { workflowId } });

        const orderMap = new Map(stageOrders.map(s => [s.id, s.order]));

        for (const stage of stages) {
            if (orderMap.has(stage.id)) {
                stage.order = orderMap.get(stage.id)!;
            }
        }

        return this.stageRepo.save(stages);
    }

    /**
     * Transition task to a new stage
     */
    async transitionTask(
        taskId: string,
        toStageId: string,
        userId: string,
        m: EntityManager,
        version: number,
        projectId: string
    ): Promise<StageTransitionResult> {
        const task = await m.getRepository(Task).findOne({
            where: { id: taskId },
            relations: ["stage", "workflow", "workflow.stages"]
        });

        if (!task) {
            throw new ApiError("Task not found", 404);
        }

        const toStage = await m.getRepository(WorkflowStage).findOne({ where: { id: toStageId } });

        if (!toStage || !toStage.isActive || toStage.workflowId !== task.workflowId) {
            throw new ApiError("Target stage not found", 404);
        }

        // Validate transition
        const fromStage = task.stage!;
        const isValidTransition = await this.validateTransition(task.workflow!, fromStage, toStage);

        if (!isValidTransition) {
            throw new ApiError(`Cannot transition from "${fromStage.name}" to "${toStage.name}"`, 400);
        }

        await checkDependencies(m,projectId,toStage);
        if(fromStage.settings?.requireApproval && !(await m.query("SELECT 1 FROM project_phase_approvals WHERE stage_id=$1",[fromStage.id])).length)
            throw new ApiError("Phase approval required before moving this task",409);
        if(toStage.settings?.maxWipLimit && await m.countBy(Task,{stageId:toStage.id,isArchived:false})>=toStage.settings.maxWipLimit)
            throw new ApiError("Stage work-in-progress limit reached",409);
        const last=await m.findOne(TaskActivity,{where:{taskId,type:TaskActivityType.STAGE_CHANGED},order:{createdAt:"DESC"}});
        const now=new Date();
        // Execute onExit hook for current stage
        await this.executeOnExit(task, fromStage);

        // Update task
        const oldStageId = task.stageId;
        task.stageId = toStageId;
        task.stage = toStage;

        // Update status based on stage
        if (!task.workflow?.settings?.explicitTransitions) {
            if (toStage.isFinal) {
                task.status = TaskStatus.DONE;
                task.completedAt = new Date();
                task.completionPercentage = 100;
            } else if (toStage.isDefault) {
                task.status = TaskStatus.TODO;
                task.completedAt = null;
                task.completionPercentage = 0;
            } else {
                task.status = TaskStatus.IN_PROGRESS;
                task.completedAt = null;
                task.completionPercentage = 0;
            }
        }

        const savedTask = await m.getRepository(Task).save(task);

        // Execute onEnter hook for new stage
        await this.executeOnEnter(savedTask, toStage,m);

        // Auto-generate worklog when task reaches final stage
        if (toStage.isFinal && savedTask.status===TaskStatus.DONE) {
            await worklogService.createFromTaskCompletion(savedTask, userId,m);
        }

        // Log activity
        const activity = m.getRepository(TaskActivity).create({
            taskId,
            userId,
            type: TaskActivityType.STAGE_CHANGED,
            description: `Moved from "${fromStage.name}" to "${toStage.name}"`,
            details: {
                workflowVersion:version, elapsedSeconds:Math.max(0,(now.getTime()-(last?.createdAt || task.createdAt).getTime())/1000),
                rework:fromStage.isFinal || toStage.order<fromStage.order,
                fromStageId: oldStageId,
                toStageId,
                fromStageName: fromStage.name,
                toStageName: toStage.name
            }
        });

        const savedActivity = await m.getRepository(TaskActivity).save(activity);

        if(savedTask.assigneeId && savedTask.assigneeId!==userId) await notifyStageMember(m,savedTask.assigneeId,task.workflow!.organizationId,projectId,toStage.id,"Task moved",toStage.name);
        return {
            success: true,
            task: savedTask,
            fromStage,
            toStage,
            activity: savedActivity
        };
    }

    /**
     * Validate if transition is allowed
     */
    private async validateTransition(
        workflow: Workflow,
        fromStage: WorkflowStage,
        toStage: WorkflowStage
    ): Promise<boolean> {
        // If no transitions defined, allow all
        if (!workflow.transitions?.length && !workflow.settings?.explicitTransitions) {
            // By default, allow forward and backward if configured
            const allowBackward = workflow.settings?.allowBackwardTransition ?? true;

            if (!allowBackward && toStage.order < fromStage.order) {
                return false;
            }

            return true;
        }

        // Check defined transitions
        return (workflow.transitions || []).some(
            t => t.fromStageId === fromStage.id && t.toStageId === toStage.id
        );
    }

    /**
     * Execute onExit hook
     */
    private async executeOnExit(task: Task, stage: WorkflowStage): Promise<void> {
        // Placeholder for stage exit logic
        // Can be extended for notifications, validations, etc.
        if (stage.settings?.notifyOnExit) {
            // Emit notification event
            console.log(`Task ${task.id} exiting stage ${stage.name}`);
        }
    }

    /**
     * Execute onEnter hook
     */
    private async executeOnEnter(task: Task, stage: WorkflowStage, m:EntityManager): Promise<void> {
        // Placeholder for stage enter logic
        if (stage.settings?.notifyOnEntry) {
            console.log(`Task ${task.id} entering stage ${stage.name}`);
        }

        // Auto-assign if configured
        if (stage.settings?.autoAssignTo && !task.assigneeId) {
            task.assigneeId = stage.settings.autoAssignTo;
            await m.save(task);
        }
    }

    /**
     * Generate default linear transitions
     */
    private generateDefaultTransitions(stages: WorkflowStage[]): WorkflowTransition[] {
        const transitions: WorkflowTransition[] = [];
        const sortedStages = [...stages].sort((a, b) => a.order - b.order);

        for (let i = 0; i < sortedStages.length - 1; i++) {
            // Forward transition
            transitions.push({
                fromStageId: sortedStages[i].id,
                toStageId: sortedStages[i + 1].id
            });

            // Backward transition
            transitions.push({
                fromStageId: sortedStages[i + 1].id,
                toStageId: sortedStages[i].id
            });
        }

        return transitions;
    }

    /**
     * Get stage statistics for a workflow
     */
    async getWorkflowStats(workflowId: string): Promise<{
        stageId: string;
        stageName: string;
        taskCount: number;
        completedCount: number;
        avgTimeInStage?: number;
    }[]> {
        const workflow = await this.getWorkflowById(workflowId);

        if (!workflow) {
            throw new ApiError("Workflow not found", 404);
        }

        const stats = await Promise.all(
            workflow.stages.map(async (stage) => {
                const [taskCount, completedCount] = await Promise.all([
                    this.taskRepo.count({ where: { stageId: stage.id } }),
                    this.taskRepo.count({ where: { stageId: stage.id, status: TaskStatus.DONE } })
                ]);

                return {
                    stageId: stage.id,
                    stageName: stage.name,
                    taskCount,
                    completedCount
                };
            })
        );

        return stats;
    }

    // ─────────────────────────────────────────────────
    // STAGE VISIBILITY & MEMBER MANAGEMENT
    // ─────────────────────────────────────────────────

    /**
     * Update stage visibility (TEAM_ONLY | PROJECT_WIDE)
     */
    async updateStageVisibility(
        stageId: string,
        visibility: StageVisibility
    ): Promise<WorkflowStage> {
        const stage = await this.stageRepo.findOne({ where: { id: stageId } });
        if (!stage) throw new ApiError("Stage not found", 404);

        stage.visibility = visibility;
        return this.stageRepo.save(stage);
    }

    /**
     * Add member(s) to a stage (for TEAM_ONLY visibility)
     */
    async addStageMembers(stageId: string, userIds: string[]): Promise<WorkflowStageMember[]> {
        const stage = await this.stageRepo.findOne({ where: { id: stageId } });
        if (!stage) throw new ApiError("Stage not found", 404);

        const existing = await this.stageMemberRepo.find({ where: { stageId } });
        const existingSet = new Set(existing.map((m) => m.userId));

        const newMembers = userIds
            .filter((id) => !existingSet.has(id))
            .map((userId) => this.stageMemberRepo.create({ stageId, userId }));

        if (newMembers.length === 0) return existing;
        const saved = await this.stageMemberRepo.save(newMembers);
        return [...existing, ...saved];
    }

    /**
     * Remove a member from a stage
     */
    async removeStageMember(stageId: string, userId: string): Promise<void> {
        const member = await this.stageMemberRepo.findOne({
            where: { stageId, userId },
        });
        if (!member) throw new ApiError("Stage member not found", 404);
        await this.stageMemberRepo.remove(member);
    }

    /**
     * List members of a stage
     */
    async getStageMembers(stageId: string): Promise<WorkflowStageMember[]> {
        return this.stageMemberRepo.find({
            where: { stageId },
            relations: ["user"],
        });
    }

    /**
     * Check if a user can view a stage based on visibility rules.
     * canViewStageForUser(userId, stage) =
     *   user.roleLevel IN (TEAM_LEAD, PROJECT_MANAGER, ORG_CREATOR)
     *   OR stage.visibility == PROJECT_WIDE
     *   OR user.id IN stage.members
     */
    async canUserViewStage(userId: string, stageId: string, isElevatedRole: boolean): Promise<boolean> {
        if (isElevatedRole) return true;

        const stage = await this.stageRepo.findOne({ where: { id: stageId } });
        if (!stage) return false;

        if (stage.visibility === StageVisibility.PROJECT_WIDE) return true;

        // TEAM_ONLY — check membership
        const member = await this.stageMemberRepo.findOne({
            where: { stageId, userId },
        });
        return !!member;
    }

    /**
     * Filter stages of a workflow based on user visibility.
     * Returns only visually accessible stages for the user.
     */
    async getVisibleStagesForUser(
        workflowId: string,
        userId: string,
        isElevatedRole: boolean
    ): Promise<WorkflowStage[]> {
        const workflow = await this.workflowRepo.findOne({
            where: { id: workflowId },
            relations: ["stages", "stages.stageMembers"],
            order: { stages: { order: "ASC" } },
        });
        if (!workflow) throw new ApiError("Workflow not found", 404);

        if (isElevatedRole) return workflow.stages;

        return workflow.stages.filter((stage) => {
            if (stage.visibility === StageVisibility.PROJECT_WIDE) return true;
            // TEAM_ONLY — check if user is in stage members
            return stage.stageMembers?.some((m) => m.userId === userId);
        });
    }
}

// Export singleton instance
export const workflowEngine = new WorkflowEngine();
