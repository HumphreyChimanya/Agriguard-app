// Runs the whole backend against local mocks of Open-Meteo and Mistral, and a real Postgres
// (set DATABASE_URL, e.g. via `docker compose up -d postgres`). No network, no API key needed.
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is required to run the tests, e.g.\n  DATABASE_URL=postgres://postgres:postgres@localhost:5432/mbewu_test npm test\nSee docker-compose.yml for a local Postgres you can start with `docker compose up -d postgres`.');
  process.exit(1);
}
const calls = { weather: 0, mistral: [] };

const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url.startsWith('/v1/forecast')) {
      calls.weather++;
      const t = Array.from({ length: 7 }, (_, i) => `2026-10-${String(1 + i).padStart(2, '0')}`);
      return res.end(JSON.stringify({ latitude: -15.4, longitude: 28.3, timezone: 'Africa/Lusaka',
        daily: { time: t, weather_code: t.map(() => 1), temperature_2m_max: t.map(() => 33), temperature_2m_min: t.map(() => 17), precipitation_sum: t.map(() => 0), et0_fao_evapotranspiration: t.map(() => 5.4) },
        hourly: { soil_moisture_3_to_9cm: Array(24).fill(0.12) } }));
    }
    if (req.url === '/mistral/chat/completions') {
      const j = JSON.parse(body), all = JSON.stringify(j.messages), sys = String(j.messages[0]?.content || '');
      calls.mistral.push({ model: j.model, auth: req.headers.authorization, sys: sys.slice(0, 30) });
      if (all.includes('FAILME')) { res.statusCode = 500; return res.end('{"error":"boom"}'); }
      let content;
      if (sys.includes('aerial (drone) photo')) content = JSON.stringify({ land_cover: 'crop canopy', condition: 'patchy yellowing', severity: 2, note: 'Yellow patch <b>bold</b>', confidence: 0.7, low_quality: false });
      else if (sys.includes('foot scouting')) {
        const flagged = JSON.parse(j.messages[1].content).flagged;
        content = JSON.stringify({ overview: 'Some zones flagged.', priority_zones: [{ zone: flagged[0]?.zone ?? 'A1', what_to_check: 'Walk the patch.' }, { zone: 'Z9', what_to_check: 'invented' }], scouting_plan: ['Walk the flagged zones.', 'Check 20 plants.'], limitations: 'Aerial images cannot name the cause.' });
      } else if (sys.includes('plant-health assistant')) content = JSON.stringify({ is_plant: true, crop: 'Maize', image_quality: 'good', observations: ['Ragged holes'], candidates: [{ name: 'Fall armyworm damage', type: 'insect pest', confidence: 1.7 }, { name: 'Maize streak virus', type: 'viral disease', confidence: 0.2 }], urgent: false });
      else if (sys.includes('advise smallholder')) content = JSON.stringify({ summary: 'Likely armyworm.', severity: 'moderate', steps: ['Scout 50 plants.', 'Crush egg masses.'], when_to_get_help: 'If damage spreads.' });
      else content = 'Plant after the rains are steady.';
      return res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    }
    res.statusCode = 404; res.end('{}');
  });
});
await new Promise((r) => mock.listen(0, r));
const mp = mock.address().port;
Object.assign(process.env, {
  WEATHER_BASE_URL: `http://127.0.0.1:${mp}/v1`, MISTRAL_BASE_URL: `http://127.0.0.1:${mp}/mistral`,
  MISTRAL_API_KEY: 'test-key', VISION_MODEL: 'vision-x', TEXT_MODEL: 'text-y', DAILY_VISION_LIMIT: '12', DAILY_TEXT_LIMIT: '10',
});

const { app } = await import('../server.js');
const { db } = await import('../db.js');
// Schema already exists (db.js creates it); start every run from a clean slate so fixed
// test emails below never collide with leftovers from a previous run.
await db.prepare('TRUNCATE users, sessions, fields, diagnoses, usage RESTART IDENTITY CASCADE').run();
const srv = app.listen(0);
await new Promise((r) => srv.on('listening', r));
const base = `http://127.0.0.1:${srv.address().port}`;

function client() {
  let cookie = '';
  const call = async (method, p, body, extra = {}) => {
    const headers = { 'X-Requested-With': 'mbewu', ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...extra };
    const r = await fetch(base + p, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.getSetCookie?.() || [];
    for (const c of sc) { const kv = c.split(';')[0]; if (kv.startsWith('mbewu_sid=')) cookie = kv.endsWith('=') ? '' : kv; }
    return { status: r.status, json: await r.json().catch(() => ({})), setCookie: sc, cookie: () => cookie };
  };
  return { get: (p) => call('GET', p), post: (p, b, x) => call('POST', p, b ?? {}, x), patch: (p, b) => call('PATCH', p, b), del: (p, b) => call('DELETE', p, b ?? {}), raw: call };
}
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
let n = 0; const ok = (m) => console.log(`ok ${++n} - ${m}`);
const signup = (c, email, extra = {}) => c.post('/api/auth/signup', { name: 'Test Farmer', email, password: 'correct horse 42', lang: 'en', ...extra });

/* --- public --- */
const anon = client();
let r = await anon.get('/api/health');
assert.equal(r.status, 200); assert.equal(r.json.signup.open, true); assert.equal(r.json.signup.inviteRequired, false); ok('health reports sign-up status');
r = await anon.get('/api/weather?lat=-15.39&lon=28.32');
assert.equal(r.status, 200); assert.equal(r.json.days.length, 7); assert.equal(r.json.soilMoisturePct, 12); ok('weather works without an account');
r = await anon.get('/api/dealers?lat=-15.4167&lon=28.2833&radiusKm=100');
assert.equal(r.status, 200); assert.ok(r.json.dealers.length >= 3); assert.ok(r.json.dealers[0].distanceKm <= r.json.dealers[1].distanceKm); assert.match(r.json.dealers[0].directionsUrl, /openstreetmap\.org/); ok('nearby agrodealers return sorted distances and directions');
r = await anon.get('/api/auth/me'); assert.equal(r.json.user, null); ok('me is null when signed out');

/* --- auth gate and CSRF --- */
r = await anon.post('/api/diagnose', { image: PNG }); assert.equal(r.status, 401); ok('diagnose needs sign-in');
r = await anon.post('/api/chat', { lang: 'en', messages: [{ role: 'user', content: 'hi' }] }); assert.equal(r.status, 401); ok('chat needs sign-in');
const huge = await fetch(base + '/api/diagnose', { method: 'POST', headers: { 'X-Requested-With': 'mbewu', 'Content-Type': 'application/json' }, body: JSON.stringify({ image: 'data:image/png;base64,' + 'A'.repeat(7_000_000) }) });
assert.equal(huge.status, 401); ok('large unauthenticated body is rejected before parsing');
r = await anon.raw('POST', '/api/auth/login', { email: 'a@b.co', password: 'x' }, { 'X-Requested-With': '' }); assert.equal(r.status, 403); ok('POST without custom header is blocked (CSRF)');
r = await anon.raw('POST', '/api/auth/login', { email: 'a@b.co', password: 'x' }, { Origin: 'https://evil.example' }); assert.equal(r.status, 403); ok('cross-site Origin is blocked (CSRF)');

/* --- signup and login --- */
const ana = client();
r = await signup(ana, 'not-an-email'); assert.equal(r.status, 400); ok('signup rejects bad email');
r = await ana.post('/api/auth/signup', { name: 'A', email: 'ana@farm.zm', password: 'short' }); assert.equal(r.status, 400); ok('signup rejects short password');
r = await ana.post('/api/auth/signup', { name: 'A', email: 'ana@farm.zm', password: 'password' }); assert.equal(r.status, 400); ok('signup rejects common password');
r = await signup(ana, 'Ana@Farm.zm', { name: 'Ana Mwansa', lang: 'bem', farmName: 'Kafue plot' });
assert.equal(r.status, 201); assert.equal(r.json.user.email, 'ana@farm.zm'); assert.equal(r.json.user.lang, 'bem'); assert.equal(r.json.user.role, 'farmer'); assert.equal(r.json.user.droneOnboarded, false);
assert.ok(!('pass_hash' in r.json.user) && !JSON.stringify(r.json).includes('scrypt'));
assert.match(r.setCookie[0], /HttpOnly/i); assert.match(r.setCookie[0], /SameSite=Lax/i); ok('signup creates account, lowercases email, sets HttpOnly SameSite cookie, leaks no hash');
assert.match((await db.prepare('SELECT pass_hash FROM users WHERE email=?').get('ana@farm.zm')).pass_hash, /^scrypt\$/); ok('password is stored as a scrypt hash');
r = await signup(client(), 'ANA@farm.zm'); assert.equal(r.status, 409); ok('duplicate email is refused (case-insensitive)');
r = await ana.get('/api/auth/me'); assert.equal(r.json.user.name, 'Ana Mwansa'); assert.equal(r.json.usage.vision.limit, 12); ok('me returns the user and daily limits');

const ana2 = client();
r = await ana2.post('/api/auth/login', { email: 'ana@farm.zm', password: 'wrong password' }); assert.equal(r.status, 401); assert.equal(r.json.error, 'Email or password is not correct.');
r = await ana2.post('/api/auth/login', { email: 'nobody@farm.zm', password: 'wrong password' }); assert.equal(r.json.error, 'Email or password is not correct.'); ok('wrong password and unknown email give the same message');
r = await ana2.post('/api/auth/login', { email: 'ana@farm.zm', password: 'correct horse 42' }); assert.equal(r.status, 200); ok('login works');
await signup(client(), 'lockme@farm.zm');
const lock = client();
for (let i = 0; i < 5; i++) await lock.post('/api/auth/login', { email: 'lockme@farm.zm', password: 'nope nope nope' + i });
r = await lock.post('/api/auth/login', { email: 'lockme@farm.zm', password: 'correct horse 42' }); assert.equal(r.status, 429); ok('5 failed logins lock that email from that network, even for the right password');

/* --- leaf diagnosis --- */
r = await ana.post('/api/diagnose', { image: PNG, lang: 'sw', source: 'drone' });
assert.equal(r.status, 200); assert.equal(r.json.assessment.candidates[0].confidence, 1); assert.equal(r.json.advice.steps.length, 2);
assert.equal(r.json.usage.vision.used, 1); assert.equal(r.json.usage.text.used, 1); ok('diagnose runs both models and counts usage');
r = await ana.post('/api/diagnose', { image: 'https://evil.example/x.png' }); assert.equal(r.status, 400); ok('diagnose rejects non data-URL images');
r = await ana.get('/api/history'); assert.equal(r.json.items.length, 1); assert.equal(r.json.items[0].kind, 'drone-closeup'); ok('diagnosis is saved to history');

/* --- drone overview --- */
r = await ana.post('/api/drone/tile', { image: PNG, altitudeM: 40, crop: 'Maize' });
assert.equal(r.status, 200); assert.equal(r.json.tile.condition, 'patchy yellowing'); assert.equal(r.json.tile.severity, 2); assert.equal(r.json.usage.vision.used, 2); ok('drone tile analysed and sanitised');
const grid = (rows, cols, sev = [2, 0]) => Array.from({ length: rows * cols }, (_, i) => ({ r: Math.floor(i / cols), c: i % cols, land_cover: 'crop canopy', condition: i % 2 ? 'healthy' : 'bare patches', severity: i % 2 ? sev[1] : sev[0], note: 'x', confidence: 0.6, low_quality: false }));
r = await ana.post('/api/drone/summary', { mode: 'grid', rows: 3, cols: 3, items: grid(3, 3), crop: 'Maize', altitudeM: 40, lang: 'en' });
assert.equal(r.status, 200); assert.equal(r.json.counts.total, 9); assert.equal(r.json.counts.flagged, 5);
assert.ok(r.json.summary.priority_zones.every((p) => p.zone !== 'Z9')); assert.equal(r.json.summary.priority_zones.length, 1); ok('drone summary counts zones and drops zones the model invented');
assert.equal(r.json.zones[0].zone, 'A1'); assert.equal(r.json.zones[4].zone, 'B2'); ok('zones are labelled A1.. from row and column');
r = await ana.post('/api/drone/summary', { mode: 'grid', rows: 2, cols: 2, items: [{ r: 5, c: 0 }] }); assert.equal(r.status, 400); ok('summary rejects a zone outside the grid');
r = await ana.post('/api/drone/summary', { mode: 'grid', rows: 2, cols: 2, items: [{ r: 0, c: 0 }, { r: 0, c: 0 }] }); assert.equal(r.status, 400); ok('summary rejects duplicate zones');
r = await ana.post('/api/drone/summary', { mode: 'grid', rows: 2, cols: 2, items: Array(37).fill({ r: 0, c: 0 }) }); assert.equal(r.status, 400); ok('summary rejects too many zones');
r = await ana.post('/api/drone/summary', { mode: 'video', items: [{ t: 3.04, condition: 'wilting or water stress', severity: 3, note: 'Wilting', confidence: 0.8 }, { t: 9.5, condition: 'healthy', severity: 0 }], lang: 'en' });
assert.equal(r.status, 200); assert.equal(r.json.zones[0].zone, '3.0s'); assert.equal(r.json.counts.flagged, 1); ok('video mode labels frames by time');
r = await ana.get('/api/history'); assert.equal(r.json.items.length, 3); assert.match(r.json.items[0].title, /Drone video/); ok('drone runs are saved to history');

/* --- fields and isolation --- */
r = await ana.post('/api/fields', { name: 'Ridge block', crop: 'Groundnut', ha: 3.8, erosion: 18.5 }); assert.equal(r.status, 201); const fid = r.json.field.id; ok('field created');
r = await ana.post('/api/fields', { name: '', crop: 'Maize', ha: 2 }); assert.equal(r.status, 400); ok('field validation');
const ben = client(); await signup(ben, 'ben@farm.zm', { name: 'Ben' });
r = await ben.get('/api/fields'); assert.equal(r.json.fields.length, 0); ok("another user cannot see Ana's fields");
r = await ben.del('/api/fields/' + fid); assert.equal(r.status, 404); ok("another user cannot delete Ana's field");
r = await ben.get('/api/history'); assert.equal(r.json.items.length, 0); ok("another user cannot see Ana's history");
r = await ana.post('/api/drone/summary', { mode: 'grid', rows: 2, cols: 2, items: grid(2, 2), lang: 'en', fieldId: fid }); assert.equal(r.status, 200);
r = await ana.get('/api/history'); assert.equal(r.json.items[0].fieldName, 'Ridge block'); ok('analysis can be attached to a field');

/* --- quota and refunds --- */
const cat = client(); await signup(cat, 'cat@farm.zm', { name: 'Cat' });
r = await cat.post('/api/drone/tile', { image: PNG, crop: 'FAILME' }); assert.equal(r.status, 502);
r = await cat.get('/api/auth/me'); assert.equal(r.json.usage.vision.used, 0); ok('a failed model call is refunded');
for (let i = 0; i < 12; i++) { r = await cat.post('/api/drone/tile', { image: PNG }); assert.equal(r.status, 200); }
r = await cat.post('/api/drone/tile', { image: PNG }); assert.equal(r.status, 429); assert.match(r.json.error, /limit/); ok('13th vision call hits the daily limit of 12');
await db.prepare("UPDATE users SET role='extension_officer' WHERE email='cat@farm.zm'").run();
r = await cat.post('/api/drone/tile', { image: PNG }); assert.equal(r.status, 200); ok('extension officers get a higher limit');

/* --- account management --- */
r = await ana.patch('/api/account', { droneOnboarded: true, farmName: 'New name', lang: 'sw' }); assert.equal(r.json.user.droneOnboarded, true); assert.equal(r.json.user.lang, 'sw'); ok('profile and onboarding flag update');
r = await ana.patch('/api/account', { lang: 'xx' }); assert.equal(r.status, 400); ok('profile rejects unknown language');
r = await ana.post('/api/account/password', { current: 'wrong', next: 'brand new pass 77' }); assert.equal(r.status, 403); ok('password change needs the current password');
r = await ana.post('/api/account/password', { current: 'correct horse 42', next: 'brand new pass 77' }); assert.equal(r.status, 200); ok('password changed');
r = await ana2.get('/api/auth/me'); assert.equal(r.json.user, null); ok('changing password signs out other devices');
r = await ana.get('/api/auth/me'); assert.equal(r.json.user.email, 'ana@farm.zm'); ok('current device stays signed in');
const again = client(); r = await again.post('/api/auth/login', { email: 'ana@farm.zm', password: 'correct horse 42' }); assert.equal(r.status, 401);
r = await again.post('/api/auth/login', { email: 'ana@farm.zm', password: 'brand new pass 77' }); assert.equal(r.status, 200); ok('old password stops working, new one works');
r = await again.post('/api/auth/logout'); assert.equal(r.status, 200); r = await again.get('/api/auth/me'); assert.equal(r.json.user, null); ok('logout ends the session');
r = await ana.del('/api/account', { password: 'wrong' }); assert.equal(r.status, 403);
const uid = (await db.prepare('SELECT id FROM users WHERE email=?').get('ana@farm.zm')).id;
r = await ana.del('/api/account', { password: 'brand new pass 77' }); assert.equal(r.status, 200);
for (const t of ['users', 'sessions', 'fields', 'diagnoses', 'usage']) {
  const col = t === 'users' ? 'id' : 'user_id';
  assert.equal(Number((await db.prepare(`SELECT COUNT(*) c FROM ${t} WHERE ${col}=?`).get(uid)).c), 0);
}
ok('deleting an account removes the user, sessions, fields, history and usage');
r = await ana.get('/api/auth/me'); assert.equal(r.json.user, null); ok('deleted account is signed out');

r = await fetch(base + '/'); assert.ok(r.headers.get('content-security-policy').includes("connect-src 'self'")); assert.equal(r.headers.get('x-powered-by'), null); ok('CSP set, x-powered-by hidden');

/* --- invite code (separate process because it is read at start-up) --- */
srv.close();
const child = spawn(process.execPath, ['server.js'], { cwd: path.resolve(import.meta.dirname, '..'), env: { ...process.env, PORT: '38217', INVITE_CODE: 'maize2026' }, stdio: 'ignore' });
await new Promise((res) => setTimeout(res, 1500));
const inv = async (code) => (await fetch('http://127.0.0.1:38217/api/auth/signup', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'mbewu' }, body: JSON.stringify({ name: 'Dee', email: `dee${code}@farm.zm`, password: 'correct horse 42', inviteCode: code }) })).status;
assert.equal(await inv('wrong'), 403); assert.equal(await inv('maize2026'), 201); child.kill(); ok('invite code is required when set');

mock.close();
console.log(`\n${n} checks passed`);
process.exit(0);
