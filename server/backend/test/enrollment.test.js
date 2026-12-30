import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';

process.env.DB_PATH = ':memory:';
const { default: db } = await import('../src/db.js');
const { memberSession, revoke } = await import('../src/middleware/auth.js');
const { default: routes } = await import('../src/routes/stats.js');
const { default: deviceRoutes } = await import('../src/routes/access-events.js');
process.env.EDGE_DEVICE_KEY = 'test-device';
const { getFaceDataSnapshot } = await import('../src/face-data.js');
const pipeline = { embedding_dimension: 512, recognizer_sha256: 'test', preprocessing: 'test' };
const sample = i => ({ is_valid: true, pipeline, sharpness_score: 200,
  embedding: Array.from({length:512}, (_,n) => Number(n===i)) });
let result = () => sample(0);
const app = express().use('/api',routes).use('/api',deviceRoutes);
app.post('/ai/face/validate', (req,res) => res.json(result()));
const server = app.listen(0,'127.0.0.1');
await once(server,'listening');
process.env.AI_SERVICE_URL = 'http://127.0.0.1:' + server.address().port;
after(() => { server.close(); db.close(); });

function create(name) {
  const email = name + '@example.org';
  db.prepare("INSERT INTO viewer_accounts(email, full_name, password_hash, must_change) VALUES (?,?,'test',0)").run(email,name);
  return memberSession(email);
}

async function send(token, status, extra = false, method = 'POST') {
  const body = new FormData();
  body.append('face_image', new Blob(['test'], {type:'image/jpeg'}),'face.jpg');
  if (extra) body.append('user_id','1');
  const response = await fetch(process.env.AI_SERVICE_URL+'/api/me/face',{
    method,headers:{ Authorization:'Bearer '+token },body
  });
  assert.equal(response.status,status,await response.text());
}

test('first enrollment, duplicate rejection, linked account and device data', async () => {
  const a = create('a');
  const before = getFaceDataSnapshot();
  await send(memberSession('a@example.org',true),403);
  await send(a,400,true);
  result = () => ({is_valid:false});
  await send(a,400);
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,0);
  result = () => sample(0);
  await send(a,201);
  const snapshot = getFaceDataSnapshot();
  assert.notEqual(snapshot.version,before.version);
  assert.equal(snapshot.data[0].full_name,'a');
  await send(a,409);
  const b = create('b');
  await send(b,409);
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,1);
  db.exec("INSERT INTO users(user_code,full_name) VALUES ('B','B'); UPDATE viewer_accounts SET user_id=2,auto_link=0 WHERE full_name='b'");
  result = () => sample(1);
  await send(b,201);
  assert.equal(getFaceDataSnapshot().data.length,2);
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,2);
});

test('no stale sessions, incompatible pipelines or locked profiles', async () => {
  const c = create('c');
  result = () => ({...sample(2),pipeline:{...pipeline, preprocessing:'changed'}});
  await send(c,409);
  result = () => { revoke('c@example.org'); return sample(2); };
  await send(c,401);
  const d = create('d');
  db.exec("UPDATE viewer_accounts SET auto_link=0 WHERE full_name='d'");
  await send(d,409);
  assert.equal(getFaceDataSnapshot().data.length,2);
});

test('member update verifies the previous face and refreshes the device snapshot', async () => {
  const token = memberSession('a@example.org');
  const before = getFaceDataSnapshot();
  const update = (status, extra = false) => send(token, status, extra, 'PUT');
  await update(400, true);
  await send(memberSession('a@example.org', true), 403, false, 'PUT');
  await send(create('unregistered'), 409, false, 'PUT');
  result = () => sample(2);
  await update(409);
  const replacement = sample(0);
  replacement.embedding[0] = 0.8;
  replacement.embedding[1] = 0.6;
  result = () => replacement;
  await update(409);
  assert.deepEqual(getFaceDataSnapshot(), before);

  replacement.embedding[1] = 0;
  replacement.embedding[2] = 0.6;
  await update(200);
  const response = await fetch(process.env.AI_SERVICE_URL + '/api/face-data', {
    headers: { 'X-Device-Key': 'test-device', 'If-None-Match': '"' + before.version + '"' },
  });
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.notEqual(snapshot.version, before.version);
  assert.deepEqual(snapshot.data, before.data.map(row =>
    row.full_name === 'a' ? { ...row, embedding: replacement.embedding } : row));
  await send(token, 409);
});

test('update cannot overwrite a concurrent admin change or a locked profile', async () => {
  const token = memberSession('b@example.org');
  result = () => {
    db.prepare('UPDATE face_profiles SET embedding=? WHERE user_id=2').run(JSON.stringify(sample(3).embedding));
    return sample(3);
  };
  await send(token, 409, false, 'PUT');
  db.exec("UPDATE users SET status='inactive' WHERE user_id=2");
  await send(token, 409, false, 'PUT');
});
