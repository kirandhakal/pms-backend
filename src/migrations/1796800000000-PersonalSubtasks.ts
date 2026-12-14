import { MigrationInterface, QueryRunner } from "typeorm";

export class PersonalSubtasks1796800000000 implements MigrationInterface {
    async up(db: QueryRunner) {
        await db.query(`CREATE TABLE personal_subtasks (
            id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
            task_id uuid NOT NULL REFERENCES personal_tasks(id) ON DELETE CASCADE,
            name varchar(200) NOT NULL,
            done boolean NOT NULL DEFAULT false,
            created_at timestamptz NOT NULL DEFAULT now()
        )`);
        await db.query("CREATE INDEX personal_subtask_task ON personal_subtasks(task_id)");
    }

    async down(db: QueryRunner) {
        await db.query("DROP TABLE personal_subtasks");
    }
}
