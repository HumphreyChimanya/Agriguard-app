# AGRIGUARD: accounts, live weather, AI and drone imagery

Node server that serves the Mbewu front end and adds:

- **Accounts:** sign up, sign in, sign out, change password, delete account. Fields, analysis history and daily AI limits are stored per user in Postgres.
- **Weather:** `/api/weather` proxies [Open-Meteo](https://open-meteo.com/) (no key needed), cached for 15 minutes.
- **Leaf photo diagnosis:** a vision model reads the photo, a text model writes advice in English, Swahili, Nyanja or Bemba.
- **Drone imagery:** upload a field photo, a video, or a close-up. Includes a first-use onboarding and flight checklist.
- **Assistant:** `/api/chat` for the multilingual agronomy assistant.
- **Agrodealers:** `/api/dealers` shows participating partners near the farmer, with distance, products, contact actions and OpenStreetMap directions.

Without an account, visitors can still use the sample leaves, the field map, the planner and built-in answers. AI features, drone analysis and saved data need an account. If `MISTRAL_API_KEY` is empty the AI features fall back to demo content.

## Run it

```bash
npm install
cp .env.example .env         # add MISTRAL_API_KEY; consider INVITE_CODE for a pilot
docker compose up -d postgres  # local Postgres on :5432 (see docker-compose.yml)
npm start                    # http://localhost:3000
npm test                     # 51 backend checks against mock Open-Meteo and Mistral
npm run test:ui              # 26 checks driving the real front end in jsdom
```

Needs **Node 22.13 or newer** and a reachable **Postgres** via `DATABASE_URL` (see `.env.example`; `docker compose up -d postgres` gives you one). The tests need `DATABASE_URL` too and truncate all tables at the start of each run, so point it at a disposable database, not one with real data.

Promote a user so they get higher daily limits (extension officer 3x, admin 5x):

```bash
npm run set-role -- someone@example.com extension_officer
```

## Run it with Docker

```bash
docker compose up --build        # Postgres + the app, http://localhost:3000
```

This builds the app from the `Dockerfile` (Node's built-in `node:sqlite` is gone now, so there's no native build step) and runs it alongside a `postgres:16-alpine` container, with `.env` loaded into the app container (`docker-compose.yml` overrides `DATABASE_URL` to point at the `postgres` service). To run just the image against a database elsewhere:

```bash
docker build -t mbewu .
docker run -p 3000:3000 --env-file .env -e DATABASE_URL=postgres://... mbewu
```

## Deploy to Heroku

Heroku dynos have an **ephemeral filesystem** - nothing written to local disk survives a restart (dynos restart at least once a day). That's why this app's accounts, fields and history live in Postgres, not a local file.

```bash
heroku create your-app-name
heroku stack:set container                        # use heroku.yml + the Dockerfile to build
heroku addons:create heroku-postgresql:essential-0 # sets DATABASE_URL for you
heroku config:set MISTRAL_API_KEY=... TRUST_PROXY=1 ALLOW_SIGNUP=1
# optional: INVITE_CODE, AGRODEALERS_JSON, DAILY_VISION_LIMIT, DAILY_TEXT_LIMIT, MAP_TILE_URL, ...
git push heroku main
heroku run npm run set-role -- you@example.com admin   # first admin account
```

`heroku.yml` tells Heroku to build `Dockerfile` and run `node server.js`. `TRUST_PROXY=1` is required behind Heroku's router so session cookies get marked `Secure` and rate limits see the real client IP (see `.env.example`). Heroku Postgres already requires TLS; `db.js` turns SSL on automatically when it detects Heroku's `DYNO` variable, which every dyno has. Running the same Docker image locally (even with `NODE_ENV=production`, which the `Dockerfile` sets) talks to Postgres without SSL unless you set `PGSSLMODE=require` yourself.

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

**Geotagging:** if the uploaded photo carries GPS EXIF data (most drones write this; it's read entirely in the browser, never sent to the server), field photo and close-up results show a real map of the field's location, with each zone colour-coded by condition (healthy, patchy yellowing, wilting, pest/disease pattern, etc. - see the legend shown with every result). Per-zone positions on that map are an estimate from the photo's GPS point, the flight height you select and an assumed ~70° camera angle of view, not a survey - treat them as approximate. Without a flight height, only the single capture point is shown. Without GPS data in the photo at all (many phones and privacy-conscious drones omit it), results still work, just without a map. Video frames never carry location data, so video mode has no map.

**Not built:** live drone feeds or flight control (that needs the drone maker's own SDK), stitching photos into a field map, and multispectral or NDVI analysis.

## Accounts: what is and is not covered

Done: passwords hashed with scrypt; random session tokens stored only as SHA-256 hashes; HttpOnly, SameSite=Lax cookies (Secure behind HTTPS); a custom-header and Origin check on every state-changing request; login lockout after 5 failures per email and network; identical error for wrong password and unknown email; per-user data isolation; sessions revoked on password change; full data deletion on account delete; large uploads rejected before parsing unless signed in.

**Not done, and you should decide before a public launch:**

- **No email verification or password reset.** There is no email service in this project. A user who forgets their password is locked out unless you reset it by hand. Add an email provider first if you open sign-up publicly.
- **Sign-up reveals whether an email is registered** (it says so on a duplicate). Acceptable without email verification, but know it.
- **Login lockout is in memory** and resets on restart, and is per-dyno. Fine for one Heroku dyno; scaling to several means a locked-out attacker can just get routed to a fresh dyno. Use a shared store (e.g. Redis) if you scale web beyond 1.
- **Use HTTPS.** Put the app behind a TLS-terminating proxy and set `TRUST_PROXY=1` so cookies are marked Secure. Heroku's router already terminates TLS for you.
- **Backups and retention.** Decide how long to keep history, and back up the Postgres database (`heroku pg:backups:schedule` on Heroku).
- **Privacy law.** You are storing names, emails, farm details and AI results. Zambia has a Data Protection Act (2021); check what it requires of you and publish a privacy notice. Photos are sent to Mistral (or your own server if self-hosted). Tell users.

## Models (unchanged)

Mistral deprecated `pixtral-12b-2409` on its hosted API (2 Dec 2025) and names Ministral 3 as the replacement. Defaults: `VISION_MODEL=ministral-14b-2512`, `TEXT_MODEL=ministral-3b-2512`. Confirm the vision model accepts images and that the IDs are current at https://docs.mistral.ai/models. To keep Pixtral-12B, self-host it (for example with vLLM) and set `MISTRAL_BASE_URL`, `VISION_MODEL=mistralai/Pixtral-12B-2409` and `AI_ALLOW_NO_KEY=1`.

## What was and was not tested

Tested: every route and the front end, against local mocks, and the Postgres schema/queries (schema creation, unique-email conflicts, cascading deletes, the atomic quota increment, `ON CONFLICT`) against an in-memory Postgres-compatible engine. **Not tested in this environment: `npm test` / `npm run test:ui` against a real Postgres server** - the sandbox this was built in has no Docker or Postgres installed, so run both yourself (`docker compose up -d postgres` then `npm test`) before deploying. Also not tested: the real Open-Meteo and Mistral services, real drone files, real video codecs, real phones, and the Docker image itself (no Docker available to build it here - `docker compose up --build` is the first real build it will see). Expect to adjust something on first run, most likely model IDs or the JSON the models return. The tile prompts are the part most worth tuning: run real drone photos of healthy and problem fields and check the flags with an agronomist before anyone relies on them.

## Drone rules

The onboarding tells users to check the rules with the Zambia Civil Aviation Authority. Third-party summaries (from 2021 onwards) say drones generally need registration and approval, work flights may need a licensed pilot, and common limits are 120 m height, line of sight, daylight only and distance from airports, roads and people. These can be out of date. Verify with ZCAA and adjust the onboarding text to match, including whether farm use counts as private or commercial.

## Layout

```
server.js        Express app: accounts, fields, history, weather, diagnose, drone, chat
auth.js          Password hashing, sessions, CSRF guard, login throttling
db.js            Postgres schema and connection pool
quota.js         Daily limits and refunds
public/index.html  Frontend markup and external asset links
public/css/app.css  Frontend styles and animations
public/js/app.js    Frontend behavior and API integration
scripts/set-role.js  Promote a user
test/            smoke.js (backend), frontend.test.mjs (front end) - both need DATABASE_URL
Dockerfile, .dockerignore, docker-compose.yml  Container image and local Postgres for dev
heroku.yml        Tells Heroku to build the Dockerfile and run the app (needs `heroku stack:set container`)
```
