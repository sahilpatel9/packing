// Reads a trip described in the traveller's own words and picks out what the app knows:
// kinds of trip and activities, with a count where the text gives one.
// "A relaxed week in Kenya: safari, a few beach days and padel twice"
//   → kinds safari and beach, sport × 2.
// This is word matching, not understanding: anything it does not know is simply left alone.

import { TRIP_TYPES, ACTIVITIES } from './catalog.js';

// Phrases that point at a kind of trip.
const KIND_WORDS = {
  city: ['city', 'city break', 'sightseeing', 'museum', 'museums', 'shopping'],
  beach: ['beach', 'beaches', 'seaside', 'coast', 'snorkelling', 'snorkeling', 'diving', 'surf', 'surfing'],
  outdoors: ['outdoors', 'outdoor', 'mountains', 'mountain', 'countryside', 'camping', 'national park', 'nature'],
  safari: ['safari', 'safaris', 'game drive', 'game drives', 'game reserve', 'wildlife', 'bush'],
  business: ['work', 'work trip', 'business', 'conference', 'office', 'client', 'clients'],
  family: ['family', 'relatives', 'visiting', 'parents', 'in laws'],
};

// Phrases that point at an activity.
const ACTIVITY_WORDS = {
  hiking: ['hike', 'hikes', 'hiking', 'trek', 'treks', 'trekking', 'climb', 'climbing', 'walking holiday'],
  gym: ['gym', 'run', 'runs', 'running', 'jog', 'jogging', 'workout', 'workouts', 'marathon', 'yoga', 'pilates'],
  sport: ['sport', 'sports', 'padel', 'tennis', 'squash', 'badminton', 'football', 'five a side', '5 a side', 'rugby', 'cricket', 'basketball', 'volleyball', 'tournament'],
  golf: ['golf', 'golfing', 'round of golf', 'rounds of golf'],
  swim: ['swim', 'swims', 'swimming', 'snorkelling', 'snorkeling', 'diving', 'surf', 'surfing', 'pool'],
  formal: ['wedding', 'weddings', 'formal', 'black tie', 'gala', 'ceremony', 'tuxedo'],
  business: ['meeting', 'meetings', 'conference', 'client', 'clients', 'presentation', 'office'],
  ski: ['ski', 'skiing', 'snowboard', 'snowboarding', 'slopes'],
  nightlife: ['night out', 'nights out', 'nightlife', 'clubbing', 'nightclub', 'nightclubs', 'bar', 'bars', 'party', 'parties', 'drinks'],
};

const NUMBERS = { a: 1, an: 1, one: 1, once: 1, two: 2, twice: 2, couple: 2, three: 3, few: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const toNumber = (word) => (/^\d{1,2}$/.test(word) ? Number(word) : NUMBERS[word] || 0);
// Words that may sit between a number and the thing it counts: "3 days of hiking", "two rounds of golf".
const FILLERS = new Set(['days', 'day', 'of', 'x', 'times', 'time', 'sessions', 'session', 'rounds', 'round', 'games', 'game', 'nights', 'night', 'evenings', 'evening', 'mornings', 'morning', 'or', 'so', 'big', 'long', 'short', 'full', 'half']);

// Punctuation becomes a "|" token, so a count never reaches across a comma to the wrong word.
const tokens = (text) => String(text ?? '').toLowerCase().replace(/[,.;:!?()\n]+/g, ' | ').replace(/[^a-z0-9|]+/g, ' ').trim().split(' ').filter(Boolean);

// Where a phrase starts in the token list, or -1.
function find(words, phrase) {
  const parts = phrase.split(' ');
  for (let i = 0; i + parts.length <= words.length; i++) {
    if (parts.every((p, k) => words[i + k] === p)) return i;
  }
  return -1;
}

// A count written just before the phrase ("3 days of hiking") or just after it ("padel twice").
function countNear(words, at, length) {
  for (let i = at - 1; i >= Math.max(0, at - 4); i--) {
    const n = toNumber(words[i]);
    if (n && words[i] !== 'a' && words[i] !== 'an') return n;
    if (!FILLERS.has(words[i]) && !n) break;
  }
  let next = at + length;
  if (words[next] === 'once' || words[next] === 'twice') return NUMBERS[words[next]];
  if (words[next] === 'for' || words[next] === 'on') next += 1; // "hiking for 3 days"
  const n = toNumber(words[next]);
  if (n && FILLERS.has(words[next + 1])) return n; // "golf 3 times"
  return 0;
}

export function readTripText(text) {
  // "Work out" is exercise, not a work trip.
  const words = tokens(String(text ?? '').replace(/\bwork(?:ing)?[\s-]+out\b/gi, 'workout'));
  const types = [];
  const activities = {};
  for (const [id, phrases] of Object.entries(KIND_WORDS)) {
    if (phrases.some((p) => find(words, p) >= 0)) types.push(id);
  }
  for (const [id, phrases] of Object.entries(ACTIVITY_WORDS)) {
    let found = false;
    let count = 0;
    for (const p of phrases) {
      const at = find(words, p);
      if (at < 0) continue;
      found = true;
      count = Math.max(count, countNear(words, at, p.split(' ').length));
    }
    if (found) activities[id] = Math.max(1, count); // no number given means once
  }
  return { types, activities };
}

// What was picked up, in the app's own labels: ["Safari", "Beach", "Sport (2 sessions)"].
export function describeFound({ types, activities }) {
  const kinds = TRIP_TYPES.filter((t) => types.includes(t.id)).map((t) => t.label);
  const short = (label) => label.split(' (')[0]; // "Sport (padel, tennis, football)" reads as "Sport"
  const acts = ACTIVITIES.filter((a) => activities[a.id]).map((a) => (activities[a.id] > 1 ? `${short(a.label)} (${activities[a.id]} ${a.unit})` : short(a.label)));
  return [...kinds, ...acts];
}
