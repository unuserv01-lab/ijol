# Ijol — Global Waste Exchange

**Live demo:** https://ijol.vercel.app/
**Built for:** Arbiter Hacks V1 — Theme track (Rethinking Waste)

"Ijol" means *swap / barter* in Javanese. Ijol matches people who have
waste with people nearby who need it — and shows what else that waste
could become.

## The principle: waste is local, ideas are global

- **Waste swapping is LOCAL-ONLY.** Offers and needs only match within
  the same country and a nearby radius. There is no cross-country
  matching of physical waste.
- **The upcycle feed is global.** Anyone, anywhere, can browse 20
  upcycle projects (U1–U20) and support a creator through the
  creator's own link (Saweria / Ko-fi / PayPal). **No money ever
  flows through Ijol** — support links in the demo are placeholders.
- Anyone from any country can post and use local matching in their
  own country.

## "Ijol knows where your waste is allowed to go in your country"

Destination rules are checked before any match is shown:

- **Indonesia:** kitchen scraps may go to animal feed or compost.
- **European Union:** kitchen scraps (catering waste) may ONLY go to
  compost, never to animal feed (Regulation (EC) No 1069/2009,
  Article 11).
- **Countries whose rules we have not checked yet:** compost by
  default (the safe option).
- **Meat and fish:** never animal feed, in any country.

## One door: "I have this waste — what can it become?"

Pick a waste type (photo optional, reference only) and Ijol shows
three paths at once:

1. A nearby person who needs it (feed / compost / recycling),
   filtered by the destination rules above.
2. The nearest collector (pengepul) with an example price.
3. Upcycle ideas for that material, with the creator's support link.

Listings move through a simple status flow:
offered → matched → picked up → done.

## Honest scope of this demo

- **All listings are sample data.** Surabaya, Tokyo and Berlin offers
  and needs are simulated demo data — not real users, partners, or a
  claim of regulatory compliance. Collector prices are examples.
- Money in the demo is simulated; Ijol has no payment gateway and
  holds no one's money.
- Each part of Ijol exists somewhere already (ShareWaste/Peels for
  kitchen scraps to neighbours, Olio for local sharing,
  Rapel/Octopus/Duitin for inorganic waste in Indonesia, YouTube for
  upcycle content). Ijol's contribution is combining the three paths
  in one door, with per-country destination rules. **Ijol does not
  claim to be the first in the world.**

### How Ijol differs from Farm Connect and Banksam Trashure

- **Farm Connect** connects farmers with buyers/inputs in an
  agriculture marketplace. Ijol is not a farm marketplace: it starts
  from household and neighbourhood waste of all kinds (organic and
  inorganic), matches it locally for feed/compost/recycling, and adds
  a global upcycle-idea feed.
- **Banksam Trashure** (bank sampah model) centres on depositing
  sorted inorganic waste at a waste bank for points/money. Ijol has
  no deposits, points, or money handling: it is a peer-to-peer local
  swap plus collector routing plus upcycle ideas, and it enforces
  per-country destination rules (e.g. EU kitchen waste never to
  feed) before showing a match.

## Tech

Static web app (HTML/CSS/vanilla JS, PWA) + free-tier Supabase
(Postgres) for shared listings, so one judge's post is visible to
another. Row Level Security allows public SELECT + INSERT only — no
UPDATE or DELETE policies, so nobody can edit or delete someone
else's post. The Supabase anon key in `app.js` is the public anon
key, designed to be exposed with RLS; there is no service-role key
in this repo. Without Supabase the app still runs on local sample
data + localStorage. Total running cost: Rp0.

## Run it

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Optional: run `supabase-schema.sql` in a Supabase project's SQL
editor and set `SUPABASE_URL` / `SUPABASE_ANON_KEY` in `app.js` to
share listings between visitors.

## Files

- `index.html` — one-door flow + tabs (Offers, Needs, Upcycle, Post)
- `data.js` — sample data (9 offers, 8 needs, 20 upcycle projects),
  example collector prices, per-country destination rules
- `app.js` — local matching (same type + same country + destination
  rules), status tracking, one-door three paths, Supabase sync
- `style.css` — mobile-first UI (Bahasa Indonesia)
- `supabase-schema.sql` — tables + RLS policies
- `manifest.webmanifest`, `sw.js` — PWA shell
