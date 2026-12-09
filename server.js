import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';
import {
  hashPassword, verifyPassword, DUMMY_HASH, createSession, deleteSession, deleteUserSessions,
  publicUser, setSessionCookie, clearSessionCookie, attachUser, requireAuth, csrfGuard,
  throttleWait, throttleFail, throttleClear, checkPassword,
} from './auth.js';
import { usageFor, takeQuota, refundQuota } from './quota.js';

const env = process.env;
const CFG = {
  port: Number(env.PORT || 3000),
  mistralKey: env.MISTRAL_API_KEY || '',
  mistralBase: (env.MISTRAL_BASE_URL || 'https://api.mistral.ai/v1').replace(/\/$/, ''),
  weatherBase: (env.WEATHER_BASE_URL || 'https://api.open-meteo.com/v1').replace(/\/$/, ''),
  visionModel: env.VISION_MODEL || 'ministral-14b-2512',
  textModel: env.TEXT_MODEL || 'ministral-3b-2512',
  allowSignup: env.ALLOW_SIGNUP !== '0',
  inviteCode: env.INVITE_CODE || '',
  timeoutMs: 45_000,
  // Default is Esri's free World Street Map basemap, which permits embedding in apps without a key.
  // The OpenStreetMap.org tile servers (tile.openstreetmap.org) are for light evaluation only and
  // actively block apps that embed them directly - see https://operations.osmfoundation.org/policies/tiles/.
  // For higher traffic, get a free key from MapTiler, Stadia Maps or Thunderforest and point these at it.
  mapTileUrl: env.MAP_TILE_URL || 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
  mapTileAttribution: env.MAP_TILE_ATTRIBUTION || 'Tiles &copy; Esri &mdash; Source: Esri, HERE, Garmin, FAO, NOAA, USGS, and the GIS community',
  mapTileCspHost: env.MAP_TILE_CSP_HOST || 'https://server.arcgisonline.com',
};
const aiEnabled = Boolean(CFG.mistralKey) || env.AI_ALLOW_NO_KEY === '1';

const LANG_NAME = { en: 'English', sw: 'Swahili', ny: 'Nyanja (Chichewa, as spoken in Zambia)', bem: 'Bemba' };

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

/* ---------- helpers ---------- */
function parseJSON(s) {
  if (typeof s !== 'string') return null;
  try { return JSON.parse(s); } catch { /* fall through */ }
  const m = s.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* ignore */ } }
  return null;
}
const clamp01 = (n) => Math.max(0, Math.min(1, Number(n) || 0));
const cleanStr = (s, max = 240) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanList = (a, n, max) => (Array.isArray(a) ? a : []).slice(0, n).map((x) => cleanStr(x, max)).filter(Boolean);
const DEFAULT_DEALERS = [
  { id: 'demo-lusaka', name: 'Partner agrodealer - Lusaka', address: 'Lusaka', lat: -15.4167, lon: 28.2833, phone: '', whatsapp: '', email: '', products: ['Seed', 'Fertiliser', 'Crop protection'], hours: 'Confirm opening hours', demo: true },
  { id: 'demo-chongwe', name: 'Partner agrodealer - Chongwe', address: 'Chongwe', lat: -15.3292, lon: 28.6820, phone: '', whatsapp: '', email: '', products: ['Seed', 'Fertiliser', 'Crop protection'], hours: 'Confirm opening hours', demo: true },
  { id: 'demo-kafue', name: 'Partner agrodealer - Kafue', address: 'Kafue', lat: -15.7691, lon: 28.1814, phone: '', whatsapp: '', email: '', products: ['Seed', 'Fertiliser', 'Crop protection'], hours: 'Confirm opening hours', demo: true },
];
function loadDealers() {
  if (!env.AGRODEALERS_JSON) return DEFAULT_DEALERS;
  try {
    const rows = JSON.parse(env.AGRODEALERS_JSON);
    if (!Array.isArray(rows)) throw new Error('AGRODEALERS_JSON must be an array');
    return rows.map((d, i) => ({
      id: cleanStr(d.id || `dealer-${i + 1}`, 80), name: cleanStr(d.name, 120), address: cleanStr(d.address, 180),
      lat: Number(d.lat), lon: Number(d.lon), phone: cleanStr(d.phone, 40), whatsapp: cleanStr(d.whatsapp, 40),
      email: cleanStr(d.email, 160), products: cleanList(d.products, 8, 60), hours: cleanStr(d.hours, 120), demo: false,
    })).filter((d) => d.name && Number.isFinite(d.lat) && Number.isFinite(d.lon) && Math.abs(d.lat) <= 90 && Math.abs(d.lon) <= 180);
  } catch (e) {
    console.error('[dealers] invalid AGRODEALERS_JSON:', e.message);
    return DEFAULT_DEALERS;
  }
}
const DEALERS = loadDealers();
const now = () => new Date().toISOString();
const h = (fn) => (req, res) => fn(req, res).catch((e) => sendError(res, e));

async function mistralChat({ model, messages, json = false, temperature = 0.2, maxTokens = 900 }) {
  if (!aiEnabled) throw new HttpError(503, 'AI is not configured on this server.');
  const headers = { 'Content-Type': 'application/json' };
  if (CFG.mistralKey) headers.Authorization = `Bearer ${CFG.mistralKey}`;
  let r;
  try {
    r = await fetch(`${CFG.mistralBase}/chat/completions`, {
      method: 'POST', headers,
      body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens, ...(json ? { response_format: { type: 'json_object' } } : {}) }),
      signal: AbortSignal.timeout(CFG.timeoutMs),
    });
  } catch (e) {
    if (e.name === 'TimeoutError') throw new HttpError(504, 'The AI service took too long to respond. Try again.');
    throw new HttpError(502, 'Could not reach the AI service.');
  }
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    console.error('[mistral]', r.status, body.slice(0, 300));
    throw new HttpError(502, r.status === 401 ? 'The AI service rejected the server credentials.' : 'The AI service returned an error. Try again shortly.');
  }
  const j = await r.json();
  return j?.choices?.[0]?.message?.content ?? '';
}

// Charge quota first, refund if the upstream call fails.
async function withQuota(user, kind, fn) {
  if (!(await takeQuota(user, kind, 1))) throw new HttpError(429, 'You have reached today\'s analysis limit. It resets at midnight Zambia time.');
  try { return await fn(); } catch (e) { await refundQuota(user, kind, 1); throw e; }
}

/* ---------- app ---------- */
const app = express();
app.set('trust proxy', env.TRUST_PROXY === '1' ? 1 : false);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://cdnjs.cloudflare.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdnjs.cloudflare.com'],
      fontSrc: ['https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:', CFG.mapTileCspHost],
      mediaSrc: ["'self'", 'blob:'],
      connectSrc: ["'self'"],
      formAction: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
}));

const small = express.json({ limit: '100kb' });
const big = express.json({ limit: '8mb' });
const IMAGE_PATHS = new Set(['/diagnose', '/drone/tile']);
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use('/api', attachUser, csrfGuard);
// Large image bodies are only parsed for signed-in users on the two image routes.
app.use('/api', (req, res, next) => {
  if (req.method === 'POST' && IMAGE_PATHS.has(req.path)) {
    if (!req.user) return res.status(401).json({ error: 'Please sign in to continue.' });
    return big(req, res, next);
  }
  small(req, res, next);
});

const weatherLimit = rateLimit({ windowMs: 15 * 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });
const authLimit = rateLimit({ windowMs: 15 * 60_000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts from this network. Please wait a few minutes.' } });
const signupLimit = rateLimit({ windowMs: 60 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many new accounts from this network. Try again later.' } });
const aiIpLimit = rateLimit({ windowMs: 15 * 60_000, limit: 300, standardHeaders: true, legacyHeaders: false });

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true, ai: aiEnabled, weather: 'open-meteo',
    models: { vision: CFG.visionModel, text: CFG.textModel },
    signup: { open: CFG.allowSignup, inviteRequired: Boolean(CFG.inviteCode) },
    map: { tileUrl: CFG.mapTileUrl, attribution: CFG.mapTileAttribution },
  });
});

/* ---------- agrodealer partners ---------- */
const dealerDistanceKm = (lat1, lon1, lat2, lon2) => {
  const rad = Math.PI / 180, a = Math.sin((lat2 - lat1) * rad / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon1) * rad / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};
app.get('/api/dealers', weatherLimit, (req, res) => {
  const lat = req.query.lat === undefined ? -15.4167 : Number(req.query.lat);
  const lon = req.query.lon === undefined ? 28.2833 : Number(req.query.lon);
  const radiusKm = req.query.radiusKm === undefined ? 100 : Math.max(1, Math.min(250, Number(req.query.radiusKm)));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !Number.isFinite(radiusKm)) {
    return res.status(400).json({ error: 'lat, lon and radiusKm must be valid.' });
  }
  const dealers = DEALERS.map((d) => ({
    id: d.id, name: d.name, address: d.address, lat: d.lat, lon: d.lon, phone: d.phone, whatsapp: d.whatsapp,
    email: d.email, products: d.products, hours: d.hours, demo: d.demo,
    distanceKm: Math.round(dealerDistanceKm(lat, lon, d.lat, d.lon) * 10) / 10,
    directionsUrl: `https://www.openstreetmap.org/?mlat=${d.lat}&mlon=${d.lon}#map=15/${d.lat}/${d.lon}`,
  })).filter((d) => d.distanceKm <= radiusKm).sort((a, b) => a.distanceKm - b.distanceKm);
  res.json({ source: 'Mbewu partner directory', location: { lat, lon }, radiusKm, dealers });
});

/* ---------- accounts ---------- */
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const sessionReply = async (user) => ({ user: publicUser(user), usage: await usageFor(user) });
const safeEqual = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
async function startSession(req, res, userId) {
  setSessionCookie(req, res, await createSession(userId));
}

app.post('/api/auth/signup', signupLimit, h(async (req, res) => {
  if (!CFG.allowSignup) throw new HttpError(403, 'New sign-ups are closed on this server.');
  const b = req.body || {};
  if (CFG.inviteCode && !safeEqual(b.inviteCode || '', CFG.inviteCode)) throw new HttpError(403, 'That invite code is not valid.');
  const email = cleanStr(b.email, 254).toLowerCase(), name = cleanStr(b.name, 80), farm = cleanStr(b.farmName, 80);
  const lang = LANG_NAME[b.lang] ? b.lang : 'en';
  if (!name) throw new HttpError(400, 'Enter your name.');
  if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address.');
  const pwErr = checkPassword(b.password, email);
  if (pwErr) throw new HttpError(400, pwErr);
  const hash = await hashPassword(b.password);
  let id;
  try {
    id = (await db.prepare('INSERT INTO users(email,name,pass_hash,lang,farm_name,created_at,last_login) VALUES(?,?,?,?,?,?,?) RETURNING id')
      .run(email, name, hash, lang, farm, now(), now())).lastInsertRowid;
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'An account with this email already exists. Try signing in.');
    throw e;
  }
  await startSession(req, res, id);
  res.status(201).json(await sessionReply(await db.prepare('SELECT * FROM users WHERE id=?').get(id)));
}));

app.post('/api/auth/login', authLimit, h(async (req, res) => {
  const email = cleanStr(req.body?.email, 254).toLowerCase(), password = String(req.body?.password ?? '').slice(0, 200);
  const key = `${req.ip}|${email}`;
  const wait = throttleWait(key);
  if (wait) { res.set('Retry-After', String(wait)); throw new HttpError(429, `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute(s).`); }
  const user = await db.prepare('SELECT * FROM users WHERE email=?').get(email);
  const ok = await verifyPassword(password, user ? user.pass_hash : DUMMY_HASH);
  if (!user || !ok) { throttleFail(key); throw new HttpError(401, 'Email or password is not correct.'); }
  throttleClear(key);
  await db.prepare('UPDATE users SET last_login=? WHERE id=?').run(now(), user.id);
  if (req.sessionToken) await deleteSession(req.sessionToken);
  await startSession(req, res, user.id);
  res.json(await sessionReply(user));
}));

app.post('/api/auth/logout', h(async (req, res) => {
  await deleteSession(req.sessionToken);
  clearSessionCookie(req, res);
  res.json({ ok: true });
}));

app.get('/api/auth/me', h(async (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json(await sessionReply(req.user));
}));

app.patch('/api/account', requireAuth, h(async (req, res) => {
  const b = req.body || {}, u = req.user, sets = [], vals = [];
  if (b.name !== undefined) { const v = cleanStr(b.name, 80); if (!v) return res.status(400).json({ error: 'Name cannot be empty.' }); sets.push('name=?'); vals.push(v); }
  if (b.farmName !== undefined) { sets.push('farm_name=?'); vals.push(cleanStr(b.farmName, 80)); }
  if (b.lang !== undefined) { if (!LANG_NAME[b.lang]) return res.status(400).json({ error: 'Unsupported language.' }); sets.push('lang=?'); vals.push(b.lang); }
  if (b.droneOnboarded !== undefined) { sets.push('drone_onboarded=?'); vals.push(b.droneOnboarded ? 1 : 0); }
  if (sets.length) await db.prepare(`UPDATE users SET ${sets.join(',')} WHERE id=?`).run(...vals, u.id);
  res.json(await sessionReply(await db.prepare('SELECT * FROM users WHERE id=?').get(u.id)));
}));

app.post('/api/account/password', requireAuth, authLimit, h(async (req, res) => {
  const { current, next } = req.body || {};
  if (!(await verifyPassword(String(current ?? ''), req.user.pass_hash))) throw new HttpError(403, 'Your current password is not correct.');
  const err = checkPassword(next, req.user.email);
  if (err) throw new HttpError(400, err);
  await db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(await hashPassword(next), req.user.id);
  await deleteUserSessions(req.user.id); // sign out everywhere, then keep this device signed in
  await startSession(req, res, req.user.id);
  res.json({ ok: true });
}));

app.delete('/api/account', requireAuth, authLimit, h(async (req, res) => {
  if (!(await verifyPassword(String(req.body?.password ?? ''), req.user.pass_hash))) throw new HttpError(403, 'Your password is not correct.');
  await db.prepare('DELETE FROM users WHERE id=?').run(req.user.id); // cascades to sessions, fields, history, usage
  clearSessionCookie(req, res);
  res.json({ ok: true });
}));

/* ---------- fields and history ---------- */
const fieldOut = (f) => ({ id: f.id, name: f.name, crop: f.crop, ha: f.ha, erosion: f.erosion, moisture: f.moisture });
app.get('/api/fields', requireAuth, h(async (req, res) => {
  res.json({ fields: (await db.prepare('SELECT * FROM fields WHERE user_id=? ORDER BY id').all(req.user.id)).map(fieldOut) });
}));
app.post('/api/fields', requireAuth, h(async (req, res) => {
  const b = req.body || {}, name = cleanStr(b.name, 80), crop = cleanStr(b.crop, 40), ha = Number(b.ha);
  if (!name || !crop || !Number.isFinite(ha) || ha <= 0 || ha > 100000) return res.status(400).json({ error: 'Name, crop and a valid area are required.' });
  if ((await db.prepare('SELECT COUNT(*) c FROM fields WHERE user_id=?').get(req.user.id)).c >= 200) return res.status(400).json({ error: 'Field limit reached.' });
  const num = (v) => (v == null || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100);
  const id = (await db.prepare('INSERT INTO fields(user_id,name,crop,ha,erosion,moisture,created_at) VALUES(?,?,?,?,?,?,?) RETURNING id')
    .run(req.user.id, name, crop, Math.round(ha * 100) / 100, num(b.erosion), num(b.moisture), now())).lastInsertRowid;
  res.status(201).json({ field: fieldOut(await db.prepare('SELECT * FROM fields WHERE id=?').get(id)) });
}));
app.delete('/api/fields/:id', requireAuth, h(async (req, res) => {
  const r = await db.prepare('DELETE FROM fields WHERE id=? AND user_id=?').run(Number(req.params.id), req.user.id);
  res.status(r.changes ? 200 : 404).json(r.changes ? { ok: true } : { error: 'Field not found.' });
}));

async function saveHistory(user, { kind, title, summary = '', detail = {}, fieldId = null }) {
  if (fieldId != null && !(await db.prepare('SELECT id FROM fields WHERE id=? AND user_id=?').get(Number(fieldId), user.id))) fieldId = null;
  return (await db.prepare('INSERT INTO diagnoses(user_id,field_id,kind,title,summary,detail,created_at) VALUES(?,?,?,?,?,?,?) RETURNING id')
    .run(user.id, fieldId == null ? null : Number(fieldId), kind, cleanStr(title, 160), cleanStr(summary, 400), JSON.stringify(detail).slice(0, 20_000), now())).lastInsertRowid;
}
app.get('/api/history', requireAuth, h(async (req, res) => {
  const rows = await db.prepare('SELECT d.id, d.kind, d.title, d.summary, d.created_at, f.name AS field_name FROM diagnoses d LEFT JOIN fields f ON f.id=d.field_id WHERE d.user_id=? ORDER BY d.id DESC LIMIT 30').all(req.user.id);
  res.json({ items: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, summary: r.summary, createdAt: r.created_at, fieldName: r.field_name })) });
}));
app.delete('/api/history/:id', requireAuth, h(async (req, res) => {
  const r = await db.prepare('DELETE FROM diagnoses WHERE id=? AND user_id=?').run(Number(req.params.id), req.user.id);
  res.status(r.changes ? 200 : 404).json(r.changes ? { ok: true } : { error: 'Not found.' });
}));

/* ---------- marketplace ---------- */
// Farmers post produce, inputs or equipment for sale, or say what they want to buy.
// Buyers and sellers arrange payment and delivery between themselves; the app takes no payment.
const MARKET = {
  kinds: ['sell', 'buy'],
  categories: ['produce', 'inputs', 'equipment', 'livestock'],
  units: ['kg', '50 kg bag', '90 kg bag', 'tonne', 'crate', 'litre', 'head', 'item'],
  ttlDays: 30,
  maxActive: 20,
  reportReasons: { scam: 'Looks like a scam', wrong: 'Wrong price or details', sold: 'Already sold or gone', offensive: 'Offensive or not farm related', other: 'Something else' },
  hideAfterReports: 3, // distinct reporters before a listing is hidden pending admin review
};
const marketLimit = rateLimit({ windowMs: 60 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many new listings from this network. Try again later.' } });
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;
// Contact numbers are only sent to signed-in users, so the board can't be scraped anonymously.
const listingOut = (l, user) => ({
  id: l.id, kind: l.kind, category: l.category, product: l.product, qty: l.qty, unit: l.unit, price: l.price,
  location: l.location, notes: l.notes, status: l.status, createdAt: l.created_at, expiresAt: Number(l.expires_at),
  seller: l.seller_name || 'Farmer', sellerRole: l.seller_role || 'farmer',
  phone: user ? l.phone : null, mine: Boolean(user && user.id === l.user_id),
  reported: Boolean(user && user.reportedIds?.has(l.id)),
});
const reportedBy = async (user) => {
  if (user) user.reportedIds = new Set((await db.prepare('SELECT listing_id FROM listing_reports WHERE user_id=?').all(user.id)).map((r) => r.listing_id));
};
const LISTING_SQL = 'SELECT l.*, u.name AS seller_name, u.role AS seller_role FROM listings l JOIN users u ON u.id=l.user_id';

app.get('/api/market', weatherLimit, h(async (req, res) => {
  const where = ['l.status=?', 'l.expires_at>?'], vals = ['active', Date.now()];
  if (MARKET.kinds.includes(req.query.kind)) { where.push('l.kind=?'); vals.push(req.query.kind); }
  if (MARKET.categories.includes(req.query.category)) { where.push('l.category=?'); vals.push(req.query.category); }
  const q = cleanStr(req.query.q, 60);
  if (q) { where.push('(l.product ILIKE ? OR l.location ILIKE ? OR l.notes ILIKE ?)'); const like = `%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`; vals.push(like, like, like); }
  const rows = await db.prepare(`${LISTING_SQL} WHERE ${where.join(' AND ')} ORDER BY l.id DESC LIMIT 200`).all(...vals);
  await reportedBy(req.user);
  // Your own sold or expired listings stay visible to you so you can relist or remove them.
  const mine = req.user ? await db.prepare(`${LISTING_SQL} WHERE l.user_id=? AND (l.status<>'active' OR l.expires_at<=?) ORDER BY l.id DESC LIMIT 50`).all(req.user.id, Date.now()) : [];
  res.json({ listings: rows.map((l) => listingOut(l, req.user)), mineInactive: mine.map((l) => listingOut(l, req.user)), options: MARKET });
}));

app.post('/api/market', requireAuth, marketLimit, h(async (req, res) => {
  const b = req.body || {};
  const kind = MARKET.kinds.includes(b.kind) ? b.kind : null, category = MARKET.categories.includes(b.category) ? b.category : null;
  const unit = MARKET.units.includes(b.unit) ? b.unit : null;
  const product = cleanStr(b.product, 60), location = cleanStr(b.location, 80), notes = cleanStr(b.notes, 400), phone = cleanStr(b.phone, 20);
  const qty = Number(b.qty), price = b.price === '' || b.price == null ? null : Number(b.price);
  if (!kind || !category || !unit) throw new HttpError(400, 'Choose whether you are selling or buying, a category and a unit.');
  if (!product) throw new HttpError(400, 'Say what you are selling or looking for.');
  if (!Number.isFinite(qty) || qty <= 0 || qty > 1e6) throw new HttpError(400, 'Enter a quantity above zero.');
  if (price !== null && (!Number.isFinite(price) || price <= 0 || price > 1e8)) throw new HttpError(400, 'Enter a price above zero, or leave it blank to negotiate.');
  if (kind === 'sell' && price === null) throw new HttpError(400, 'Add an asking price per unit.');
  if (!location) throw new HttpError(400, 'Add a town or district so buyers know where to collect.');
  if (!PHONE_RE.test(phone)) throw new HttpError(400, 'Enter a phone number buyers can call or WhatsApp, for example +260 97 123 4567.');
  const active = await db.prepare("SELECT COUNT(*)::int c FROM listings WHERE user_id=? AND status='active' AND expires_at>?").get(req.user.id, Date.now());
  if (active.c >= MARKET.maxActive) throw new HttpError(400, `You can have up to ${MARKET.maxActive} active listings. Mark some as sold first.`);
  const id = (await db.prepare('INSERT INTO listings(user_id,kind,category,product,qty,unit,price,location,phone,notes,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id')
    .run(req.user.id, kind, category, product, Math.round(qty * 100) / 100, unit, price === null ? null : Math.round(price * 100) / 100,
      location, phone, notes, now(), Date.now() + MARKET.ttlDays * 86_400_000)).lastInsertRowid;
  res.status(201).json({ listing: listingOut(await db.prepare(`${LISTING_SQL} WHERE l.id=?`).get(id), req.user) });
}));

app.patch('/api/market/:id', requireAuth, h(async (req, res) => {
  const l = await db.prepare('SELECT * FROM listings WHERE id=? AND user_id=?').get(Number(req.params.id), req.user.id);
  if (!l) throw new HttpError(404, 'Listing not found.');
  const status = req.body?.status;
  if (l.status === 'hidden' && status === 'active') throw new HttpError(403, 'This listing was hidden after reports from other users. An admin will review it.');
  if (status === 'sold') await db.prepare("UPDATE listings SET status='sold' WHERE id=?").run(l.id);
  else if (status === 'active') await db.prepare("UPDATE listings SET status='active', expires_at=? WHERE id=?").run(Date.now() + MARKET.ttlDays * 86_400_000, l.id);
  else throw new HttpError(400, 'Status must be sold or active.');
  res.json({ listing: listingOut(await db.prepare(`${LISTING_SQL} WHERE l.id=?`).get(l.id), req.user) });
}));

// Any signed-in user can report someone else's listing once. Enough distinct reports hide it until an admin reviews it.
app.post('/api/market/:id/report', requireAuth, marketLimit, h(async (req, res) => {
  const l = await db.prepare('SELECT * FROM listings WHERE id=?').get(Number(req.params.id));
  if (!l) throw new HttpError(404, 'Listing not found.');
  if (l.user_id === req.user.id) throw new HttpError(400, 'You cannot report your own listing. Mark it as sold or remove it instead.');
  const reason = MARKET.reportReasons[req.body?.reason] ? req.body.reason : null;
  if (!reason) throw new HttpError(400, 'Choose a reason for the report.');
  await db.prepare('INSERT INTO listing_reports(listing_id,user_id,reason,note,created_at) VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING')
    .run(l.id, req.user.id, reason, cleanStr(req.body?.note, 300), now());
  const n = (await db.prepare('SELECT COUNT(*)::int c FROM listing_reports WHERE listing_id=?').get(l.id)).c;
  const hidden = n >= MARKET.hideAfterReports && l.status === 'active';
  if (hidden) await db.prepare("UPDATE listings SET status='hidden' WHERE id=?").run(l.id);
  res.json({ ok: true, hidden });
}));

const requireAdmin = (req, res, next) => (req.user?.role === 'admin' ? next() : res.status(403).json({ error: 'Admins only.' }));
app.get('/api/market/reports', requireAuth, requireAdmin, h(async (req, res) => {
  const rows = await db.prepare(`${LISTING_SQL} WHERE l.id IN (SELECT listing_id FROM listing_reports) ORDER BY l.id DESC LIMIT 100`).all();
  const reps = await db.prepare('SELECT r.listing_id, r.reason, r.note, r.created_at, u.name FROM listing_reports r JOIN users u ON u.id=r.user_id ORDER BY r.created_at').all();
  res.json({ items: rows.map((l) => ({ ...listingOut(l, req.user), reports: reps.filter((r) => r.listing_id === l.id).map((r) => ({ reason: r.reason, note: r.note, by: r.name, at: r.created_at })) })) });
}));
// Admin keeps a reported listing: clears its reports and puts it back on the board if it was hidden.
app.post('/api/market/:id/dismiss', requireAuth, requireAdmin, h(async (req, res) => {
  const id = Number(req.params.id);
  await db.prepare('DELETE FROM listing_reports WHERE listing_id=?').run(id);
  const r = await db.prepare("UPDATE listings SET status='active' WHERE id=? AND status='hidden'").run(id);
  res.json({ ok: true, restored: Boolean(r.changes) });
}));

// Owners remove their own listings; admins can take down any listing.
app.delete('/api/market/:id', requireAuth, h(async (req, res) => {
  const id = Number(req.params.id);
  const r = req.user.role === 'admin'
    ? await db.prepare('DELETE FROM listings WHERE id=?').run(id)
    : await db.prepare('DELETE FROM listings WHERE id=? AND user_id=?').run(id, req.user.id);
  res.status(r.changes ? 200 : 404).json(r.changes ? { ok: true } : { error: 'Listing not found.' });
}));

/* ---------- weather (Open-Meteo, no key needed; free tier is for non-commercial use) ---------- */
const WMO = (c) => {
  if (c === 0) return 'Clear';
  if (c <= 2) return 'Partly cloudy';
  if (c === 3) return 'Overcast';
  if (c === 45 || c === 48) return 'Fog';
  if (c >= 51 && c <= 57) return 'Drizzle';
  if (c >= 61 && c <= 67) return 'Rain';
  if (c >= 80 && c <= 82) return 'Showers';
  if (c >= 95) return 'Thunderstorm';
  return 'Mixed';
};
const wxCache = new Map();
const WX_TTL = 15 * 60_000;

app.get('/api/weather', weatherLimit, async (req, res) => {
  const lat = Number(req.query.lat), lon = Number(req.query.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
    return res.status(400).json({ error: 'lat and lon must be valid coordinates.' });
  }
  const key = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const hit = wxCache.get(key);
  if (hit && Date.now() - hit.t < WX_TTL) return res.json(hit.data);
  const url = new URL(`${CFG.weatherBase}/forecast`);
  url.search = new URLSearchParams({
    latitude: lat.toFixed(4), longitude: lon.toFixed(4), timezone: 'auto', forecast_days: '7',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration',
    hourly: 'soil_moisture_3_to_9cm',
  }).toString();
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(CFG.timeoutMs) });
    if (!r.ok) throw new Error(`upstream ${r.status}`);
    const j = await r.json();
    const d = j.daily;
    if (!d || !Array.isArray(d.time)) throw new Error('unexpected response shape');
    const days = d.time.map((t, i) => ({
      date: t, hi: d.temperature_2m_max?.[i] ?? null, lo: d.temperature_2m_min?.[i] ?? null,
      rain: d.precipitation_sum?.[i] ?? null, et0: d.et0_fao_evapotranspiration?.[i] ?? null,
      code: d.weather_code?.[i] ?? null, label: WMO(d.weather_code?.[i]),
    }));
    const sm = (j.hourly?.soil_moisture_3_to_9cm || []).slice(0, 24).filter((v) => typeof v === 'number');
    const data = {
      source: 'Open-Meteo', fetchedAt: now(),
      location: { lat: j.latitude ?? lat, lon: j.longitude ?? lon, timezone: j.timezone ?? null },
      days,
      soilMoisturePct: sm.length ? Math.round((sm.reduce((a, b) => a + b, 0) / sm.length) * 1000) / 10 : null,
    };
    wxCache.set(key, { t: Date.now(), data });
    res.json(data);
  } catch (e) {
    console.error('[weather]', e.message);
    if (hit) return res.json({ ...hit.data, stale: true });
    res.status(502).json({ error: 'Weather service is unavailable right now.' });
  }
});

/* ---------- leaf photo diagnosis (also used for low-altitude drone close-ups) ---------- */
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const VISION_SYSTEM = `You are a plant-health assistant for smallholder farmers in Zambia. Look at the photo and respond with JSON only, in this shape:
{"is_plant": boolean, "crop": string or null, "image_quality": "good"|"fair"|"poor", "observations": [short strings describing only what is visibly present], "candidates": [{"name": string, "type": "insect pest"|"fungal disease"|"bacterial disease"|"viral disease"|"nutrient deficiency"|"abiotic or other"|"healthy", "confidence": number between 0 and 1}], "urgent": boolean}
Rules: give at most 3 candidates, most likely first. If the photo is unclear or shows no plant tissue, say so and use low confidence. Do not invent symptoms you cannot see. Use common names.`;

const adviceSystem = (lang) => `You advise smallholder farmers in Zambia. You receive an AI assessment of a plant photo as JSON. Write practical advice in ${LANG_NAME[lang] || 'English'}, in plain, simple words. Respond with JSON only:
{"summary": one or two sentences, "severity": "low"|"moderate"|"high"|"unknown", "steps": [3 to 6 short imperative steps, starting with scouting and low-cost cultural or manual control], "when_to_get_help": one sentence}
Rules: never give pesticide doses or mixing rates. If chemical control may be needed, tell the farmer to ask an agricultural extension officer for a product registered in Zambia and to read the label. Make clear this is an AI estimate from a photo and can be wrong.`;

function checkImage(image) {
  if (typeof image !== 'string' || !IMG_RE.test(image) || image.length > 6_000_000) {
    throw new HttpError(400, 'Send a JPEG, PNG or WebP image (data URL) under about 4 MB.');
  }
}

app.post('/api/diagnose', requireAuth, aiIpLimit, h(async (req, res) => {
  const { image, lang = 'en', cropHint = '', source = 'photo', fieldId = null } = req.body || {};
  checkImage(image);
  if (!LANG_NAME[lang]) throw new HttpError(400, 'Unsupported language.');
  const user = req.user, kind = source === 'drone' ? 'drone-closeup' : 'photo';
  const hint = cleanStr(cropHint, 40);

  const visionRaw = await withQuota(user, 'vision', () => mistralChat({
    model: CFG.visionModel, json: true, temperature: 0.1, maxTokens: 700,
    messages: [
      { role: 'system', content: VISION_SYSTEM },
      { role: 'user', content: [
        { type: 'text', text: (hint ? `Farmer says the crop is: ${hint}. ` : '') + (kind === 'drone-closeup' ? 'This photo was taken by a drone close to the crop. Assess it.' : 'Assess this photo.') },
        { type: 'image_url', image_url: { url: image } },
      ] },
    ],
  }));
  const v = parseJSON(visionRaw);
  if (!v) throw new HttpError(502, 'The vision model returned an answer we could not read. Try a clearer photo.');
  const assessment = {
    is_plant: v.is_plant !== false,
    crop: v.crop ? cleanStr(v.crop, 40) : null,
    image_quality: ['good', 'fair', 'poor'].includes(v.image_quality) ? v.image_quality : 'fair',
    observations: cleanList(v.observations, 6, 160),
    candidates: (Array.isArray(v.candidates) ? v.candidates : []).slice(0, 3).map((c) => ({
      name: cleanStr(c?.name, 80), type: cleanStr(c?.type, 40), confidence: clamp01(c?.confidence),
    })).filter((c) => c.name).sort((a, b) => b.confidence - a.confidence),
    urgent: Boolean(v.urgent),
  };
  const models = { vision: CFG.visionModel, text: CFG.textModel };
  if (!assessment.is_plant || !assessment.candidates.length) {
    return res.json({ ok: true, not_plant: true, assessment, models, usage: await usageFor(user) });
  }
  const adviceRaw = await withQuota(user, 'text', () => mistralChat({
    model: CFG.textModel, json: true, temperature: 0.3, maxTokens: 800,
    messages: [{ role: 'system', content: adviceSystem(lang) }, { role: 'user', content: JSON.stringify(assessment) }],
  }));
  const a = parseJSON(adviceRaw) || {};
  const advice = {
    summary: cleanStr(a.summary, 400),
    severity: ['low', 'moderate', 'high', 'unknown'].includes(a.severity) ? a.severity : 'unknown',
    steps: cleanList(a.steps, 6, 300),
    when_to_get_help: cleanStr(a.when_to_get_help, 300),
  };
  await saveHistory(user, { kind, title: `${assessment.candidates[0].name}${assessment.crop ? ` (${assessment.crop})` : ''}`, summary: advice.summary, detail: { assessment, advice }, fieldId });
  res.json({ ok: true, assessment, advice, language: lang, models, usage: await usageFor(user) });
}));

/* ---------- drone imagery: per-zone analysis, then one summary ---------- */
const LAND = ['crop canopy', 'bare soil', 'weeds', 'trees or shrubs', 'water', 'buildings or roads', 'mixed', 'unclear'];
const COND = ['healthy', 'patchy yellowing', 'wilting or water stress', 'possible pest or disease pattern', 'lodging or storm damage', 'bare patches', 'weed pressure', 'unclear'];

const TILE_SYSTEM = `You analyse one zone of an aerial (drone) photo of a farm field in Zambia. At this scale individual insects and leaf spots are usually NOT visible, so describe only canopy and ground patterns you can actually see. Respond with JSON only:
{"land_cover": ${JSON.stringify(LAND.join('|'))}, "condition": ${JSON.stringify(COND.join('|'))}, "severity": integer 0 to 3 (0 none, 1 mild, 2 moderate, 3 severe), "note": one short factual sentence about what you see, "confidence": number between 0 and 1, "low_quality": boolean (true if blurry, very dark, glare or mostly shadow)}
Rules: use "healthy" with severity 0 when the canopy looks even and green for its growth stage. Use "unclear" when you cannot tell. Do not name a specific pest or disease; "possible pest or disease pattern" only means an irregular pattern worth checking on foot. Do not invent details.`;

function cleanTile(t) {
  let condition = COND.includes(t?.condition) ? t.condition : 'unclear';
  let severity = Math.max(0, Math.min(3, Math.round(Number(t?.severity) || 0)));
  if (condition === 'healthy') severity = 0;
  return {
    land_cover: LAND.includes(t?.land_cover) ? t.land_cover : 'unclear',
    condition, severity,
    note: cleanStr(t?.note, 160),
    confidence: clamp01(t?.confidence),
    low_quality: Boolean(t?.low_quality),
  };
}

app.post('/api/drone/tile', requireAuth, aiIpLimit, h(async (req, res) => {
  const { image, altitudeM = null, crop = '' } = req.body || {};
  checkImage(image);
  const alt = Number.isFinite(Number(altitudeM)) && altitudeM !== null ? Math.max(1, Math.min(500, Math.round(Number(altitudeM)))) : null;
  const ctx = `${alt ? `Flown about ${alt} m above the crop. ` : ''}${cleanStr(crop, 40) ? `Crop is probably ${cleanStr(crop, 40)}. ` : ''}Analyse this zone.`;
  const raw = await withQuota(req.user, 'vision', () => mistralChat({
    model: CFG.visionModel, json: true, temperature: 0.1, maxTokens: 350,
    messages: [{ role: 'system', content: TILE_SYSTEM }, { role: 'user', content: [{ type: 'text', text: ctx }, { type: 'image_url', image_url: { url: image } }] }],
  }));
  const parsed = parseJSON(raw);
  if (!parsed) throw new HttpError(502, 'The vision model returned an answer we could not read.');
  res.json({ ok: true, tile: cleanTile(parsed), usage: await usageFor(req.user) });
}));

const summarySystem = (lang) => `You help a smallholder farmer in Zambia plan foot scouting after a drone flight. You receive JSON listing zones of a field or moments of a video that an AI flagged, with conditions and severity. Write in ${LANG_NAME[lang] || 'English'}, in plain simple words. Respond with JSON only:
{"overview": two sentences on what was flagged, "priority_zones": [{"zone": a zone label exactly as given, "what_to_check": one short sentence on what to look for on the ground}], "scouting_plan": [3 to 5 short imperative steps], "limitations": one sentence}
Rules: only mention zones present in the input. Aerial images can flag patterns but cannot name a pest, disease or nutrient problem; say that ground checks are needed. Never give pesticide doses or mixing rates; for chemical control refer the farmer to an agricultural extension officer for a registered product.`;

app.post('/api/drone/summary', requireAuth, aiIpLimit, h(async (req, res) => {
  const { mode = 'grid', rows, cols, items, crop = '', altitudeM = null, lang = 'en', fieldId = null } = req.body || {};
  if (!LANG_NAME[lang]) throw new HttpError(400, 'Unsupported language.');
  if (!['grid', 'video'].includes(mode)) throw new HttpError(400, 'Unknown mode.');
  if (!Array.isArray(items) || !items.length || items.length > 36) throw new HttpError(400, 'Send between 1 and 36 analysed zones.');
  let R = 0, C = 0;
  if (mode === 'grid') {
    R = Number(rows); C = Number(cols);
    if (!Number.isInteger(R) || !Number.isInteger(C) || R < 1 || C < 1 || R > 6 || C > 6) throw new HttpError(400, 'rows and cols must be whole numbers from 1 to 6.');
  }
  const seen = new Set();
  const zones = items.map((it) => {
    let label;
    if (mode === 'grid') {
      const r = Number(it?.r), c = Number(it?.c);
      if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= R || c >= C) throw new HttpError(400, 'A zone is outside the grid.');
      label = `${String.fromCharCode(65 + c)}${r + 1}`;
    } else {
      const t = Number(it?.t);
      if (!Number.isFinite(t) || t < 0 || t > 86_400) throw new HttpError(400, 'A frame time is invalid.');
      label = `${t.toFixed(1)}s`;
    }
    if (seen.has(label)) throw new HttpError(400, 'Duplicate zone.');
    seen.add(label);
    return { zone: label, ...cleanTile(it) };
  });
  const flagged = zones.filter((z) => z.severity >= 1).sort((a, b) => b.severity - a.severity);
  const counts = { total: zones.length, flagged: flagged.length, severe: zones.filter((z) => z.severity === 3).length, unclear: zones.filter((z) => z.condition === 'unclear' || z.low_quality).length };
  const alt = Number.isFinite(Number(altitudeM)) && altitudeM !== null ? Math.round(Number(altitudeM)) : null;

  const raw = await withQuota(req.user, 'text', () => mistralChat({
    model: CFG.textModel, json: true, temperature: 0.3, maxTokens: 800,
    messages: [{ role: 'system', content: summarySystem(lang) }, { role: 'user', content: JSON.stringify({ mode, crop: cleanStr(crop, 40) || null, altitude_m: alt, counts, flagged: flagged.slice(0, 12).map((z) => ({ zone: z.zone, condition: z.condition, severity: z.severity, note: z.note })) }) }],
  }));
  const s = parseJSON(raw) || {};
  const okZones = new Set(flagged.map((z) => z.zone));
  const summary = {
    overview: cleanStr(s.overview, 500),
    priority_zones: (Array.isArray(s.priority_zones) ? s.priority_zones : []).filter((p) => okZones.has(p?.zone)).slice(0, 8).map((p) => ({ zone: p.zone, what_to_check: cleanStr(p.what_to_check, 240) })),
    scouting_plan: cleanList(s.scouting_plan, 5, 260),
    limitations: cleanStr(s.limitations, 300),
  };
  const kind = mode === 'video' ? 'drone-video' : 'drone-overview';
  const title = `${kind === 'drone-video' ? 'Drone video' : 'Drone field overview'}: ${counts.flagged} of ${counts.total} ${mode === 'video' ? 'frames' : 'zones'} flagged`;
  const historyId = await saveHistory(req.user, { kind, title, summary: summary.overview, detail: { counts, flagged: flagged.slice(0, 12), summary }, fieldId });
  res.json({ ok: true, summary, counts, zones, historyId, models: { vision: CFG.visionModel, text: CFG.textModel }, usage: await usageFor(req.user) });
}));

/* ---------- multilingual assistant ---------- */
app.post('/api/chat', requireAuth, aiIpLimit, h(async (req, res) => {
  const { lang = 'en', messages } = req.body || {};
  if (!LANG_NAME[lang]) throw new HttpError(400, 'Unsupported language.');
  if (!Array.isArray(messages) || !messages.length) throw new HttpError(400, 'messages is required.');
  const hist = messages.slice(-8).map((m) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: cleanStr(m?.content, 800) })).filter((m) => m.content);
  if (!hist.length || hist[hist.length - 1].role !== 'user') throw new HttpError(400, 'The last message must be from the user.');
  const system = `You are Mbewu, a friendly agronomy assistant for smallholder farmers in Zambia. Reply in ${LANG_NAME[lang]}, in plain simple words, in 2 to 5 short sentences, as flowing conversational prose. Stay on farming topics: planting, pests and diseases, soil, fertilizer, water, harvest and storage. Never give pesticide doses or mixing rates; refer the farmer to an agricultural extension officer for registered products. If you are unsure, say so and suggest asking an extension officer. This reply is shown as plain text and can be read aloud, so never use markdown, bullet points, numbered lists, headings or asterisks; if you have more than one point to make, join them into one or two natural sentences instead (for example "you could try maize, groundnuts or sorghum" rather than a list).`;
  const reply = await withQuota(req.user, 'text', () => mistralChat({ model: CFG.textModel, temperature: 0.4, maxTokens: 400, messages: [{ role: 'system', content: system }, ...hist] }));
  res.json({ reply: cleanStr(reply, 1500), lang, model: CFG.textModel, usage: await usageFor(req.user) });
}));

function sendError(res, e) {
  if (res.headersSent) return;
  if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
  console.error('[server]', e);
  res.status(500).json({ error: 'Something went wrong on the server.' });
}

/* ---------- static front end ---------- */
const here = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(here, 'public')));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));
app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'That upload is too large.' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
  console.error('[server]', err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

export { app, CFG };
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  app.listen(CFG.port, () => {
    console.log(`Mbewu running at http://localhost:${CFG.port}`);
    console.log(`AI: ${aiEnabled ? `on (vision ${CFG.visionModel}, text ${CFG.textModel})` : 'off (set MISTRAL_API_KEY)'} | Weather: Open-Meteo | Sign-up: ${CFG.allowSignup ? (CFG.inviteCode ? 'invite code required' : 'open') : 'closed'}`);
  });
}
