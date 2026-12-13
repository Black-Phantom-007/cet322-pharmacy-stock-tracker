'use strict';
// Pharmacy Stock dashboard - plain JavaScript, no libraries.
// Charts are drawn as SVG by the small functions below.

const $ = (id) => document.getElementById(id);
const state = { medicines: [], status: '', report: null, months: [], page: 1, total: 0, repAll: false };
const PAGE_SIZE = 50;
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

// Product names in the dataset look like "Panadol Extra | 24 Tabs": brand first, pack after the bars
function splitName(name) {
  const parts = name.split('|').map((x) => x.trim()).filter(Boolean);
  return { main: parts[0] || name, pack: parts.slice(1).join(', ') };
}

const money = new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', maximumFractionDigits: 0 });
const money2 = new Intl.NumberFormat('en-EG', { style: 'currency', currency: 'EGP', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const int = new Intl.NumberFormat('en');
const CAT_COLORS = ['#0F8A5F', '#D98200', '#2F6FB2', '#8E4FA8', '#C8323C', '#2A9D9F', '#7A8B2E', '#B5651D'];
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Helpers ---------- */

async function api(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: options.body ? { 'content-type': 'application/json' } : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'style') node.style.cssText = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c !== null && c !== undefined && c !== false) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined) node.setAttribute(k, v);
  for (const c of children.flat()) if (c) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return node;
}

// Numbers count up to their value (the main "life" in the KPI cards)
function countUp(node, to, format = (n) => int.format(Math.round(n))) {
  const from = Number(node.dataset.value || 0);
  node.dataset.value = to;
  if (reducedMotion || from === to) { node.textContent = format(to); return; }
  const start = performance.now();
  const dur = 900;
  const step = (now) => {
    const t = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = format(from + (to - from) * eased);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function toast(message, kind = '') {
  const t = el('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, message);
  $('toasts').append(t);
  setTimeout(() => { t.classList.add('leaving'); setTimeout(() => t.remove(), 260); }, 3200);
}

function timeAgo(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

function monthName(ym, opts = { month: 'long', year: 'numeric' }) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', opts);
}

function statusOf(m) {
  if (m.quantity === 0) return 'out';
  if (m.quantity <= m.min_level) return 'low';
  return 'ok';
}

/* ---------- Capsule gauge ---------- */
// Full capsule = 3 x the reorder level. The thin mark shows the reorder level.
function capsule(m) {
  const full = Math.max(m.min_level * 3, m.quantity, 1);
  const pct = Math.min(100, (m.quantity / full) * 100);
  const markPct = Math.min(100, (m.min_level / full) * 100);
  const fill = el('span', { class: 'fill' });
  const node = el('div', {
    class: `capsule ${statusOf(m)}`,
    role: 'meter', 'aria-valuemin': 0, 'aria-valuemax': full, 'aria-valuenow': m.quantity,
    'aria-label': `${m.quantity} units, reorder at ${m.min_level}`,
  }, fill, el('span', { class: 'mark', style: `left:${markPct}%` }));
  requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${pct}%`; }));
  return node;
}

/* ---------- Tooltip for charts ---------- */
function showTip(evt, text) {
  const tip = $('tooltip');
  tip.textContent = text;
  tip.hidden = false;
  tip.style.left = `${evt.clientX}px`;
  tip.style.top = `${evt.clientY}px`;
}
function hideTip() { $('tooltip').hidden = true; }

/* ---------- Charts (SVG) ---------- */
function niceMax(v) {
  if (v <= 0) return 10;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return Math.ceil(v / p / 2) * p * 2;
}

function axisAndGrid(W, H, pad, max) {
  const g = svg('g', { class: 'grid' });
  const a = svg('g', { class: 'axis' });
  for (let i = 0; i <= 4; i += 1) {
    const y = pad.t + (H - pad.t - pad.b) * (1 - i / 4);
    g.append(svg('line', { x1: pad.l, x2: W - pad.r, y1: y, y2: y }));
    a.append(svg('text', { x: pad.l - 8, y: y + 4, 'text-anchor': 'end' }, int.format(Math.round((max * i) / 4))));
  }
  return [g, a];
}

// Line + area chart: sales of the last 30 days
function lineChart(container, points) {
  container.replaceChildren();
  const W = 760, H = 230, pad = { t: 12, r: 12, b: 26, l: 56 };
  const max = niceMax(Math.max(...points.map((p) => p.value)));
  const x = (i) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  const area = `${line}L${x(points.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;

  const [grid, axis] = axisAndGrid(W, H, pad, max);
  points.forEach((p, i) => {
    if (i % 5 === 0 || i === points.length - 1) {
      axis.append(svg('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }, p.label));
    }
  });
  const path = svg('path', { class: 'line', d: line });
  const dot = svg('circle', { class: 'focus-dot', r: 5, cx: 0, cy: 0, style: 'opacity:0' });
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img',
    'aria-label': 'Daily sales over the last 30 days' }, grid, svg('path', { class: 'area', d: area }), path, axis, dot);

  // invisible columns that show the value under the pointer
  const colW = (W - pad.l - pad.r) / (points.length - 1);
  points.forEach((p, i) => {
    root.append(svg('rect', {
      class: 'hit', x: x(i) - colW / 2, y: pad.t, width: colW, height: H - pad.t - pad.b,
    }));
    root.lastChild.addEventListener('mousemove', (e) => {
      dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p.value)); dot.style.opacity = 1;
      showTip(e, `${p.full}: ${money.format(p.value)}`);
    });
    root.lastChild.addEventListener('mouseleave', () => { hideTip(); dot.style.opacity = 0; });
  });
  container.append(root);
  const len = path.getTotalLength();
  path.style.setProperty('--len', len);
  path.classList.add('draw');
}

// Column chart: sales per day of the selected month
function barChart(container, days, monthYm) {
  container.replaceChildren();
  const W = 760, H = 230, pad = { t: 12, r: 8, b: 26, l: 56 };
  const max = niceMax(Math.max(...days.map((d) => d.sales)));
  const slot = (W - pad.l - pad.r) / days.length;
  const bw = Math.max(4, slot * 0.62);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const best = days.reduce((b, d) => (d.sales > b.sales ? d : b), days[0]);
  const [grid, axis] = axisAndGrid(W, H, pad, max);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', role: 'img',
    'aria-label': `Daily sales in ${monthName(monthYm)}` }, grid, axis);
  days.forEach((d, i) => {
    const x = pad.l + i * slot + (slot - bw) / 2;
    const h = Math.max(0, y(0) - y(d.sales));
    if (d.day === 1 || d.day % 5 === 0) {
      axis.append(svg('text', { x: x + bw / 2, y: H - 6, 'text-anchor': 'middle' }, d.day));
    }
    const label = `${d.day} ${monthName(monthYm, { month: 'short' })}: ${money.format(d.sales)}, ${d.units} units`;
    const hit = svg('rect', { class: 'hit', x: pad.l + i * slot, y: pad.t, width: slot, height: H - pad.t - pad.b });
    hit.addEventListener('mousemove', (e) => showTip(e, label));
    hit.addEventListener('mouseleave', hideTip);
    const bar = svg('rect', {
      class: `bar${d === best && d.sales > 0 ? ' best' : ''}`, x, y: y(d.sales), width: bw, height: h, rx: 2,
      style: `animation-delay:${i * 18}ms`,
    });
    root.append(hit, bar);
  });
  container.append(root);
  return best;
}

/* ---------- Overview ---------- */
async function loadOverview() {
  const s = await api('/api/summary');
  countUp($('k-value'), s.stock_value, (n) => money.format(n));
  $('k-units').textContent = `${int.format(s.units)} units on the shelves`;
  countUp($('k-sales'), s.month_sales, (n) => money.format(n));
  $('k-sold').textContent = `${int.format(s.month_units)} units dispensed`;
  countUp($('k-low'), s.low + s.out);
  $('k-out').textContent = s.out ? `${s.out} out of stock` : 'none out of stock';
  countUp($('k-meds'), s.medicines);

  const pts = s.last30.map((d) => {
    const date = new Date(`${d.day}T00:00:00`);
    return {
      value: d.sales,
      label: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
      full: date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
    };
  });
  $('sales30-total').textContent = `${money.format(pts.reduce((a, p) => a + p.value, 0))} in total`;
  lineChart($('chart-30'), pts);

  const low = (await api('/api/medicines?status=reorder&sort=level&pageSize=6')).items;
  $('reorder-list').replaceChildren(...(low.length ? low.map((m) => el('li', {},
    el('div', { class: 'line1' }, el('b', {}, splitName(m.name).main), el('span', {}, `${m.quantity} left, reorder at ${m.min_level}`)),
    capsule(m))) : [el('li', { class: 'empty-note' }, 'Every medicine is above its reorder level.')]));

  $('activity-list').replaceChildren(...(s.activity.length ? s.activity.map((a) => el('li', {},
    el('span', { class: `badge ${a.change < 0 ? 'out' : 'in'}` }, a.change < 0 ? `−${-a.change}` : `+${a.change}`),
    el('div', {}, a.change < 0 ? `Dispensed ${splitName(a.name).main}` : `Received ${splitName(a.name).main}`, el('time', { datetime: a.created_at }, timeAgo(a.created_at))),
    el('span', { class: 'amount' }, money.format(a.value)))) : [el('li', { class: 'empty-note' }, 'No stock movements yet.')]));
}

/* ---------- Inventory ---------- */
function renderInventory(list, flashId) {
  $('inv-empty').hidden = list.length > 0;
  $('inv-rows').replaceChildren(...list.map((m, i) => {
    const st = statusOf(m);
    const { main, pack } = splitName(m.name);
    return el('tr', { style: `--i:${i}`, 'data-id': m.id, class: m.id === flashId ? 'flash' : null },
      el('td', {},
        el('span', { class: 'med-name' }, main),
        st !== 'ok' ? el('span', { class: `pill ${st}` }, st === 'out' ? 'Out of stock' : 'Low') : null,
        pack ? el('span', { class: 'med-pack' }, pack) : null,
        el('span', { class: 'med-cat' }, m.category)),
      el('td', {}, el('div', { class: 'stock-cell' }, capsule(m),
        el('span', { class: 'stock-text' }, el('b', {}, int.format(m.quantity)), ` units, reorder at ${m.min_level}`))),
      el('td', { class: 'num' }, money2.format(m.price), m.price_usd !== null ? el('span', { class: 'usd' }, usd.format(m.price_usd)) : null),
      el('td', { class: 'num' }, money.format(m.stock_value)),
      el('td', {}, el('div', { class: 'actions' },
        el('button', { class: 'btn small', type: 'button', disabled: m.quantity === 0, onclick: () => adjust(m, -1),
          'aria-label': `Dispense one ${main}` }, 'Dispense 1'),
        el('button', { class: 'btn small', type: 'button', onclick: () => openReceive(m),
          'aria-label': `Receive a delivery of ${main}` }, 'Receive'),
        el('button', { class: 'btn small', type: 'button', onclick: () => openEdit(m),
          'aria-label': `Edit ${main}` }, 'Edit'))));
  }));

  const from = state.total ? (state.page - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(state.total, state.page * PAGE_SIZE);
  $('pager-text').textContent = `${int.format(from)}–${int.format(to)} of ${int.format(state.total)} medicines`;
  $('pg-prev').disabled = state.page <= 1;
  $('pg-next').disabled = to >= state.total;
}

async function fillCategories() {
  const cats = await api('/api/categories');
  const current = $('f-category').value;
  $('f-category').replaceChildren(el('option', { value: '' }, 'All categories'),
    ...cats.map((c) => el('option', { value: c.category, selected: c.category === current }, `${c.category} (${int.format(c.n)})`)));
  $('category-list').replaceChildren(...cats.map((c) => el('option', { value: c.category })));
}

// Filtering, sorting and paging happen in PostgreSQL, so only one page (50 rows) is sent
async function loadInventory(flashId) {
  if ($('f-category').options.length <= 1) await fillCategories();
  const q = new URLSearchParams({
    search: $('search').value.trim(), category: $('f-category').value, status: state.status,
    sort: $('sort').value, page: state.page, pageSize: PAGE_SIZE,
  });
  const data = await api(`/api/medicines?${q}`);
  state.total = data.total;
  state.medicines = data.items;
  renderInventory(data.items, flashId);
}

function reloadFromFirstPage() {
  state.page = 1;
  loadInventory().catch((err) => toast(err.message, 'error'));
}

async function adjust(m, change) {
  try {
    const updated = await api(`/api/medicines/${m.id}/adjust`, { method: 'POST', body: JSON.stringify({ change }) });
    const short = splitName(m.name).main;
    toast(change < 0 ? `Dispensed 1 × ${short}. ${updated.quantity} left.` : `Received ${change} × ${short}. ${updated.quantity} in stock.`);
    if (updated.quantity <= updated.min_level && change < 0) toast(`${short} is at its reorder level.`, 'error');
    await refreshCurrent(m.id);
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ---------- Dialogs ---------- */
let editing = null;

function openAdd() {
  editing = null;
  const f = $('med-form');
  f.reset();
  $('med-title').textContent = 'Add medicine';
  $('med-submit').textContent = 'Add medicine';
  $('qty-field').hidden = false;
  $('med-error').textContent = '';
  $('med-dialog').showModal();
}

function openEdit(m) {
  editing = m;
  const f = $('med-form').elements; // form.elements: "name" would clash with form.name
  f['name'].value = m.name;
  f['category'].value = m.category;
  f['min_level'].value = m.min_level;
  f['price'].value = m.price;
  f['quantity'].value = m.quantity;
  $('qty-field').hidden = true; // quantities change through deliveries and dispensing only
  $('med-title').textContent = `Edit ${splitName(m.name).main}`;
  $('med-submit').textContent = 'Save changes';
  $('med-error').textContent = '';
  $('med-dialog').showModal();
}

$('med-form').addEventListener('submit', async (e) => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  e.preventDefault();
  const f = e.target.elements;
  const body = { name: f['name'].value, category: f['category'].value || 'General',
    min_level: Number(f['min_level'].value), price: Number(f['price'].value) };
  try {
    let saved;
    if (!editing) $('f-category').replaceChildren(el('option', { value: '' }, 'All categories')); // refresh counts
    if (editing) {
      saved = await api(`/api/medicines/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      toast(`Saved changes to ${splitName(saved.name).main}.`);
    } else {
      saved = await api('/api/medicines', { method: 'POST', body: JSON.stringify({ ...body, quantity: Number(f['quantity'].value) }) });
      toast(`Added ${splitName(saved.name).main}.`);
    }
    $('med-dialog').close();
    await refreshCurrent(saved.id);
  } catch (err) {
    $('med-error').textContent = err.message;
  }
});

let receiving = null;
function openReceive(m) {
  receiving = m;
  $('recv-form').reset();
  $('recv-sub').textContent = `${splitName(m.name).main}: ${m.quantity} in stock, reorder at ${m.min_level}.`;
  $('recv-error').textContent = '';
  $('recv-dialog').showModal();
}
$('recv-form').addEventListener('submit', async (e) => {
  if (e.submitter && e.submitter.value === 'cancel') return;
  e.preventDefault();
  const units = Number(e.target.elements['units'].value);
  if (!Number.isInteger(units) || units < 1) { $('recv-error').textContent = 'Enter a whole number of 1 or more.'; return; }
  $('recv-dialog').close();
  await adjust(receiving, units);
});

/* ---------- Monthly report ---------- */
function prevMonthName(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 2, 1).toLocaleDateString('en-GB', { month: 'long' });
}

function setDelta(node, now, before, unitFmt, ym) {
  node.className = 'delta';
  node.title = before ? `${prevMonthName(ym)}: ${unitFmt(before)}` : '';
  if (!before) { node.textContent = `No sales in ${prevMonthName(ym)}`; node.classList.add('flat'); return; }
  const pct = ((now - before) / before) * 100;
  const dir = Math.abs(pct) < 0.5 ? 'flat' : pct > 0 ? 'up' : 'down';
  node.classList.add(dir);
  const arrow = dir === 'up' ? '▲' : dir === 'down' ? '▼' : '';
  node.textContent = `${arrow} ${Math.abs(pct).toFixed(1)}% vs ${prevMonthName(ym)}`.trim();
}

async function loadMonths() {
  state.months = await api('/api/report/months');
  const sel = $('m-select');
  const current = sel.value || state.months[0];
  sel.replaceChildren(...state.months.map((m) => el('option', { value: m, selected: m === current }, monthName(m))));
}

async function loadReport() {
  if (!state.months.length) await loadMonths();
  const month = $('m-select').value;
  const r = await api(`/api/report?month=${month}`);
  state.report = r;
  state.repAll = false;
  const idx = state.months.indexOf(month);
  $('m-prev').disabled = idx >= state.months.length - 1;
  $('m-next').disabled = idx <= 0;

  countUp($('r-sales'), r.sales, (n) => money.format(n));
  setDelta($('r-sales-delta'), r.sales, r.prev_sales, (n) => money.format(n), month);
  countUp($('r-disp'), r.dispensed);
  setDelta($('r-disp-delta'), r.dispensed, r.prev_dispensed, (n) => `${int.format(n)} units`, month);
  countUp($('r-recv'), r.received);
  $('r-recv-value').textContent = `${money.format(r.received_value)} of stock delivered`;
  const avg = r.active_days ? r.sales / r.active_days : 0;
  countUp($('r-avg'), avg, (n) => money.format(n));
  $('r-days').textContent = `over ${r.active_days} day${r.active_days === 1 ? '' : 's'} with sales`;

  const best = barChart($('chart-daily'), r.daily, month);
  $('r-best-day').textContent = best && best.sales > 0
    ? `Busiest day: ${best.day} ${monthName(month, { month: 'long' })}, ${money.format(best.sales)}` : 'No sales recorded';

  const top = r.medicines.filter((m) => m.sales > 0).slice(0, 5);
  const topMax = top.length ? top[0].sales : 1;
  $('top-list').replaceChildren(...(top.length ? top.map((m) => {
    const span = el('span');
    requestAnimationFrame(() => requestAnimationFrame(() => { span.style.width = `${(m.sales / topMax) * 100}%`; }));
    return el('li', {}, el('div', { class: 'bar-top' }, el('span', { title: m.name }, splitName(m.name).main), el('b', {}, money.format(m.sales))),
      el('div', { class: 'track' }, span));
  }) : [el('li', { class: 'empty-note' }, 'No sales this month.')]));

  // top 6 categories get their own colour; the rest are grouped so no colour repeats
  let cats = r.categories;
  if (cats.length > 7) {
    const rest = cats.slice(6).reduce((a, c) => a + c.sales, 0);
    cats = [...cats.slice(0, 6), { category: `Other categories (${r.categories.length - 6})`, sales: rest }];
  }
  const catTotal = cats.reduce((a, c) => a + c.sales, 0) || 1;
  const segs = cats.map((c, i) => {
    const s = el('span', { style: `background:${CAT_COLORS[i % CAT_COLORS.length]}`, title: `${c.category}: ${money.format(c.sales)}` });
    requestAnimationFrame(() => requestAnimationFrame(() => { s.style.width = `${(c.sales / catTotal) * 100}%`; }));
    return s;
  });
  $('cat-stack').replaceChildren(...segs);
  $('cat-legend').replaceChildren(...(cats.length ? cats.map((c, i) => el('li', {},
    el('i', { style: `background:${CAT_COLORS[i % CAT_COLORS.length]}` }), el('span', {}, c.category),
    el('b', {}, money.format(c.sales)), el('span', { class: 'muted' }, `${Math.round((c.sales / catTotal) * 100)}%`)))
    : [el('li', { class: 'empty-note' }, 'No sales this month.')]));

  renderReportRows();

  $('print-heading').textContent = `Pharmacy stock report: ${monthName(month)}`;
  $('print-meta').textContent = `Generated ${new Date().toLocaleString('en-GB')} by ${$('host').textContent}`;
}

function renderReportRows() {
  const r = state.report;
  const rows = state.repAll ? r.medicines : r.medicines.slice(0, 25);
  $('rep-count').textContent = `${int.format(r.medicines.length)} medicines`;
  $('rep-rows').replaceChildren(...rows.map((m) => el('tr', {},
    el('td', { title: m.name }, splitName(m.name).main), el('td', { class: 'muted' }, m.category),
    el('td', { class: 'num' }, int.format(m.dispensed)), el('td', { class: 'num' }, int.format(m.received)),
    el('td', { class: 'num' }, money.format(m.sales)), el('td', { class: 'num' }, int.format(m.quantity)))));
  const more = $('rep-more');
  more.hidden = r.medicines.length <= 25;
  more.textContent = state.repAll ? 'Show the top 25 only' : `Show all ${int.format(r.medicines.length)}`;
}

function downloadCsv() {
  const r = state.report;
  if (!r) return;
  const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v);
  const lines = [
    ['Medicine', 'Category', 'Dispensed', 'Received', 'Sales (EGP)', 'In stock now', 'Reorder level'],
    ...r.medicines.map((m) => [m.name, m.category, m.dispensed, m.received, m.sales.toFixed(2), m.quantity, m.min_level]),
    [],
    ['Total sales (EGP)', r.sales.toFixed(2)],
    ['Units dispensed', r.dispensed],
    ['Units received', r.received],
  ];
  const blob = new Blob([lines.map((l) => l.map(esc).join(',')).join('\n')], { type: 'text/csv' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `pharmacy-report-${r.month}.csv` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast(`Downloaded the ${monthName(r.month)} report as CSV.`);
}

/* ---------- Navigation ---------- */
const VIEWS = {
  overview: { title: 'Overview', sub: 'Stock value, sales and what needs reordering today.', load: loadOverview },
  inventory: { title: 'Inventory', sub: 'Every medicine with its stock level, price and value.', load: () => loadInventory() },
  report: { title: 'Monthly report', sub: 'Sales and stock movements for one month, compared with the month before.', load: loadReport },
};
let currentView = 'overview';

async function show(view) {
  if (!VIEWS[view]) view = 'overview';
  currentView = view;
  for (const v of Object.keys(VIEWS)) $(`view-${v}`).hidden = v !== view;
  document.querySelectorAll('.nav a').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
  $('view-title').textContent = VIEWS[view].title;
  $('view-sub').textContent = VIEWS[view].sub;
  const section = $(`view-${view}`);
  section.style.animation = 'none';
  void section.offsetWidth; // restart the entrance animation
  section.style.animation = '';
  try {
    await VIEWS[view].load();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function refreshCurrent(flashId) {
  if (currentView === 'inventory') await loadInventory(flashId);
  else if (currentView === 'overview') await loadOverview();
  else { state.months = []; await loadReport(); }
}

window.addEventListener('hashchange', () => show(location.hash.slice(1)));

/* ---------- Wiring ---------- */
$('add-btn').addEventListener('click', openAdd);
let searchTimer;
$('search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(reloadFromFirstPage, 250); });
$('f-category').addEventListener('change', reloadFromFirstPage);
$('sort').addEventListener('change', reloadFromFirstPage);
$('pg-prev').addEventListener('click', () => { state.page -= 1; loadInventory(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('pg-next').addEventListener('click', () => { state.page += 1; loadInventory(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('rep-more').addEventListener('click', () => { state.repAll = !state.repAll; renderReportRows(); });
document.querySelectorAll('.segmented button').forEach((b) => b.addEventListener('click', () => {
  state.status = b.dataset.status;
  document.querySelectorAll('.segmented button').forEach((x) => x.classList.toggle('on', x === b));
  reloadFromFirstPage();
}));
document.querySelector('[data-filter="low"]').addEventListener('click', () => {
  state.status = 'low';
  state.page = 1;
  document.querySelectorAll('.segmented button').forEach((x) => x.classList.toggle('on', x.dataset.status === 'low'));
});
$('m-select').addEventListener('change', loadReport);
$('m-prev').addEventListener('click', () => { $('m-select').selectedIndex += 1; loadReport(); });
$('m-next').addEventListener('click', () => { $('m-select').selectedIndex -= 1; loadReport(); });
$('csv-btn').addEventListener('click', downloadCsv);
$('print-btn').addEventListener('click', () => window.print());

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('theme-label').textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
  try { localStorage.setItem('pharmacy-theme', theme); } catch { /* storage not available */ }
}
$('theme-toggle').addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  if (currentView !== 'inventory') show(currentView); // redraw charts in the new colours
});
try { applyTheme(localStorage.getItem('pharmacy-theme') || 'light'); } catch { applyTheme('light'); }

api('/api/info').then((i) => {
  $('host').textContent = i.host;
  $('db-host').textContent = i.dbHost;
  if (i.dataset) {
    const d = new Date(`${i.datasetDate}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    $('data-source').textContent = `Prices from an Egyptian online pharmacy, ${d}`;
    VIEWS.overview.sub = `Stock value, sales and what needs reordering. Real product names and prices from an Egyptian online pharmacy (${d}).`;
    if (currentView === 'overview') $('view-sub').textContent = VIEWS.overview.sub;
  }
}).catch(() => {});
show(location.hash.slice(1) || 'overview');
