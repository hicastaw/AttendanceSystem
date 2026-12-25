import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'lab-ranking-'));
process.env.DB_DIR = temp;
process.env.DB_PATH = ':memory:';
process.env.ADMIN_PASSWORD = randomUUID();
const { default: db } = await import('../src/db.js');
const { login } = await import('../src/middleware/auth.js');
const { default: stats } = await import('../src/routes/stats.js');
const { todayKey } = await import('../src/sessions.js');
const app = express().use('/api', stats).listen(0, '127.0.0.1');
await once(app, 'listening');
after(() => {
  app.close();
  db.close();
  rmSync(temp, { recursive: true });
});
const token = login(process.env.ADMIN_PASSWORD);
const get = (path, auth = true) =>
  fetch('http://127.0.0.1:' + app.address().port + '/api/' + path, {
    headers: auth ? { Authorization: 'Bearer ' + token } : {},
  });
for (const code of ['A', 'B', 'C', 'D']) {
  db.prepare('INSERT INTO users(user_code,full_name) VALUES (?,?)').run(code, code);
}
function visit(id, day, start, end) {
  for (const [type, hour] of [
    ['check_in', start],
    ['check_out', end],
  ]) {
    if (hour)
      db.prepare(
        "INSERT INTO access_events(event_id,user_id,device_id,event_type,event_time) VALUES (?,?,'lab',?,?)",
      ).run(randomUUID(), id, type, day + 'T' + hour + ':00+07:00');
  }
}
visit(2, '2024-02-26', '09:00', '15:00');
visit(1, '2024-02-26', '08:00', '09:00');
visit(1, '2024-02-28', '08:00', '10:00');
visit(1, '2024-02-28', '12:00', '13:00');
visit(1, '2024-02-29', '08:00', null);
visit(2, '2024-02-29', '08:00', '10:00');
visit(3, '2024-02-29', '08:00', '10:00');
visit(4, '2024-02-29', null, '10:00');
visit(4, todayKey(), '00:00', null);

test('admin only, rejects invalid dates and reversed ranges', async () => {
  assert.equal((await get('leaderboard', false)).status, 401);
  for (const query of [
    'from=2024-02-30&to=2024-03-01',
    'from=2024-03-01&to=2024-02-01',
    'from=2024-01-02&to=2024-01-04&preset=week',
  ]) {
    assert.equal((await get('leaderboard?' + query)).status, 400);
  }
});
test('closed time, distinct days, ratios, ties, previous ranks and no rank for orphan exits', async () => {
  const res = await get('leaderboard?from=2024-02-28&to=2024-02-29');
  assert.equal(res.status, 200);
  const { members, previous } = (await res.json()).data;
  assert.deepEqual(previous, { from: '2024-02-26', to: '2024-02-27' });
  assert.deepEqual(
    members.map((m) => [m.user_code, m.rank, m.delta]),
    [
      ['A', 1, 1],
      ['B', 2, -1],
      ['C', 2, null],
      ['D', null, null],
    ],
  );
  assert.deepEqual(
    [members[0].seconds, members[0].days, members[0].average, members[0].missing, members[0].completion],
    [10800, 1, 10800, 1, 67],
  );
  assert.equal(members[3].completion, null);
});
test('open visit is neither a missing checkout nor ranked time', async () => {
  const { members } = (await (await get('leaderboard?from=' + todayKey() + '&to=' + todayKey())).json()).data;
  const row = members.find((m) => m.user_code === 'D');
  assert.deepEqual([row.rank, row.seconds, row.ongoing, row.missing, row.completion], [null, 0, 1, 0, null]);
});
test('calendar compares like for like and handles February', async () => {
  for (const [from, to, preset, start, end] of [
    ['2024-03-01', '2024-03-31', 'month', '2024-02-01', '2024-02-29'],
    ['2024-03-04', '2024-03-06', 'week', '2024-02-26', '2024-02-28'],
  ]) {
    const { previous } = (
      await (await get('leaderboard?' + new URLSearchParams({ from, to, preset }))).json()
    ).data;
    assert.deepEqual(previous, { from: start, to: end });
  }
});
test('two consecutive arrivals flag the first as missing; inactive accounts stay out of ranking', async () => {
  visit(1, '2024-04-02', '07:00', null);
  visit(1, '2024-04-02', '08:00', '09:00');
  db.prepare("UPDATE users SET status='inactive' WHERE user_code='D'").run();
  const { members } = (await (await get('leaderboard?from=2024-04-02&to=2024-04-02')).json()).data;
  assert.equal(members.length, 3);
  assert.deepEqual([members[0].seconds, members[0].missing, members[0].completion], [3600, 1, 50]);
});

test('activity calendar aggregates multiple visits, excludes unclosed ones and tracks streaks', async () => {
  const offset = (n) => new Date(Date.parse(todayKey()) - n * 86400000).toISOString().slice(0, 10);
  for (const n of [4, 2, 1]) visit(3, offset(n), '08:00', '09:00');
  visit(3, offset(1), '13:00', '15:00');
  visit(3, offset(3), '14:00', null);
  const { days, current, longest } = (await (await get('activity/C')).json()).data;
  assert.equal(days.length, 365);
  assert.deepEqual(
    [days.at(-2).seconds, days.at(-2).complete, days.at(-4).missing, current, longest],
    [10800, 2, 1, 2, 2],
  );
  assert.equal((await get('activity/unknown')).status, 404);
  assert.equal((await get('activity/C', false)).status, 401);
});
