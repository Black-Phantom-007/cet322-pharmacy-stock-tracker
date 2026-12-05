// Pharmacy Stock Tracker — CET322 Track C (Healthcare)
// One small Express app + PostgreSQL. Five routes, nothing more (frozen scope).
// Database settings come from environment variables — never hard-coded.

const express = require('express');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

// PostgreSQL is the single source of truth — the page never stores stock itself.
const pool = new Pool({
  host: process.env.DB_HOST,
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
});

// A database restart ends idle pooled connections; without this listener that
// error is unhandled and the whole app process exits. Log it instead — the
// pool discards the dead connection and opens a fresh one on the next query.
pool.on('error', (err) => {
  console.error('Idle database connection lost (pool will reconnect):', err.message);
});

// Resolve views relative to this file, not the process working directory,
// so `node app/server.js` from the repo root works as well as `npm start` in app/.
app.set('views', require('path').join(__dirname, 'views'));
app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: false }));

// Quantities and thresholds must be whole numbers of 0 or more.
function parseWholeNumber(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return null;
  return Number(value.trim());
}

function parseId(value) {
  const id = parseWholeNumber(value);
  return id !== null && id > 0 ? id : null;
}

// GET / — stock list. Items at or below threshold are highlighted LOW STOCK.
app.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, quantity, low_stock_threshold FROM medicines ORDER BY id'
    );
    res.render('index', {
      items: result.rows,
      notice: req.query.notice || null,
      error: req.query.error || null,
    });
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not load the stock list. Is PostgreSQL running?');
  }
});

// POST /add-stock — increase one item's quantity by the amount entered.
app.post('/add-stock', async (req, res) => {
  const id = parseId(req.body.id);
  const amount = parseWholeNumber(req.body.amount);
  if (id === null || amount === null) {
    return res.redirect('/?error=' + encodeURIComponent('Enter a whole number of 0 or more.'));
  }
  try {
    const result = await pool.query(
      'UPDATE medicines SET quantity = quantity + $2 WHERE id = $1',
      [id, amount]
    );
    if (result.rowCount === 0) {
      return res.redirect('/?error=' + encodeURIComponent('Medicine not found.'));
    }
    res.redirect('/?notice=' + encodeURIComponent('Stock added.'));
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not add stock.');
  }
});

// POST /dispense — decrease quantity by exactly 1. At 0, refuse and stay at 0.
// One guarded update, so quantity can never go below zero.
app.post('/dispense', async (req, res) => {
  const id = parseId(req.body.id);
  if (id === null) {
    return res.redirect('/?error=' + encodeURIComponent('Medicine not found.'));
  }
  try {
    const result = await pool.query(
      'UPDATE medicines SET quantity = quantity - 1 WHERE id = $1 AND quantity > 0',
      [id]
    );
    if (result.rowCount === 0) {
      const check = await pool.query('SELECT quantity FROM medicines WHERE id = $1', [id]);
      if (check.rowCount === 0) {
        return res.redirect('/?error=' + encodeURIComponent('Medicine not found.'));
      }
      return res.redirect('/?error=' + encodeURIComponent('Out of stock — cannot dispense. Quantity stays 0.'));
    }
    res.redirect('/?notice=' + encodeURIComponent('Dispensed one unit.'));
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not dispense.');
  }
});

// POST /add-item — insert a new medicine (name, starting quantity, threshold).
app.post('/add-item', async (req, res) => {
  const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
  const quantity = parseWholeNumber(req.body.quantity);
  const threshold = parseWholeNumber(req.body.low_stock_threshold);
  if (!name || name.length > 120 || quantity === null || threshold === null) {
    return res.redirect(
      '/?error=' + encodeURIComponent('Enter a name and whole numbers of 0 or more for quantity and threshold.')
    );
  }
  try {
    await pool.query(
      'INSERT INTO medicines (name, quantity, low_stock_threshold) VALUES ($1, $2, $3)',
      [name, quantity, threshold]
    );
    res.redirect('/?notice=' + encodeURIComponent('New medicine added.'));
  } catch (err) {
    console.error(err);
    res.status(500).send('Could not add the medicine.');
  }
});

// GET /health — simple OK response (proves the app and database are up).
app.get('/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.send('OK');
  } catch (err) {
    console.error(err);
    res.status(503).send('Database unavailable');
  }
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Pharmacy Stock Tracker listening on port ${PORT}`);
  });
}

module.exports = app;
