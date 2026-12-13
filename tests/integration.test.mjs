// Local pre-check for the current Pharmacy Stock app.
//
// Runs the real Express app against a PostgreSQL engine (PGlite, the WASM
// build of PostgreSQL) over the PostgreSQL wire protocol. This proves the
// routes, SQL, dataset import and validation agree before the team-machine
// deployment runs. It is NOT Stage 1-4 deployment evidence.
//
// Run:
//   cd app && npm ci --omit=dev
//   cd ../tests && npm install && npm test

import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { spawn } from 'node:child_process';
import assert from 'node:assert';

const DB_PORT = 55434;
const APP_PORT = 18080;
const db = await PGlite.create();
const pgServer = new PGLiteSocketServer({ db, port: DB_PORT, host: '127.0.0.1' });
await pgServer.start();

const child = spawn('node', ['server.js'], {
  cwd: new URL('../app/', import.meta.url),
  env: {
    ...process.env,
    PORT: String(APP_PORT),
    DB_HOST: '127.0.0.1',
    DB_PORT: String(DB_PORT),
    DB_NAME: 'pharmacy',
    DB_USER: 'pharmacy',
    DB_PASSWORD: 'test-only',
    // PGlite's socket harness is happiest with one pooled connection; the
    // deployed app keeps the normal pool size.
    DB_POOL_MAX: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let logs = '';
child.stdout.on('data', (d) => { logs += d; });
child.stderr.on('data', (d) => { logs += d; });
const base = `http://127.0.0.1:${APP_PORT}`;

async function waitReady() {
  for (let i = 0; i < 240; i += 1) {
    if (logs.includes('database ready')) {
      const r = await fetch(`${base}/health`);
      if (r.ok) return r.json();
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`app did not become ready\n${logs}`);
}

async function json(path, options = {}) {
  const r = await fetch(base + path, options);
  const body = await r.json().catch(() => ({}));
  return { status: r.status, body };
}

try {
  const health = await waitReady();
  assert.equal(health.db, 'ok');
  console.log('PASS health after dataset import');

  const info = await json('/api/info');
  assert.match(info.body.dataset, /4929 products/);
  console.log('PASS dataset info');

  const list = await json('/api/medicines?page=1&pageSize=5');
  assert.equal(list.body.total, 4929);
  assert.equal(list.body.items.length, 5);
  console.log('PASS paged medicine list');

  const low = await json('/api/medicines?status=low&pageSize=1');
  assert.equal(low.body.total, 108);
  const out = await json('/api/medicines?status=out&pageSize=1');
  assert.equal(out.body.total, 5);
  console.log('PASS low/out filters');

  const search = await json('/api/medicines?search=Panadol&pageSize=5');
  assert.ok(search.body.total > 0);
  console.log('PASS search');

  const created = await json('/api/medicines', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Checkpoint Test',
      category: 'General medicines',
      quantity: 3,
      min_level: 5,
      price: 10,
    }),
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.low, true);
  const id = created.body.id;
  console.log('PASS add medicine (T3) with low-stock flag (T4)');

  const add = await json(`/api/medicines/${id}/adjust`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ change: 10 }),
  });
  assert.equal(add.body.quantity, 13);
  console.log('PASS receive stock (T1)');

  const dispense = await json(`/api/medicines/${id}/adjust`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ change: -1 }),
  });
  assert.equal(dispense.body.quantity, 12);
  console.log('PASS dispense one unit (T2)');

  const tooMuch = await json(`/api/medicines/${id}/adjust`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ change: -999 }),
  });
  assert.equal(tooMuch.status, 409);
  const after = await json('/api/medicines?search=Checkpoint%20Test');
  assert.equal(after.body.items[0].quantity, 12);
  console.log('PASS stock never goes below zero');

  const edit = await json(`/api/medicines/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ price: 12.5, min_level: 15 }),
  });
  assert.equal(edit.body.price, 12.5);
  assert.equal(edit.body.low, true);
  console.log('PASS edit medicine');

  const summary = await json('/api/summary');
  assert.equal(summary.body.medicines, 4930);
  console.log('PASS summary');

  const months = await json('/api/report/months');
  assert.ok(months.body.length >= 3);
  const report = await json(`/api/report?month=${months.body[0]}`);
  assert.ok(report.body.daily.length >= 28);
  console.log('PASS monthly report');

  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Pharmacy Stock/);
  console.log('PASS dashboard page');

  console.log('\nALL INTEGRATION CHECKS PASSED');
} finally {
  child.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 300));
  await pgServer.stop();
  await db.close();
  console.log(`\nAPP LOGS:\n${logs.trim()}`);
}
