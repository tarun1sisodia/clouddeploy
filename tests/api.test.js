const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongo;
let server;
let base;

before(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongo.getUri('clouddeploy');
  const { connectDb } = require('../src/db');
  await connectDb(process.env.MONGO_URI);
  const app = require('../src/app');
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  const { disconnectDb } = require('../src/db');
  await disconnectDb();
  await mongo.stop();
});

test('health returns ok when db connected', async () => {
  const res = await fetch(`${base}/health`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.db, 'connected');
});

test('full CRUD flow', async () => {
  const create = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Deploy CloudDeploy', description: 'Docker + CI', status: 'todo', admin: true })
  });
  assert.equal(create.status, 201);
  const task = await create.json();
  assert.equal(task.title, 'Deploy CloudDeploy');
  assert.equal(task.admin, undefined);

  const list = await (await fetch(`${base}/api/tasks`)).json();
  assert.equal(list.count, 1);

  const update = await fetch(`${base}/api/tasks/${task._id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'done' })
  });
  assert.equal((await update.json()).status, 'done');

  const del = await fetch(`${base}/api/tasks/${task._id}`, { method: 'DELETE' });
  assert.equal(del.status, 200);

  const missing = await fetch(`${base}/api/tasks/${task._id}`);
  assert.equal(missing.status, 404);
});

test('validation rejects missing title and bad status', async () => {
  const noTitle = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description: 'no title' })
  });
  assert.equal(noTitle.status, 400);

  const badStatus = await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'x', status: 'wrong' })
  });
  assert.equal(badStatus.status, 400);
});

test('unknown route and invalid id', async () => {
  assert.equal((await fetch(`${base}/nope`)).status, 404);
  assert.equal((await fetch(`${base}/api/tasks/not-an-id`)).status, 400);
});

test('status query ignores non-string operator injection', async () => {
  await fetch(`${base}/api/tasks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Query safety test', status: 'todo' })
  });
  const res = await fetch(`${base}/api/tasks?status[$ne]=done`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.count, 1);
  // Clean up created task
  await fetch(`${base}/api/tasks/${body.tasks[0]._id}`, { method: 'DELETE' });
});
