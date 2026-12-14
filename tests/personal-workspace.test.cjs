// Supply a disposable PostgreSQL database through PGHOST/PGPORT/PGDATABASE.
// The fixture lives in a unique schema and is rolled back after each run.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { randomUUID } = require('crypto');
const { AppDataSource } = require('../dist/config/data-source');
const { PersonalWorkspace1796700000000 } = require('../dist/migrations/1796700000000-PersonalWorkspace');
const router = require('../dist/routes/personal.routes').default;

test('personal projects and tasks are accessible only to their owner', async () => {
  const client = new Client();
  await client.connect();
  const original = AppDataSource.query;
  try {
    await client.query('BEGIN');
    const schema = 'personal_test_' + randomUUID().replaceAll('-', '');
    await client.query('CREATE SCHEMA ' + schema);
    await client.query('SET LOCAL search_path TO ' + schema + ', public');
    await client.query('CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE SQL AS $$ SELECT gen_random_uuid() $$');
    await client.query('CREATE TABLE users(id uuid PRIMARY KEY)');
    await new PersonalWorkspace1796700000000().up(client);
    const { PersonalSubtasks1796800000000 } = require("../dist/migrations/1796800000000-PersonalSubtasks");
    await new PersonalSubtasks1796800000000().up(client);
    AppDataSource.query = async (sql, params) => {
      const result = await client.query(sql, params);
      return result.command === 'UPDATE' ? [result.rows, result.rowCount] : result.rows;
    };
    async function request(method, path, user, body = {}, id) {
      const layer = router.stack.find(l => l.route?.path === path && l.route.methods[method]);
      const res = { statusCode: 200, status(n) { this.statusCode=n; return this; }, json(data) { this.data=data; } };
      await layer.route.stack[0].handle({user:{id:user},body,params:{id}},res);
      return res;
    }
    const owner = randomUUID(), other = randomUUID();
    await client.query('INSERT INTO users VALUES ($1),($2)', [owner,other]);
    const project = (await request('post','/projects',owner,{name:'Private project'})).data;
    const task = (await request('post','/projects/:id/tasks',owner,{name:'Private task'},project.id)).data;
    assert.deepEqual((await request('get','/projects',other)).data, []);
    assert.equal((await request('post','/projects/:id/tasks',other,{name:'Foreign'},project.id)).statusCode,404);
    assert.equal((await request('patch','/tasks/:id',other,{status:'Done'},task.id)).statusCode,404);
    assert.equal((await request('get','/projects',owner)).data[0].tasks[0].status,'Todo');
    assert.equal((await request('patch','/tasks/:id',owner,{status:'Done'},task.id)).data.status,'Done');
    const subtask = (await request('post','/tasks/:id/subtasks',owner,{name:'Check'},task.id)).data;
    assert.equal((await request('post','/tasks/:id/subtasks',other,{name:'Foreign'},task.id)).statusCode,404);
    assert.equal((await request('patch','/subtasks/:id',other,{done:true},subtask.id)).statusCode,404);
    assert.equal((await request('patch','/subtasks/:id',owner,{done:true},subtask.id)).data.done,true);
    assert.equal((await request('get','/projects',owner)).data[0].tasks[0].subtasks[0].done,true);
  } finally {
    AppDataSource.query = original;
    await client.query('ROLLBACK');
    await client.end();
  }
});
