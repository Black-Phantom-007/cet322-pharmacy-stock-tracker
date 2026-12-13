// Loads the real product list into PostgreSQL.
//
// Source: "Pharmacy Products - Pricing from an Egyptian Online Pharmacy (EGP & USD)", Kaggle,
//   https://www.kaggle.com/datasets/abdurrahmanmorsi/pharmacy-products-pricing-egypt-egp-and-usd
//   4,930 CSV rows, prices collected on 2024-11-19; one duplicate name is skipped, so 4,929 unique products load.
//   Columns: name, price_EGP, price_USD, stock, date.
//
// What is real and what is generated:
//   REAL      - product names, prices in EGP and USD, the stock status (normal / low / out of stock)
//   DERIVED   - the category, worked out from keywords in the product name
//   GENERATED - exact quantities and reorder levels (consistent with the real stock status),
//               and 90 days of sales history for some products so the monthly report has data.
//               Everything generated is deterministic: every deployment gets the same numbers.

const fs = require('fs');
const path = require('path');

const CSV_FILE = path.join(__dirname, 'data', 'drugs.csv');
const SOURCE = 'kaggle';

// First matching rule wins. Many names are only a brand name, so those become "General medicines".
const CATEGORIES = [
  ['Antibiotics', /antibiot|amoxi|augmentin|\bcef|cipro|azithro|zithro|doxy|clav|mycin\b|cillin|floxacin|metronid|flagyl|infection|bacteri/],
  ['Pain & fever', /pain|analges|paracetamol|panadol|ibuprofen|brufen|diclofenac|cataflam|aspirin|fever|migraine|headache|naproxen|rheumat|arthrit|inflam|muscle relax/],
  ['Cold, flu & cough', /cold\b|flu\b|influenza|cough|coush|congest|sinus|throat|expector|mucol|lozenge/],
  ['Allergy', /allerg|antihist|cetiriz|loratad|hives|histamin|fexofen/],
  ['Respiratory', /asthma|inhal|bronch|ventolin|nebul/],
  ['Heart & blood pressure', /blood pressure|hypertens|cardi|heart|cholesterol|statin|sartan|angina|arrhythm|anticoag|blood thinner|\bclot/],
  ['Diabetes', /diabet|metformin|gliptin|insulin|glic|glim|blood sugar/],
  ['Digestive', /stomach|colon|constip|diarrh|acid|ulcer|prazole|laxat|antacid|\bibs\b|simethic|bloat|digest|vomit|nausea|hemorrh|liver|gastr|intestin|colic|spasm/],
  ['Nervous system & mental health', /depress|anxi|epilep|convuls|psych|hallucin|sleep|insomnia|schizo|parkinson|alzheim|seizure|bipolar|neuro|nerve/],
  ["Women's health", /vag|contracep|menopaus|pregnan|gyn|ovul|menstru|fertil|estrogen|progest|\bwomen/],
  ['Eye & ear', /\beyes?\b|ear drop|ophth|\bear\b/],
  ['Baby & mother', /baby|infant|\bmilk\b|diaper|formula|\bnan\b|bebe|\bkids?\b|child|junior/],
  ['Skin & hair', /cream|ointment|\bgel\b|skin|acne|hair|shampoo|lotion|derm|spf|sunscreen|sun block|moistur|serum|scar|wash|soap|fungal|eczema|psoria/],
  ['Vitamins & supplements', /vitamin|supplement|omega|multivit|calcium|zinc|\biron\b|magnes|gummy|nutrient|biotin|collagen|\bvit\b|ferr|folic|probiot|immun/],
  ['Urinary & kidney', /urin|prostat|kidney|bladder|erectile/],
];

function categoryOf(name) {
  const n = name.toLowerCase();
  for (const [cat, re] of CATEGORIES) if (re.test(n)) return cat;
  return 'General medicines';
}

// Small deterministic hash (FNV-1a), so generated numbers are the same on every deployment
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Minimal CSV parser (handles quoted fields with commas)
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function readProducts() {
  const [header, ...lines] = parseCsv(fs.readFileSync(CSV_FILE, 'utf8')).filter((r) => r.length > 1);
  const col = (n) => header.indexOf(n);
  const seen = new Set();
  const products = [];
  for (const r of lines) {
    const name = r[col('name')].trim().replace(/\s+/g, ' ').slice(0, 200);
    const egp = Number(r[col('price_EGP')]);
    const usd = Number(r[col('price_USD')]);
    if (!name || seen.has(name) || !Number.isFinite(egp)) continue;
    seen.add(name);
    const stock = r[col('stock')].trim().toLowerCase();
    const h = hash(name);
    const minLevel = 5 + (h % 16); // 5..20
    let quantity;
    if (stock.startsWith('out')) quantity = 0;
    else if (stock.startsWith('low')) quantity = 1 + (h % minLevel); // 1..minLevel
    else quantity = minLevel + 1 + ((h >>> 8) % (minLevel * 5)); // above the reorder level
    products.push({ name, category: categoryOf(name), quantity, minLevel, egp, usd: Number.isFinite(usd) ? usd : null });
  }
  return { products, date: lines[0] ? lines[0][col('date')] : '' };
}

// Import once. Older databases (with the 12 demo medicines) are upgraded: the demo items are
// replaced by the real list; anything a user added by hand is kept.
async function importDataset(pool, demoNames, alreadyClient = false) {
  const done = await pool.query(`SELECT value FROM app_meta WHERE key = 'dataset'`);
  if (done.rows[0]) return false;

  const { products, date } = readProducts();
  const client = alreadyClient ? pool : await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM medicines WHERE name = ANY($1) AND source = $2', [demoNames, 'manual']);
    await client.query(
      `INSERT INTO medicines (name, category, quantity, min_level, price, price_usd, source)
       SELECT * FROM unnest($1::text[], $2::text[], $3::int[], $4::int[], $5::numeric[], $6::numeric[], $7::text[])
       ON CONFLICT (name) DO NOTHING`,
      [products.map((p) => p.name), products.map((p) => p.category), products.map((p) => p.quantity),
        products.map((p) => p.minLevel), products.map((p) => p.egp), products.map((p) => p.usd),
        products.map(() => SOURCE)]);

    // Generated history: about 1 product in 8 sells, on about 1 day in 3, over the last 90 days
    await client.query(`
      INSERT INTO stock_movements (medicine_id, change, unit_price, created_at)
      SELECT m.id, -(1 + abs(hashtext(m.name || d::text)) % 4), m.price,
             d + (540 + abs(hashtext(d::text || m.name)) % 600) * interval '1 minute'
      FROM medicines m, generate_series(current_date - 90, current_date - 1, interval '1 day') d
      WHERE m.source = $1 AND abs(hashtext(m.name)) % 8 = 0
        AND abs(hashtext(m.name || d::text || 'sale')) % 3 = 0`, [SOURCE]);
    await client.query(`
      INSERT INTO stock_movements (medicine_id, change, unit_price, created_at)
      SELECT m.id, 6 + abs(hashtext(m.name || d::text)) % 12, m.price, d + interval '8 hours'
      FROM medicines m, generate_series(current_date - 84, current_date - 1, interval '14 days') d
      WHERE m.source = $1 AND abs(hashtext(m.name)) % 8 = 0`, [SOURCE]);

    const rate = products.reduce((a, p) => a + (p.usd ? p.egp / p.usd : 0), 0)
      / products.filter((p) => p.usd).length;
    await client.query(
      `INSERT INTO app_meta (key, value) VALUES ('dataset', $1), ('dataset_date', $2), ('egp_per_usd', $3)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [`Egyptian online pharmacy (Kaggle), ${products.length} products`, date, rate.toFixed(2)]);
    await client.query('COMMIT');
    console.log(`imported ${products.length} products from the Kaggle dataset`);
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    if (!alreadyClient && typeof client.release === 'function') client.release();
  }
}

module.exports = { importDataset, categoryOf, readProducts };
