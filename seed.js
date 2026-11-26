'use strict';
// Demo profiles so evaluators see a living product. They are clearly flagged (is_seed) and
// reply automatically to plans/requests. Real users are never auto-created.
const crypto = require('crypto');
const { q } = require('./db');

const PEOPLE = [
  // name, age, gender, interestedIn, city, bio, interests, intent, batch
  ['Ananya', 25, 'woman', 'men', 'Bengaluru', 'QA engineer by day, bad at chess by night. Will judge your filter coffee order.', ['Filter coffee', 'Board games', 'Books'], 'relationship'],
  ['Kavya', 24, 'woman', 'men', 'Bengaluru', 'Trek-addict. Rain, mud and maggi at the top is my love language.', ['Trekking', 'Photography', 'Street food'], 'open'],
  ['Meera', 26, 'woman', 'everyone', 'Bengaluru', 'Backend dev who secretly wants to open a bookshop-café.', ['Books', 'Coding', 'Cooking'], 'relationship'],
  ['Divya', 23, 'woman', 'men', 'Bengaluru', 'Indie gigs, standup nights, and a very opinionated playlist.', ['Indie music', 'Standup comedy', 'Movies'], 'friends-first'],
  ['Sneha', 27, 'woman', 'men', 'Bengaluru', 'Sunday mornings belong to Lalbagh and a good dosa.', ['Fitness', 'Street food', 'Podcasts'], 'relationship'],
  ['Rahul', 26, 'man', 'women', 'Bengaluru', 'Data analyst. Plays cricket badly, watches it passionately.', ['Cricket', 'Podcasts', 'Filter coffee'], 'relationship'],
  ['Arjun', 25, 'man', 'women', 'Bengaluru', 'Startup tinkerer. Will talk about side projects unless stopped.', ['Startups', 'Coding', 'Board games'], 'open'],
  ['Vikram', 28, 'man', 'women', 'Bengaluru', 'Weekend cyclist and amateur biryani critic.', ['Fitness', 'Street food', 'Travel'], 'relationship'],
  ['Karthik', 24, 'man', 'women', 'Bengaluru', 'Guitar, football, and a growing collection of unread books.', ['Football', 'Indie music', 'Books'], 'friends-first'],
  ['Nikhil', 27, 'man', 'everyone', 'Bengaluru', 'Photographer. Will ask to take one candid photo of the coffee, not you.', ['Photography', 'Art', 'Travel'], 'open'],
  ['Pooja', 25, 'woman', 'men', 'Pune', 'Misal-pav loyalist. Hill-fort hikes on weekends.', ['Trekking', 'Street food', 'Photography'], 'relationship'],
  ['Aditya', 26, 'man', 'women', 'Pune', 'Product guy who reads too many newsletters.', ['Startups', 'Podcasts', 'Books'], 'relationship'],
  ['Rishita', 24, 'woman', 'men', 'Pune', 'Classical dance, dark chocolate and bad puns.', ['Art', 'Cooking', 'Movies'], 'open'],
  ['Farhan', 27, 'man', 'women', 'Hyderabad', 'Irani chai > everything. Will argue about biryani till sunrise.', ['Street food', 'Cricket', 'Movies'], 'relationship'],
  ['Sana', 25, 'woman', 'men', 'Hyderabad', 'Frontend dev, amateur potter, professional overthinker.', ['Art', 'Coding', 'Filter coffee'], 'open'],
  ['Tanvi', 24, 'woman', 'men', 'Hyderabad', 'Weekend explorer of old Hyderabad lanes.', ['Photography', 'Travel', 'Books'], 'friends-first'],
  ['Ishaan', 26, 'man', 'women', 'Delhi', 'Lodhi Garden regular. Chai, parathas, long walks.', ['Podcasts', 'Fitness', 'Street food'], 'relationship'],
  ['Simran', 25, 'woman', 'men', 'Delhi', 'Delhi-bred, momo-fuelled, bookstore-hopping.', ['Books', 'Street food', 'Standup comedy'], 'open'],
  ['Aarav', 27, 'man', 'women', 'Mumbai', 'Marine Drive sunsets and vada pav debates.', ['Street food', 'Photography', 'Cricket'], 'relationship'],
  ['Zoya', 25, 'woman', 'men', 'Mumbai', 'Local-train survivor. Loves Kala Ghoda art walks.', ['Art', 'Books', 'Indie music'], 'open'],
];

const PLANS = {
  Bengaluru: [
    ['Filter coffee and people-watching', 'Coffee & chat', 'cafe', 'Indiranagar', 'Order whatever, we rate each other’s choices.'],
    ['Second-hand book hunt', 'Books', 'bookstore', 'Church Street', 'Each buys the other a book under ₹200.'],
    ['Morning walk, no phones', 'Walk', 'park', 'Lalbagh', 'Early start, dosa after.'],
    ['Board games at a café', 'Games', 'boardgame-cafe', 'Koramangala', 'Beginners welcome, I will lose gracefully.'],
    ['Sunset at Cubbon Park', 'Walk', 'park', 'Cubbon Park', 'Bring chai money.'],
  ],
  Pune: [
    ['Misal and an FC Road walk', 'Food', 'restaurant', 'FC Road', 'Spice level: your call.'],
    ['Sunday stroll at Aga Khan Palace', 'Walk', 'park', 'Yerwada', 'History and good light.'],
  ],
  Hyderabad: [
    ['Irani chai and Osmania biscuits', 'Coffee & chat', 'cafe', 'Charminar side', 'Old city, slow evening.'],
    ['Pottery-and-chai afternoon', 'Culture', 'gallery', 'Jubilee Hills', 'Just watching, hands-on optional.'],
  ],
  Delhi: [
    ['Lodhi Garden walk and chai', 'Walk', 'park', 'Lodhi Garden', 'Bring comfy shoes.'],
    ['Bookstore crawl in Khan Market', 'Books', 'bookstore', 'Khan Market', 'Pick a book for each other.'],
  ],
  Mumbai: [
    ['Marine Drive sunset walk', 'Walk', 'park', 'Marine Drive', 'Cutting chai after.'],
    ['Kala Ghoda gallery hop', 'Culture', 'gallery', 'Kala Ghoda', 'One gallery, one café.'],
  ],
};

function code(n) { return crypto.randomBytes(n).toString('hex').toUpperCase(); }

function seedUsers() {
  if (q.get('SELECT COUNT(*) c FROM users WHERE is_seed=1').c > 0) return;
  for (const [name, age, gender, ii, city, bio, interests, intent] of PEOPLE) {
    const email = `${name.toLowerCase()}.${city.toLowerCase()}@seed.milna.invalid`;
    q.run(
      `INSERT INTO users (email, pass_hash, name, age, gender, interested_in, city, bio, interests, intent, verified, is_seed, ref_code, consent_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,1,1,?,?)`,
      email, 'x:' + code(8), name, age, gender, ii, city, bio, JSON.stringify(interests), intent, 'S' + code(3), new Date().toISOString()
    );
  }
}

// Make sure every demo host has an upcoming open plan (rebased relative to "now").
function refreshSeedPlans() {
  const hosts = q.all('SELECT * FROM users WHERE is_seed=1');
  const now = Date.now();
  let i = 0;
  for (const u of hosts) {
    i++;
    const hasOpen = q.get(`SELECT 1 x FROM plans WHERE user_id=? AND status='open' AND starts_at>?`, u.id, new Date(now + 3 * 3600e3).toISOString());
    if (hasOpen) continue;
    const templates = PLANS[u.city] || PLANS.Bengaluru;
    const t = templates[(u.id + i) % templates.length];
    const day = 1 + ((u.id * 3 + i) % 9); // 1..9 days out
    const d = new Date(now + day * 864e5);
    d.setUTCHours([4, 5, 11, 12][(u.id + i) % 4], [0, 30][(u.id) % 2], 0, 0); // ~10:00-18:00 IST
    q.run(
      'INSERT INTO plans (user_id,title,vibe,venue_type,area,city,starts_at,note) VALUES (?,?,?,?,?,?,?,?)',
      u.id, t[0], t[1], t[2], t[3], u.city, d.toISOString(), t[4]
    );
  }
}

function seedDemoAccounts(hashPassword) {
  const accts = [
    ['demo.a@milna.app', 'Aisha', 25, 'woman', 'men', 'Bengaluru', 'Demo account. Likes quiet cafés and long walks.', ['Books', 'Filter coffee', 'Trekking'], 'relationship'],
    ['demo.b@milna.app', 'Rohan', 26, 'man', 'women', 'Bengaluru', 'Demo account. Cricket, coffee and coding.', ['Cricket', 'Coding', 'Filter coffee'], 'open'],
  ];
  for (const [email, name, age, gender, ii, city, bio, interests, intent] of accts) {
    if (q.get('SELECT 1 x FROM users WHERE email=?', email)) continue;
    q.run(
      `INSERT INTO users (email, pass_hash, name, age, gender, interested_in, city, bio, interests, intent, verified, ref_code, consent_at, plus_until)
       VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?,'2099-01-01T00:00:00.000Z')`,
      email, hashPassword('Demo@1234'), name, age, gender, ii, city, bio, JSON.stringify(interests), intent, 'D' + code(3), new Date().toISOString()
    );
  }
}

module.exports = { seedUsers, refreshSeedPlans, seedDemoAccounts };
