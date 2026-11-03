const test = require('node:test');
const assert = require('node:assert/strict');
process.env.RENTORA_DB = ':memory:';
const { app } = require('../dist/app');
const { db } = require('../dist/config/db');

test('public examples, private units, recovery and session revocation', async (t) => {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const request = (path, data, cookie = '') =>
    fetch(base + path, {
      method: data ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', cookie },
      body: data && JSON.stringify(data),
    });
  const password = 'sample password 123',
    email = 'manager@example.test';
  const demo = await (await request('/properties')).json();
  assert.ok(demo.length && demo[0].units > 0);
  assert.equal(
    (await request('/properties', { name: 'A', address: 'B' })).status,
    401,
  );
  const signup = await request('/register', { email, password });
  assert.equal(signup.status, 201);
  const cookie = signup.headers.get('set-cookie').split(';')[0];
  const { recovery } = await signup.json();
  assert.deepEqual(
    await (await request('/properties', undefined, cookie)).json(),
    [],
  );
  const created = await request(
    '/properties',
    { name: 'Lime House', address: '12 Lime St' },
    cookie,
  );
  assert.equal(created.status, 201);
  const path = '/properties/' + (await created.json()).id;
  const unit = { label: '2A', floor: 2, tenant: 'Robin', rent: 125050 };
  assert.equal((await request(path + '/units', unit, cookie)).status, 201);
  assert.equal((await request(path + '/units', unit, cookie)).status, 409);
  assert.equal(
    (await (await request(path, undefined, cookie)).json()).units[0].rent,
    125050,
  );
  assert.equal((await request(path)).status, 404);
  const other = await request('/register', {
    email: 'another@example.test',
    password,
  });
  const otherCookie = other.headers.get('set-cookie').split(';')[0];
  assert.equal((await request(path, undefined, otherCookie)).status, 404);
  assert.equal((await request(path + '/units', unit, otherCookie)).status, 404);
  const reset = { email, recovery, password: 'a different password 123' };
  assert.equal((await request('/reset-password', reset)).status, 200);
  assert.equal((await request('/reset-password', reset)).status, 400);
  assert.equal(
    await (await request('/session', undefined, cookie)).json(),
    null,
  );
  assert.equal((await request('/login', { email, password })).status, 401);
  const login = await request('/login', { email, password: reset.password });
  assert.equal(login.status, 200);
  const replacement = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await request(path, undefined, replacement)).status, 200);
  assert.equal((await request('/logout', {}, replacement)).status, 204);
  assert.equal(
    await (await request('/session', undefined, replacement)).json(),
    null,
  );
});
