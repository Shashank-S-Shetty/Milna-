# Milna — submission notes

*The brief says reasoning matters more than features, so this is the reasoning. Sections 8–9 are copy-paste answers for the Google Form.*

## 1. The problem I chose
Swipe apps optimise for **matches**, but nobody's goal is a match. It is a first meeting that goes well. Three frictions sit between the two, and the big apps are structurally bad at them:

1. **Photo-first discovery** rewards looks, trains mass-swiping, and makes people feel judged before they have said a word.
2. **Matches that never become meetings.** The conversation fizzles, one person ghosts, and the effort was wasted.
3. **Safety anxiety**, especially for women meeting strangers, which makes people avoid meeting at all.

eLitmus's users are mostly early-career graduates, often new to a big city, price-sensitive and mobile-only. For them the expensive thing is not a subscription; it is the loneliness of a new city and the awkwardness of "so… what do we talk about?". A plan gives the first meeting a built-in topic and an exit.

## 2. The product: plans before profiles
A **plan** (activity + public place + time) replaces the profile as the unit of matching.

| Decision | Why | Trade-off I accepted |
|---|---|---|
| Replies go to a plan, in 140 characters | Forces effort and specificity; "what would you bring?" beats "hey" | Fewer total interactions per user. I want fewer, better ones |
| Photos hidden until match | Reduces lookism; protects privacy; first impression is words + shared interest | Some users want photos first. Acceptable; it is the point of difference |
| Host picks **one** reply | Scarcity makes the choice meaningful and keeps volume manageable | Hosts can only be matched once per plan |
| Public venue types only | Safety by design, not by policy | Cannot host at home. By intent |
| Weekly reply cap (3 free) | Anti-spam, anti-swipe habit, and the natural upgrade lever | Might frustrate eager users; Plus and referrals relieve it |
| Optional ₹49 **show-up pledge** | Attacks the #2 friction (flaking) with a small financial commitment signal | Creates payment complexity; see section 4 |
| Shared-interest highlighting, same-city only | Better first-conversation odds; real plans need real proximity | Needs density per city, hence a city-by-city launch |

## 3. How I would get users (and the cold-start problem)
Dating apps die on density. A plan is useless if nobody in the same city can reply.
- **Launch one city (Bengaluru), one cluster at a time**, rather than thin national coverage. Measure *plans with ≥1 reply within 24h* as the density signal.
- **eLitmus channel, done with consent.** The eLitmus candidate database was collected for hiring. Using it to market a dating product is a *purpose-limitation* issue under India's DPDP Act. So: no cold messaging of that database. Instead an **opt-in** banner or checkbox on the candidate dashboard, plus a "Verified via eLitmus" badge for those who choose to link their ID. I would also flag to leadership that a dating product may need a **separate brand** from a hiring platform, to protect both trust relationships. The prototype is branded Milna for this reason.
- **Referral loop built in:** each friend who joins with your link gives you +2 replies. It pays in the exact scarce resource heavy users want.
- **Venue partnerships** (cafés, bookstores, board-game places) as a low-cost offline channel: "Milna spot" tables and QR codes, later sponsored plans.

## 4. Revenue
1. **Milna Plus, ₹199/month:** 20 replies/week and up to 3 open plans (free: 3 and 1). The cap sits on a *scarcity of attention*, not on safety or basic function.
2. **Show-up pledge:** refundable by design, so it is a trust mechanism, not a revenue line. The honest part: a forfeited pledge becomes platform revenue, which creates an incentive for the platform to profit from flaking. I disclose that in Terms, keep it small, and my next step would be to pay forfeits to the person who showed up.
3. **Later:** sponsored plans and venue commissions. **Never ads or selling data.**

Illustrative only (not a forecast): 10,000 monthly actives × 4% converting to Plus × ₹199 ≈ ₹79,600/month. The real test is the conversion rate, which the admin funnel measures.

**Payments design:** pledges are refunded to the source via the payment gateway rather than held as a "wallet", which avoids stored-value / prepaid-instrument regulation. In this build payments run in **test mode** (no money moves) with the integration point marked for Razorpay/UPI. GST on subscriptions and the tax treatment of forfeits need a CA's review.

## 5. Legal and safety (built in, not bolted on)
*Not legal advice; a lawyer should review before launch.*
- **DPDP Act 2023:** explicit consent at signup; purpose limitation (no use of eLitmus test data); right to access (**Download my data**) and erasure (**Delete account**, cascading); grievance officer named in the Privacy Policy; data minimisation (first name only, age not date of birth, email never shown).
- **Adults only:** 18+ gate and consent checkbox; under-18 signup is rejected server-side. Stronger ID checks would come with the verified badge.
- **IT Act / Intermediary Rules:** published terms, grievance officer, report mechanism, ability to take down accounts.
- **Safety features:** public-places-only plans, photos only after match, one-tap **share-with-a-friend** link (first names + place + time, no chat content, expires 12h after the plan), report/block in every chat, **3 independent reports auto-suspend** an account pending review, safety page with 112 / 181.
- **Security basics:** scrypt-hashed passwords, signed HttpOnly SameSite cookies, rate limits on login/signup/messages, HTML-escaped output, access checks so users can only read their own matches (tested).
- **Known gaps:** real ID verification, photo moderation, scam/romance-fraud detection in chat, and DLT registration for SMS.

## 6. How I would measure success
North-star: **meets completed per 100 signups** (not matches, not time-in-app, since this product wants you to leave the app and go meet someone). The `/admin` dashboard shows the funnel signup → plan → reply → match → message → pledge → met, plus revenue and safety counters.

## 7. What is simulated, and what I would do next
Simulated: payments (test mode), eLitmus verification (format check only), and the demo profiles that reply automatically (tagged "Demo" in the UI so nobody is misled). Next: real Razorpay + webhook verification, OTP-based eLitmus verification, push/WhatsApp reminders on the day of the plan, post-meet feedback to improve matching, Hindi/Kannada UI, and a Postgres database for durable storage.

## 8. Copy-paste answers for the form
**One-line pitch:** Milna is a dating app where you match over a *plan* in a public place instead of swiping on photos, with a refundable show-up pledge so matches turn into real meetings.

**Who is it for / what problem?** Early-career adults in Indian metros who are tired of swipe fatigue, ghosting and unsafe-feeling first meets. A plan gives the first meeting a purpose and an exit.

**What makes it different from Tinder/Hinge?** The unit of matching is a plan, not a person: replies are 140 characters about the plan, photos stay hidden until the host picks someone, venues are public only, and an optional ₹49 pledge reduces no-shows.

**How do you get users?** One city at a time for plan density; opt-in eLitmus channel (no cold use of test data, per DPDP); referral loop (+2 replies per friend); café/bookstore partnerships.

**How does it earn revenue?** Plus subscription (₹199/month) as the main line; later sponsored plans and venue commissions. The pledge is refundable and disclosed; no ads, no data sales.

**Legal implications considered?** DPDP Act consent, purpose limitation, access/erasure; 18+ only; IT Intermediary Rules (grievance officer, reporting, takedown); payment refunds to source to avoid wallet regulation; GST review; drafts of Privacy Policy, Terms and Safety page are in the app.

**Tech stack:** Node 22, Express, SQLite (built-in `node:sqlite`), vanilla-JS single-page PWA, hosted free on Render.

**Did you use AI?** Yes, for code generation (allowed by the brief). I defined the product, made the decisions above, and tested the result (34 automated end-to-end checks plus a browser walkthrough).

**Third-party components disclosed:** Express (npm), Google Fonts (Fraunces, Inter).

**What would you do with more time?** Section 7.

## 9. Five-minute evaluator walkthrough
1. Open the app → **Sign in** as `demo.b@milna.app` / `Demo@1234` (or create your own account).
2. **Plans** tab: browse hosted plans, note "N things in common". Tap **I'm in**, write a short reply.
3. **Inbox**: within ~6 seconds the demo host picks you → chat opens. Send a message; a reply arrives.
4. In the chat: **Pledge ₹49** (test mode), **Share with a friend**, then **We met** → pledge settles.
5. **Host** tab: create a plan → two demo replies appear in **Inbox** in ~10 seconds → pick one.
6. **You** tab: Plus upgrade (test), referral link, download/delete data. Also open `/privacy`, `/terms`, `/safety`.
7. `/admin` with the admin key: funnel and revenue.
