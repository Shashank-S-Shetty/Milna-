# Milna — plans before profiles

A dating app where you **meet over a plan, not a swipe**. Built for the eLitmus "Start up founder of a Dating App" assignment.

**Live app:** _paste your Render URL here_
**Demo logins:** `demo.a@milna.app` (woman → men) and `demo.b@milna.app` (man → women), password `Demo@1234`. Both are Bengaluru, and you can also just sign up.
**Founder metrics dashboard:** `/admin` (key is the `ADMIN_KEY` you set).

## The idea in 30 seconds
Swipe apps reward photos, so people either mass-swipe or burn out, and most matches never become meetings. Milna flips the unit of matching from *a person* to *a plan*:

1. A host posts a simple plan in a **public place** ("Filter coffee in Indiranagar, Sat 11am").
2. Others reply to the **plan** in 140 characters. No photos yet.
3. The host picks one reply. Only then do photos and chat open.
4. Both can put down a small **refundable show-up pledge** (₹49). It comes back when you both meet; a ghost forfeits it.

Full product reasoning, monetization, legal and growth notes are in [`SUBMISSION.md`](SUBMISSION.md).

## Run locally
Needs Node 22.13+ (uses the built-in `node:sqlite`; the only npm dependency is Express).
```bash
npm install
npm start            # http://localhost:3000
npm test             # in another terminal, with the server running: end-to-end API tests
```
Environment variables (all optional locally): `PORT`, `SESSION_SECRET`, `ADMIN_KEY`, `DEMO_MODE` (default on; lets testers confirm a meet before the plan time), `DB_PATH`.

## Deploy free on Render
Push to GitHub → Render → New → Blueprint → pick the repo (`render.yaml` is included) → set `ADMIN_KEY`. Free instances sleep after inactivity; open the URL once before sharing it. The SQLite file is ephemeral on the free tier, so demo accounts and demo plans are re-created on every boot.

## What is real and what is simulated (honest list)
| Real | Simulated / stubbed |
|---|---|
| Accounts, scrypt password hashing, signed HttpOnly sessions | **Payments** run in test mode: no money moves. Hook for Razorpay marked in `server.js` |
| Plan feed, matching rules, reply quotas, Plus tier limits | **eLitmus verification** only checks the ID format. Production would verify via OTP to the registered email |
| Chat, photos (shown only after match), report/block, auto-suspend at 3 reports | **Demo profiles** (tagged "Demo") reply automatically so a reviewer can see the whole loop alone |
| Pledge settlement logic (met / dispute / no-show / expiry) | No push notifications or email yet |
| Data export + account deletion (DPDP rights), Privacy/Terms/Safety pages | Policies are drafts, not lawyer-reviewed |
| Founder dashboard with funnel and revenue | |

## Disclosure (third-party / AI)
Code was written with AI assistance (permitted by the brief) and reviewed and tested by me. Dependencies: Express. Fonts: Google Fonts (Fraunces, Inter). No templates or existing apps were copied.

## Layout
```
server.js   API, rules, settlement, demo-profile behaviour
db.js       SQLite schema
seed.js     demo profiles and plans (rebased to "now" so the feed is never empty)
public/     single-page app (vanilla JS), legal pages, admin dashboard, PWA manifest
test.js     end-to-end tests (34 checks)
```
