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
  await t.test(
    'leasing, occupancy, repairs and monthly payment accounting',
    async () => {
      const changed = await request(
        path,
        { name: 'Renamed property', address: 'Updated street' },
        cookie,
      );
      assert.equal(changed.status, 200);
      const input = {
        label: '9B',
        floor: 9,
        tenant: 'Morgan',
        rent: 290000,
        effectiveDate: '2024-02-01',
      };
      const added = await request(path + '/units', input, cookie);
      assert.equal(added.status, 201);
      const id = (await added.json()).id,
        edit = path + '/units/' + id;
      assert.equal((await request(edit, input, otherCookie)).status, 404);
      assert.equal(
        (
          await request(
            edit,
            { ...input, rent: 580000, effectiveDate: '2024-02-08' },
            cookie,
          )
        ).status,
        200,
      );
      assert.equal(
        (
          await request(
            edit,
            { ...input, tenant: '', effectiveDate: '2024-02-15' },
            cookie,
          )
        ).status,
        200,
      );
      // The unit edit and lease events must roll back together on validation failure.
      assert.equal(
        (
          await request(
            edit,
            { ...input, tenant: 'Early', effectiveDate: '2024-02-12' },
            cookie,
          )
        ).status,
        409,
      );
      let detail = await (await request(path, undefined, cookie)).json();
      assert.equal(detail.units.find((u) => u.id === id).tenant, '');
      assert.equal(
        detail.leases.find((l) => l.unit_id === id).end,
        '2024-02-15',
      );
      assert.equal(
        (
          await request(
            edit,
            { ...input, tenant: 'Taylor', effectiveDate: '2024-02-17' },
            cookie,
          )
        ).status,
        200,
      );
      const repairPath = '/units/' + id + '/repairs',
        repair = { title: 'Broken latch', assignee: 'Jo', key: 'create-once' };
      assert.equal(
        (await request(repairPath, repair, otherCookie)).status,
        404,
      );
      for (let attempt = 0; attempt < 2; attempt++)
        assert.equal((await request(repairPath, repair, cookie)).status, 204);
      detail = await (await request(path, undefined, cookie)).json();
      assert.equal(detail.repairs.length, 1);
      const workflow = repairPath + '/' + detail.repairs[0].id;
      assert.equal(
        (
          await request(
            workflow,
            { previous: 'Reported', status: 'Resolved', assignee: 'Jo' },
            cookie,
          )
        ).status,
        400,
      );
      for (const [previous, status] of [
        ['Reported', 'Scheduled'],
        ['Scheduled', 'In progress'],
        ['In progress', 'Resolved'],
      ]) {
        assert.equal(
          (
            await request(
              workflow,
              { previous, status, assignee: 'Jo' },
              cookie,
            )
          ).status,
          204,
        );
      }
      const ledgerPath = '/ledger?month=2024-02';
      const rows = await (await request(ledgerPath, undefined, cookie)).json();
      const morgan = rows.find((r) => r.tenant === 'Morgan'),
        taylor = rows.find((r) => r.tenant === 'Taylor');
      assert.equal(morgan.due, 210000);
      assert.equal(taylor.due, 130000);
      assert.equal(morgan.overdue, true);
      const payPath = '/ledger/' + morgan.leaseId + '/payments';
      const partial = {
        month: '2024-02',
        amount: 65000,
        received: '2024-02-20',
        key: 'receipt-one',
      };
      assert.equal((await request(payPath, partial, otherCookie)).status, 404);
      for (let attempt = 0; attempt < 2; attempt++)
        assert.equal((await request(payPath, partial, cookie)).status, 200);
      assert.equal(
        (
          await request(
            payPath,
            { ...partial, amount: 200000, key: 'overpayment' },
            cookie,
          )
        ).status,
        409,
      );
      const updated = (
        await (await request(ledgerPath, undefined, cookie)).json()
      ).find((r) => r.leaseId === morgan.leaseId);
      assert.equal(updated.payments.length, 1);
      assert.equal(updated.paid, 65000);
      assert.equal(updated.outstanding, 145000);
      assert.equal(
        (
          await request(
            payPath,
            { ...partial, amount: 145000, key: 'final' },
            cookie,
          )
        ).status,
        200,
      );
      assert.equal(
        (await (await request(ledgerPath, undefined, cookie)).json()).find(
          (r) => r.leaseId === morgan.leaseId,
        ).overdue,
        false,
      );
      assert.deepEqual(
        await (await request(ledgerPath, undefined, otherCookie)).json(),
        [],
      );
    },
  );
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
