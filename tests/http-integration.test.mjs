// CET322 Pharmacy Stock Tracker — HTTP integration test against a real
// PostgreSQL engine (PGlite, the WASM build of PostgreSQL) over the
// PostgreSQL wire protocol, exercising the actual Express routes T1-T4.
//
// This is a pre-check, NOT Checkpoint 1 evidence: it proves routes + SQL +
// rendering agree before the team-machine runs. Stage 1 (VM) and Stage 2
// (containers) must still pass T1-T4 on the team machine, including the
// database-restart persistence proof (see CHECKPOINT1.md).
//
// Run it:
//   cd app && npm ci --omit=dev && cd ../tests && npm install && npm test
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert';

const require = createRequire(import.meta.url);
const DB_PORT = 55433;

const db = await PGlite.create();
await db.exec(readFileSync(new URL('../db/init.sql', import.meta.url), 'utf8'));
const pgServer = new PGLiteSocketServer({ db, port: DB_PORT, host: '127.0.0.1' });
await pgServer.start();

process.env.PORT = '0';
process.env.DB_HOST = '127.0.0.1';
process.env.DB_PORT = String(DB_PORT);
process.env.DB_NAME = 'pharmacy';
process.env.DB_USER = 'pharmacy_app';
process.env.DB_PASSWORD = 'change-me';

const app = require('../app/server.js');
const httpServer = app.listen(0);
await new Promise((r) => httpServer.once('listening', r));
const base = `http://127.0.0.1:${httpServer.address().port}`;

function parseRows(html) {
  const rows = [];
  const re = /<tr class="([^"]*)">\s*<td>([^<]+)<\/td>\s*<td>(\d+)<\/td>\s*<td>(\d+)<\/td>\s*<td>([^<]+)<\/td>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    rows.push({ name: m[2], quantity: Number(m[3]), threshold: Number(m[4]), status: m[5] });
  }
  return rows;
}
async function getRows() {
  const res = await fetch(base + '/');
  assert.strictEqual(res.status, 200, 'GET / status');
  return parseRows(await res.text());
}
async function post(path, body) {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
    redirect: 'manual',
  });
  assert.strictEqual(res.status, 302, `POST ${path} redirect`);
  return decodeURIComponent(res.headers.get('location') || '');
}
const byName = (rows, name) => rows.find((r) => r.name.startsWith(name));
const log = [];
function check(label, fn) { fn(); log.push('PASS ' + label); console.log('PASS', label); }

// Health
{
  const res = await fetch(base + '/health');
  check('GET /health returns 200', () => assert.strictEqual(res.status, 200));
  assert.strictEqual(await res.text(), 'OK');
  check('GET /health body is OK', () => {});
}

// Seed state + T4 baseline
let rows = await getRows();
check('seed loads 6 medicines', () => assert.strictEqual(rows.length, 6));
check('T4 baseline: Ibuprofen/Cetirizine/Salbutamol LOW STOCK', () => {
  for (const n of ['Ibuprofen', 'Cetirizine', 'Salbutamol'])
    assert.strictEqual(byName(rows, n).status, 'LOW STOCK', n);
});
check('T4 baseline: Paracetamol/Amoxicillin/Vitamin D3 OK', () => {
  for (const n of ['Paracetamol', 'Amoxicillin', 'Vitamin D3'])
    assert.strictEqual(byName(rows, n).status, 'OK', n);
});

// T1: add stock 10 to Paracetamol (42 -> 52), DB agrees
await post('/add-stock', { id: '1', amount: '10' });
rows = await getRows();
check('T1 Paracetamol 42 -> 52 on page', () => assert.strictEqual(byName(rows, 'Paracetamol').quantity, 52));
{
  const r = await db.query('SELECT quantity FROM medicines WHERE id = 1');
  check('T1 PostgreSQL agrees (52)', () => assert.strictEqual(r.rows[0].quantity, 52));
}

// T2: dispense Cetirizine at 0 refused; dispense Ibuprofen 8 -> 7
const loc = await post('/dispense', { id: '4' });
rows = await getRows();
check('T2 dispense at 0 refused with out-of-stock message', () => assert.match(loc, /Out of stock/));
check('T2 Cetirizine stays 0', () => assert.strictEqual(byName(rows, 'Cetirizine').quantity, 0));
await post('/dispense', { id: '2' });
rows = await getRows();
check('T2 Ibuprofen 8 -> 7', () => assert.strictEqual(byName(rows, 'Ibuprofen').quantity, 7));

// T3: add new medicine, still there after reload
await post('/add-item', { name: 'Omeprazole 20 mg capsules', quantity: '3', low_stock_threshold: '5' });
rows = await getRows();
check('T3 new medicine appears after reload', () => assert.ok(byName(rows, 'Omeprazole')));
check('T3 new medicine 3 <= 5 shows LOW STOCK', () => assert.strictEqual(byName(rows, 'Omeprazole').status, 'LOW STOCK'));
rows = await getRows();
check('T3 new medicine persists on second load', () => assert.ok(byName(rows, 'Omeprazole')));

// Validation: bad amounts rejected, quantities unchanged
await post('/add-stock', { id: '1', amount: '-5' });
await post('/add-stock', { id: '1', amount: 'abc' });
await post('/add-item', { name: 'BadQty', quantity: '-1', low_stock_threshold: '5' });
rows = await getRows();
check('validation: Paracetamol still 52 after bad add-stock', () => assert.strictEqual(byName(rows, 'Paracetamol').quantity, 52));
check('validation: bad-quantity item not inserted', () => assert.ok(!byName(rows, 'BadQty')));

// Final T4 state
check('T4 final low-stock set correct', () => {
  const low = rows.filter((r) => r.status === 'LOW STOCK').map((r) => r.name.split(' ')[0]).sort();
  assert.deepStrictEqual(low, ['Cetirizine', 'Ibuprofen', 'Omeprazole', 'Salbutamol']);
});

console.log('\nALL HTTP INTEGRATION CHECKS PASSED (' + log.length + ' checks)');
httpServer.close();
await pgServer.stop();
await db.close();
process.exit(0);
