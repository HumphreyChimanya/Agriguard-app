# Mbewu: accounts, live weather, AI and drone imagery

Node server that serves the Mbewu front end and adds:

- **Accounts:** sign up, sign in, sign out, change password, delete account. Fields, analysis history and daily AI limits are stored per user in SQLite.
- **Weather:** `/api/weather` proxies [Open-Meteo](https://open-meteo.com/) (no key needed), cached for 15 minutes.
- **Leaf photo diagnosis:** a vision model reads the photo, a text model writes advice in English, Swahili, Nyanja or Bemba.
- **Drone imagery:** upload a field photo, a video, or a close-up. Includes a first-use onboarding and flight checklist.
- **Assistant:** `/api/chat` for the multilingual agronomy assistant.
- **Agrodealers:** `/api/dealers` shows participating partners near the farmer, with distance, products, contact actions and OpenStreetMap directions.

Without an account, visitors can still use the sample leaves, the field map, the planner and built-in answers. AI features, drone analysis and saved data need an account. If `MISTRAL_API_KEY` is empty the AI features fall back to demo content.

## Run it

```bash
npm install
cp .env.example .env     # add MISTRAL_API_KEY; consider INVITE_CODE for a pilot
npm start                # http://localhost:3000
npm test                 # 50 backend checks against mock Open-Meteo and Mistral
npm run test:ui          # 26 checks driving the real front end in jsdom
```

Needs **Node 22.13 or newer** (it uses the built-in `node:sqlite`, which Node still marks experimental; the scripts hide that warning). Data lives in `DATA_DIR` (default `./data`). Back that folder up.

Promote a user so they get higher daily limits (extension officer 3x, admin 5x):

```bash
npm run set-role -- someone@example.com extension_officer
```

## Add participating agrodealers

Set `AGRODEALERS_JSON` in `.env` to a JSON array of partners. Each record needs `id`, `name`, `address`, `lat`, `lon`, and may include `phone`, `whatsapp`, `email`, `products`, and `hours`. Use accurate store coordinates and international phone formats. Restart the server after changing the directory. The app shows only these configured partners and links directions through OpenStreetMap.

Do not publish placeholder contacts as real businesses. Confirm each dealer has agreed to participate, has current product availability, and understands that the farmer must follow the product label and local agricultural guidance.

## How the drone feature works

| Mode | What happens | Cost per run |
|---|---|---|
| Field photo | The photo is cut into a 2x2, 3x3 or 4x4 grid on the device. Each zone goes to the vision model, which reports canopy and ground patterns (healthy, patchy yellowing, wilting or water stress, bare patches, weeds, lodging, possible pest or disease pattern) with a severity from 0 to 3. A text model then writes a scouting plan. The result is shown as a colour grid over the photo. | zones + 1 summary |
| Video | The browser picks 4, 6 or 8 frames evenly through the video and analyses them like zones. **The video is never uploaded, only those frames.** | frames + 1 summary |
| Close-up | Treated as a leaf photo and diagnosed like one in Pest and disease. | 1 + 1 |

**What it cannot do:** from 30 m or more the AI cannot see pests or leaf spots. It can only flag areas worth walking to. The app says so in the onboarding, in the prompts and in every result. It does not name a pest or disease from altitude.

**Not built:** live drone feeds or flight control (that needs the drone maker's own SDK), stitching photos into a field map, GPS tagging of findings, and multispectral or NDVI analysis.

## Accounts: what is and is not covered

Done: passwords hashed with scrypt; random session tokens stored only as SHA-256 hashes; HttpOnly, SameSite=Lax cookies (Secure behind HTTPS); a custom-header and Origin check on every state-changing request; login lockout after 5 failures per email and network; identical error for wrong password and unknown email; per-user data isolation; sessions revoked on password change; full data deletion on account delete; large uploads rejected before parsing unless signed in.

**Not done, and you should decide before a public launch:**

- **No email verification or password reset.** There is no email service in this project. A user who forgets their password is locked out unless you reset it by hand. Add an email provider first if you open sign-up publicly.
- **Sign-up reveals whether an email is registered** (it says so on a duplicate). Acceptable without email verification, but know it.
- **Login lockout is in memory** and resets on restart. Fine for one server; use a shared store for several.
- **Use HTTPS.** Put the app behind a TLS-terminating proxy and set `TRUST_PROXY=1` so cookies are marked Secure.
- **Backups and retention.** Decide how long to keep history, and back up `DATA_DIR`.
- **Privacy law.** You are storing names, emails, farm details and AI results. Zambia has a Data Protection Act (2021); check what it requires of you and publish a privacy notice. Photos are sent to Mistral (or your own server if self-hosted). Tell users.

## Models (unchanged)

Mistral deprecated `pixtral-12b-2409` on its hosted API (2 Dec 2025) and names Ministral 3 as the replacement. Defaults: `VISION_MODEL=ministral-14b-2512`, `TEXT_MODEL=ministral-3b-2512`. Confirm the vision model accepts images and that the IDs are current at https://docs.mistral.ai/models. To keep Pixtral-12B, self-host it (for example with vLLM) and set `MISTRAL_BASE_URL`, `VISION_MODEL=mistralai/Pixtral-12B-2409` and `AI_ALLOW_NO_KEY=1`.

## What was and was not tested

Tested: every route and the front end, against local mocks. Not tested: the real Open-Meteo and Mistral services (this environment cannot reach them), real drone files, real video codecs, and real phones. Expect to adjust something on first run, most likely model IDs or the JSON the models return. The tile prompts are the part most worth tuning: run real drone photos of healthy and problem fields and check the flags with an agronomist before anyone relies on them.

## Drone rules

The onboarding tells users to check the rules with the Zambia Civil Aviation Authority. Third-party summaries (from 2021 onwards) say drones generally need registration and approval, work flights may need a licensed pilot, and common limits are 120 m height, line of sight, daylight only and distance from airports, roads and people. These can be out of date. Verify with ZCAA and adjust the onboarding text to match, including whether farm use counts as private or commercial.

## Layout

```
server.js        Express app: accounts, fields, history, weather, diagnose, drone, chat
auth.js          Password hashing, sessions, CSRF guard, login throttling
db.js            SQLite schema
quota.js         Daily limits and refunds
public/index.html  Frontend markup and external asset links
public/css/app.css  Frontend styles and animations
public/js/app.js    Frontend behavior and API integration
scripts/set-role.js  Promote a user
test/            smoke.js (backend), frontend.test.mjs (front end)
```
