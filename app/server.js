// Pharmacy Stock - CET322 course project
// Component 1: this web app (Node.js + Express, serves the dashboard and a JSON API)
// Component 2: PostgreSQL database
// Product names and prices: real data from an Egyptian online pharmacy (see dataset.js).
// No patient information. Prices in EGP (and USD).

const express = require('express');
const os = require('os');
const path = require('path');
const { Pool } = require('pg');
const { importDataset, categoryOf } = require('./dataset');

// All settings come from environment variables, so the same code runs
// on the VM, in Docker, on Kubernetes and in the hybrid setup.
const PORT = process.env.PORT || 3000;
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'pharmacy',
  user: process.env.DB_USER || 'pharmacy',
  password: process.env.DB_PASSWORD || '',
  connectionTimeoutMillis: 3000,
  max: Number(process.env.DB_POOL_MAX || 10),
});

// If the database restarts, idle connections break. Log it instead of crashing the app.
pool.on('error', (err) => console.log(`database connection lost: ${err.message}`));

// The 12 demo medicines used by the first version of the app. On upgrade they are replaced
// by the real product list (dataset.js).
const DEMO_NAMES = ['Paracetamol 500mg', 'Ibuprofen 400mg', 'Amoxicillin 500mg', 'Azithromycin 250mg',
  'Omeprazole 20mg', 'Oral rehydration salts', 'Cetirizine 10mg', 'Loratadine 10mg', 'Vitamin D3 1000IU',
  'Vitamin C 500mg', 'Salbutamol inhaler', 'Metformin 850mg'];

let dataset = {};
let dbReady = false;

// Create / upgrade the tables. Safe to run on every start and on a database
// created by the earlier version of the app (it only adds what is missing).
async function initDb() {
  // Several replicas can start at once (Kubernetes). An advisory lock makes them take turns,
  // so the tables are created and the dataset imported exactly once.
  const lock = await pool.connect();
  let initError;
  try {
    await lock.query('SELECT pg_advisory_lock(4930)');
    await initTables(lock);
    dbReady = true;
  } catch (err) {
    initError = err;
    throw err;
  } finally {
    await lock.query('SELECT pg_advisory_unlock(4930)').catch(() => {});
    lock.release(initError);
  }
}

async function initTables(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS medicines (
      id        SERIAL PRIMARY KEY,
      name      VARCHAR(100) NOT NULL UNIQUE,
      quantity  INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
      min_level INTEGER NOT NULL DEFAULT 10 CHECK (min_level >= 0)
    )`);
  await db.query(`ALTER TABLE medicines ADD COLUMN IF NOT EXISTS category VARCHAR(40) NOT NULL DEFAULT 'General'`);
  await db.query(`ALTER TABLE medicines ADD COLUMN IF NOT EXISTS price NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0)`);
  await db.query(`
    CREATE TABLE IF NOT EXISTS stock_movements (
      id          SERIAL PRIMARY KEY,
      medicine_id INTEGER NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
      change      INTEGER NOT NULL,
      unit_price  NUMERIC(10,2) NOT NULL DEFAULT 0,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);
  await db.query('CREATE INDEX IF NOT EXISTS idx_movements_time ON stock_movements(created_at)');

  await db.query('ALTER TABLE medicines ALTER COLUMN name TYPE VARCHAR(200)');
  await db.query('ALTER TABLE medicines ADD COLUMN IF NOT EXISTS price_usd NUMERIC(10,2)');
  await db.query(`ALTER TABLE medicines ADD COLUMN IF NOT EXISTS source VARCHAR(20) NOT NULL DEFAULT 'manual'`);
  await db.query('CREATE INDEX IF NOT EXISTS idx_medicines_category ON medicines(category)');
  await db.query('CREATE TABLE IF NOT EXISTS app_meta (key VARCHAR(40) PRIMARY KEY, value TEXT NOT NULL)');

  await importDataset(db, DEMO_NAMES, true);
  const meta = await db.query('SELECT key, value FROM app_meta');
  dataset = Object.fromEntries(meta.rows.map((r) => [r.key, r.value]));
  console.log('database ready');
}

// Keep trying until the database is reachable (it may start after the app)
async function initWithRetry() {
  for (;;) {
    try {
      await initDb();
      return;
    } catch (err) {
      console.log(`database not reachable (${err.message}), retrying in 3 s`);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

const app = express();
app.use(express.json({ limit: '10kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const dbError = (res) => res.status(503).json({ error: 'The database is not reachable. Try again in a moment.' });

// Health check: used by Kubernetes and for measuring start-up time
app.get('/health', async (req, res) => {
  if (!dbReady) return res.status(503).json({ status: 'starting', db: 'initializing', host: os.hostname() });
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'ok', host: os.hostname() });
  } catch {
    res.status(503).json({ status: 'error', db: 'unreachable', host: os.hostname() });
  }
});

// Which machine / container / pod answered (shows the replicas working)
app.get('/api/info', (req, res) => {
  res.json({ host: os.hostname(), dbHost: process.env.DB_HOST || 'localhost',
    dataset: dataset.dataset || null, datasetDate: dataset.dataset_date || null });
});

const MED_COLUMNS = `id, name, category, quantity, min_level, price::float8 AS price,
  price_usd::float8 AS price_usd, source, (quantity * price)::float8 AS stock_value, quantity <= min_level AS low`;

const SORTS = {
  name: 'name',
  level: 'quantity::float8 / greatest(min_level, 1), name',
  value: 'quantity * price DESC, name',
  price: 'price DESC, name',
};
const STATUS = {
  low: 'quantity > 0 AND quantity <= min_level',
  out: 'quantity = 0',
  ok: 'quantity > min_level',
  reorder: 'quantity <= min_level',
};

// Paged list: /api/medicines?search=&category=&status=low|out|ok&sort=name|level|value|price&page=1&pageSize=50
app.get('/api/medicines', async (req, res) => {
  const where = [];
  const params = [];
  const search = String(req.query.search || '').trim().slice(0, 100);
  if (search) { params.push(`%${search}%`); where.push(`name ILIKE $${params.length}`); }
  const category = String(req.query.category || '').slice(0, 40);
  if (category) { params.push(category); where.push(`category = $${params.length}`); }
  if (STATUS[req.query.status]) where.push(STATUS[req.query.status]);
  const order = SORTS[req.query.sort] || SORTS.name;
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 50));
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
  try {
    const [count, list] = await Promise.all([
      pool.query(`SELECT count(*)::int AS n FROM medicines ${filter}`, params),
      pool.query(`SELECT ${MED_COLUMNS} FROM medicines ${filter} ORDER BY ${order}
                  LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params),
    ]);
    res.json({ total: count.rows[0].n, page, pageSize, items: list.rows });
  } catch {
    dbError(res);
  }
});

// Categories with how many products each has (for the filter)
app.get('/api/categories', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT category, count(*)::int AS n FROM medicines GROUP BY category ORDER BY count(*) DESC, category');
    res.json(rows);
  } catch {
    dbError(res);
  }
});

function readMedicine(body, partial) {
  const out = {};
  const errors = [];
  if (!partial || body.name !== undefined) {
    out.name = String(body.name || '').trim();
    if (!out.name || out.name.length > 200) errors.push('a name (up to 200 characters)');
  }
  if (!partial || body.category !== undefined) {
    out.category = String(body.category || '').trim().slice(0, 40) || categoryOf(out.name || '');
  }
  for (const [key, label] of [['quantity', 'a quantity of 0 or more'], ['min_level', 'a reorder level of 0 or more']]) {
    if (!partial || body[key] !== undefined) {
      out[key] = Number(body[key]);
      if (!Number.isInteger(out[key]) || out[key] < 0 || out[key] > 100000) errors.push(label);
    }
  }
  if (!partial || body.price !== undefined) {
    out.price = Math.round(Number(body.price) * 100) / 100;
    if (!Number.isFinite(out.price) || out.price < 0 || out.price > 100000) errors.push('a price of 0 or more');
  }
  return { out, errors };
}

app.post('/api/medicines', async (req, res) => {
  const { out, errors } = readMedicine(req.body, false);
  if (errors.length) return res.status(400).json({ error: `Enter ${errors.join(', ')}.` });
  const client = await pool.connect().catch(() => null);
  if (!client) return dbError(res);
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `INSERT INTO medicines (name, category, quantity, min_level, price, price_usd)
       VALUES ($1, $2, $3, $4, $5, round($5::numeric / NULLIF($6::numeric, 0), 2))
       RETURNING ${MED_COLUMNS}`,
      [out.name, out.category, out.quantity, out.min_level, out.price, Number(dataset.egp_per_usd) || null]);
    if (out.quantity > 0) {
      await client.query('INSERT INTO stock_movements (medicine_id, change, unit_price) VALUES ($1,$2,$3)',
        [rows[0].id, out.quantity, out.price]);
    }
    await client.query('COMMIT');
    return res.status(201).json(rows[0]);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23505') return res.status(409).json({ error: `${out.name} is already in the list.` });
    return dbError(res);
  } finally {
    client.release();
  }
});

// Edit price, reorder level, category or name
app.patch('/api/medicines/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { out, errors } = readMedicine(req.body, true);
  delete out.quantity; // quantities only change through deliveries and dispensing
  if (!Number.isInteger(id) || errors.length || !Object.keys(out).length) {
    return res.status(400).json({ error: errors.length ? `Enter ${errors.join(', ')}.` : 'Nothing to change.' });
  }
  const keys = Object.keys(out);
  let sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
  // keep the USD price in step with the EGP price, using the dataset's exchange rate
  const rate = Number(dataset.egp_per_usd);
  if (out.price !== undefined && rate) {
    sets += `, price_usd = round($${keys.indexOf('price') + 2}::numeric / ${rate}, 2)`;
  }
  try {
    const { rows } = await pool.query(
      `UPDATE medicines SET ${sets} WHERE id = $1 RETURNING ${MED_COLUMNS}`, [id, ...keys.map((k) => out[k])]);
    if (!rows[0]) return res.status(404).json({ error: 'This medicine no longer exists.' });
    return res.json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Another medicine already has this name.' });
    return dbError(res);
  }
});

// Change the quantity: positive = delivery received, negative = dispensed.
// "quantity + $2 >= 0" means stock can never go below zero, even with several replicas.
app.post('/api/medicines/:id/adjust', async (req, res) => {
  const id = Number(req.params.id);
  const change = Number(req.body.change);
  if (!Number.isInteger(id) || !Number.isInteger(change) || change === 0 || Math.abs(change) > 10000) {
    return res.status(400).json({ error: 'Enter a whole number of units.' });
  }
  const client = await pool.connect().catch(() => null);
  if (!client) return dbError(res);
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `UPDATE medicines SET quantity = quantity + $2 WHERE id = $1 AND quantity + $2 >= 0
       RETURNING ${MED_COLUMNS}`, [id, change]);
    if (!rows[0]) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Not enough units in stock for that.' });
    }
    await client.query('INSERT INTO stock_movements (medicine_id, change, unit_price) VALUES ($1,$2,$3)',
      [id, change, rows[0].price]);
    await client.query('COMMIT');
    return res.json(rows[0]);
  } catch {
    await client.query('ROLLBACK').catch(() => {});
    return dbError(res);
  } finally {
    client.release();
  }
});

// Overview page: key figures, sales of the last 30 days, recent activity
app.get('/api/summary', async (req, res) => {
  try {
    const [kpi, month, series, activity] = await Promise.all([
      pool.query(`SELECT count(*)::int AS medicines, COALESCE(sum(quantity),0)::int AS units,
                         COALESCE(sum(quantity * price),0)::float8 AS stock_value,
                         count(*) FILTER (WHERE quantity <= min_level AND quantity > 0)::int AS low,
                         count(*) FILTER (WHERE quantity = 0)::int AS out
                  FROM medicines`),
      pool.query(`SELECT COALESCE(sum(-change * unit_price),0)::float8 AS sales,
                         COALESCE(sum(-change),0)::int AS units
                  FROM stock_movements WHERE change < 0 AND created_at >= date_trunc('month', now())`),
      pool.query(`SELECT to_char(d, 'YYYY-MM-DD') AS day,
                         COALESCE(sum(-s.change * s.unit_price) FILTER (WHERE s.change < 0), 0)::float8 AS sales
                  FROM generate_series(current_date - 29, current_date, interval '1 day') d
                  LEFT JOIN stock_movements s ON s.created_at >= d AND s.created_at < d + interval '1 day'
                  GROUP BY d ORDER BY d`),
      pool.query(`SELECT s.id, m.name, s.change, (abs(s.change) * s.unit_price)::float8 AS value, s.created_at
                  FROM stock_movements s JOIN medicines m ON m.id = s.medicine_id
                  ORDER BY s.created_at DESC, s.id DESC LIMIT 8`),
    ]);
    res.json({ ...kpi.rows[0], month_sales: month.rows[0].sales, month_units: month.rows[0].units,
      last30: series.rows, activity: activity.rows });
  } catch {
    dbError(res);
  }
});

// Months that have activity (for the month picker)
app.get('/api/report/months', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT DISTINCT to_char(date_trunc('month', created_at), 'YYYY-MM') AS month FROM stock_movements
       UNION SELECT to_char(now(), 'YYYY-MM') ORDER BY month DESC`);
    res.json(rows.map((r) => r.month));
  } catch {
    dbError(res);
  }
});

// Monthly report: totals with the previous month, daily sales, per medicine and per category
app.get('/api/report', async (req, res) => {
  const month = String(req.query.month || '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ error: 'Use a month like 2026-12.' });
  const start = `${month}-01`;
  const range = `s.created_at >= $1::date AND s.created_at < $1::date + interval '1 month'`;
  try {
    const [totals, prev, daily, perMed, perCat] = await Promise.all([
      pool.query(`SELECT COALESCE(sum(-change * unit_price) FILTER (WHERE change < 0),0)::float8 AS sales,
                         COALESCE(sum(-change) FILTER (WHERE change < 0),0)::int AS dispensed,
                         COALESCE(sum(change) FILTER (WHERE change > 0),0)::int AS received,
                         COALESCE(sum(change * unit_price) FILTER (WHERE change > 0),0)::float8 AS received_value,
                         count(DISTINCT date_trunc('day', created_at)) FILTER (WHERE change < 0)::int AS active_days
                  FROM stock_movements s WHERE ${range}`, [start]),
      pool.query(`SELECT COALESCE(sum(-change * unit_price) FILTER (WHERE change < 0),0)::float8 AS sales,
                         COALESCE(sum(-change) FILTER (WHERE change < 0),0)::int AS dispensed
                  FROM stock_movements s
                  WHERE s.created_at >= $1::date - interval '1 month' AND s.created_at < $1::date`, [start]),
      pool.query(`SELECT extract(day FROM d)::int AS day,
                         COALESCE(sum(-s.change * s.unit_price) FILTER (WHERE s.change < 0),0)::float8 AS sales,
                         COALESCE(sum(-s.change) FILTER (WHERE s.change < 0),0)::int AS units
                  FROM generate_series($1::date, $1::date + interval '1 month' - interval '1 day', interval '1 day') d
                  LEFT JOIN stock_movements s ON s.created_at >= d AND s.created_at < d + interval '1 day'
                  GROUP BY d ORDER BY d`, [start]),
      pool.query(`SELECT m.name, m.category, m.quantity, m.min_level,
                         COALESCE(sum(-s.change) FILTER (WHERE s.change < 0),0)::int AS dispensed,
                         COALESCE(sum(s.change) FILTER (WHERE s.change > 0),0)::int AS received,
                         COALESCE(sum(-s.change * s.unit_price) FILTER (WHERE s.change < 0),0)::float8 AS sales
                  FROM medicines m JOIN stock_movements s ON s.medicine_id = m.id AND ${range}
                  GROUP BY m.id ORDER BY sales DESC, m.name`, [start]),
      pool.query(`SELECT m.category, COALESCE(sum(-s.change * s.unit_price),0)::float8 AS sales
                  FROM stock_movements s JOIN medicines m ON m.id = s.medicine_id
                  WHERE s.change < 0 AND ${range}
                  GROUP BY m.category ORDER BY sales DESC`, [start]),
    ]);
    res.json({ month, ...totals.rows[0], prev_sales: prev.rows[0].sales, prev_dispensed: prev.rows[0].dispensed,
      daily: daily.rows, medicines: perMed.rows, categories: perCat.rows });
  } catch {
    dbError(res);
  }
});

app.listen(PORT, () => console.log(`pharmacy app on port ${PORT} (host ${os.hostname()})`));
initWithRetry();
