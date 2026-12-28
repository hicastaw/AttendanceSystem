import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import express from 'express';

process.env.DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = randomUUID();
process.env.EDGE_DEVICE_KEY = randomUUID();
const { default: db } = await import('../src/db.js');
const { todayKey } = await import('../src/sessions.js');
const { hashPassword } = await import('../src/password.js');
const app = express().use(express.json());
for (const name of ['auth', 'users', 'devices', 'stats', 'access-events']) {
  app.use(['stats','access-events'].includes(name) ? '/' : '/' + name, (await import('../src/routes/' + name + '.js')).default);
}
const server = app.listen(0, '127.0.0.1');
await once(server, 'listening');
after(() => { server.close(); db.close(); });

async function request(path, token, body, method = body ? 'POST' : 'GET', status = 200) {
  const res = await fetch('http://127.0.0.1:' + server.address().port + path, {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(res.status, status, method + ' ' + path);
  return res.status === 204 ? null : await res.json();
}

const admin = (await request('/auth/login', '', { password: process.env.ADMIN_PASSWORD })).data.token;
const path = '/auth/accounts';
const account = { email: 'demo@example.org', password: randomUUID(), full_name: 'Member' };
db.prepare('INSERT INTO users(user_code,full_name,email) VALUES (?,?,?)').run('A','Member','private@example.org');
const add = (rows, status) => request(path, admin, { rows }, 'POST', status);
const signIn = async () => (await request('/auth/member', '', account)).data.token;

test('import is atomic, case insensitive and cannot assign roles', async () => {
  await add([account, { ...account, email: account.email.toUpperCase() }], 409);
  await add([{ ...account, role: 'admin' }], 400);
  await add([account, { email: 'bad' }], 400);
  assert.equal((await request(path, admin)).data.length, 0);
  await add([account], 201);
  await add([account], 409);
  const hash = db.prepare('SELECT password_hash FROM viewer_accounts').get().password_hash;
  assert.ok(!hash.includes(account.password));
  const listed = (await request(path, admin)).data;
  assert.deepEqual(Object.keys(listed[0]).sort(), ['email','enabled','full_name']);
  assert.equal(db.prepare('SELECT count(*) AS n FROM users').get().n, 1);
});

test('member cannot use admin password route or read private data or write', async () => {
  await request('/auth/login', '', account, 'POST', 401);
  await request('/auth/member', '', { ...account, password: process.env.ADMIN_PASSWORD }, 'POST', 401);
  const member = await signIn();
  assert.equal((await request('/auth/session', member)).data.role, 'member');
  for (const p of [path,'/users/A','/access-events','/devices','/sessions','/activity/A','/stats?user_code=A','/leaderboard']) {
    await request(p, member, undefined, 'GET', 403);
  }
  for (const [p, method] of [[path,'POST'],[path,'PATCH'],['/users','POST'],['/users/A','PATCH'],['/users/A','DELETE'],['/users/A/face','POST']])
    await request(p, member, {}, method, 403);
  await request('/face-data', member, undefined, 'GET', 401);
  assert.deepEqual((await request('/users', member)).data, [{ user_code:'A', full_name:'Member' }]);
  assert.equal((await request('/users', admin)).data[0].email, 'private@example.org');
  assert.equal((await request('/stats', member)).data.members, undefined);
  assert.equal((await request('/presence', member)).data.present, undefined);
  const week = await request('/leaderboard?preset=week', member);
  assert.equal(week.data.to, todayKey());
  await request('/leaderboard?preset=week&from=2000-01-01', member, undefined, 'GET', 403);
  const day = todayKey();
  const result = await request('/leaderboard?preset=month&from=' + day.slice(0, 8) + '01&to=' + day, member);
  assert.deepEqual(Object.keys(result.data.members[0]).sort(),
    ['average','days','delta','full_name','previous_rank','rank','seconds','user_code']);
});

test('lock, reset and logout revoke sessions', async () => {
  const email = account.email;
  const change = fields => request(path, admin, { email, ...fields }, 'PATCH', 204);
  const invalid = token => request('/auth/session', token, undefined, 'GET', 401);
  const before = await signIn();
  await change({ enabled:false });
  await invalid(before);
  await request('/auth/member','',account,'POST',401);
  await change({ enabled:true });
  const next = await signIn();
  await change({ password:randomUUID() });
  await invalid(next);
  await request('/auth/member','',account,'POST',401);
  await request('/auth/logout', admin, {}, 'POST', 204);
  await invalid(admin);
});

test('prehashed import works with an independent admin login', async () => {
  const token = (await request('/auth/login','',{ password:process.env.ADMIN_PASSWORD })).data.token;
  const email = 'viewer@example.org';
  const password = randomUUID();
  const rows = [{ email, full_name:'Viewer', password_hash:await hashPassword(password) }];
  await request(path, token, { rows }, 'POST', 201);
  const result = await request('/auth/member','',{ email:email.toUpperCase(), password });
  assert.equal(result.data.role,'member');
});
