// Packing rules: turns a trip and its daily weather into a packing list.
// Pure functions only, no browser APIs, so they can be unit-tested anywhere.

import { bandFor, tripKinds, THRESHOLDS as T } from './catalog.js';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function isRainy(d) {
  if (d.precipProb == null) return (d.precip ?? 0) >= T.rainMm;
  return d.precipProb >= (d.source === 'typical' ? T.rainProbTypical : T.rainProb);
}
export function isSnowy(d) {
  return (d.snow ?? 0) >= T.snowCm;
}
export function needsLayer(d) {
  return d.feelsMax < T.layerHigh || d.feelsMin < T.layerLow;
}
// UV is missing for "typical" days, so fall back on warmth.
export function isSunny(d) {
  return d.uv != null ? d.uv >= T.uv : d.feelsMax >= 24;
}

export function summarizeWeather(days) {
  const bands = { hot: 0, warm: 0, mild: 0, cool: 0, cold: 0, freezing: 0 };
  let rainy = 0, snowy = 0, windy = 0, sunny = 0, layerDays = 0, forecastDays = 0;
  for (const d of days) {
    bands[bandFor(d.feelsMax)]++;
    if (isSnowy(d)) snowy++;
    else if (isRainy(d)) rainy++; // a wet day below freezing is a snow day, not a rain day
    if ((d.wind ?? 0) >= T.windKmh) windy++;
    if (isSunny(d)) sunny++;
    if (needsLayer(d)) layerDays++;
    if (d.source === 'forecast') forecastDays++;
  }
  const n = days.length;
  const avg = (f) => days.reduce((s, d) => s + f(d), 0) / n;
  return {
    n,
    bands,
    band: bandFor(avg((d) => d.feelsMax)),
    coldest: bandFor(Math.min(...days.map((d) => d.feelsMax))),
    warmest: bandFor(Math.max(...days.map((d) => d.feelsMax))),
    tMax: Math.max(...days.map((d) => d.tMax)),
    tMin: Math.min(...days.map((d) => d.tMin)),
    swing: avg((d) => d.tMax - d.tMin),
    rainy,
    snowy,
    windy,
    sunny,
    layerDays,
    coldDays: bands.cold + bands.freezing,
    forecastDays,
    typicalDays: n - forecastDays,
  };
}

// Which days to wash on, and how many days of clothes that means carrying.
// A wash is skipped when only one day would be left after it.
export function laundryPlan(nDays, laundry) {
  const every = Math.floor(laundry?.every || 0);
  if (!laundry || laundry.mode === 'none' || every < 1) return { cycle: nDays, washDays: [] };
  const washDays = [];
  for (let d = every; d < nDays; d += every) if (nDays - d > 1) washDays.push(d);
  if (!washDays.length) return { cycle: nDays, washDays };
  const longestStretch = Math.max(every, nDays - washDays[washDays.length - 1]);
  // Sink washing dries overnight and hotel services take a day: keep one day in hand.
  const buffer = laundry.mode === 'machine' ? 0 : 1;
  return { cycle: Math.min(nDays, longestStretch + buffer), washDays };
}

const TOP_WEARS = { short: { low: 1, normal: 1, high: 2 }, long: { low: 1, normal: 2, high: 3 } };
const BOTTOM_WEARS = { low: 2, normal: 3, high: 4 };

export function buildPackingList(trip, days) {
  const w = summarizeWeather(days);
  const n = w.n;
  const act = trip.activities || {};
  const rewear = trip.rewear || 'normal';
  // A trip can be several kinds at once (beach and safari), or none.
  const kinds = new Set(tripKinds(trip));
  const is = (...ids) => ids.some((id) => kinds.has(id));
  const { cycle, washDays } = laundryPlan(n, trip.laundry);
  const washing = washDays.length > 0;
  // How many of `count` trip days fall inside one stretch between washes.
  const perCycle = (count) => Math.min(cycle, Math.ceil((count * cycle) / n));
  const cycleWhy = washing
    ? `washing every ${plural(trip.laundry.every, 'day')}, so ${plural(cycle, 'day')} of clothes covers it`
    : `${plural(n, 'day')} with no laundry`;

  // `hand` is the hand luggage; every other section goes in the suitcase.
  const sec = { hand: [], clothes: [], layers: [], shoes: [], activity: [], accessories: [], laundry: [], essentials: [] };
  const add = (section, id, label, qty, why, extra = {}) => {
    if (qty > 0) sec[section].push({ id, label, qty, why, ...extra });
  };
  const notes = [];

  // Fabric leanings for everyday clothes: quick to dry for sink washing, cool in heat, warm in cold.
  // Used only to choose between clothes you own; they never change quantities.
  const fabrics = { materials: [], avoid: [] };
  if (washing && trip.laundry.mode === 'sink') { fabrics.materials.push('synthetic', 'wool'); fabrics.avoid.push('denim'); }
  if (w.band === 'hot' || w.band === 'warm') fabrics.materials.push('linen', 'cotton');
  if (w.coldDays) fabrics.materials.push('wool', 'fleece');
  // On safari, neutral colours are chosen first from the clothes you own.
  const look = is('safari') ? { colours: ['beige', 'green', 'brown', 'grey'] } : {};

  // ---- Tops
  const biz = act.business ? perCycle(Math.min(act.business, n)) : 0;
  const casualDays = Math.max(1, cycle - biz);
  const shortShare = (w.bands.hot + w.bands.warm + w.bands.mild * 0.5) / n;
  const shortDays = Math.round(casualDays * shortShare);
  const longDays = casualDays - shortDays;
  const shortWears = TOP_WEARS.short[rewear];
  const longWears = TOP_WEARS.long[rewear];
  add('clothes', 'top-short', 'T-shirts or short-sleeve tops', Math.ceil(shortDays / shortWears),
    `${plural(w.bands.hot + w.bands.warm + w.bands.mild, 'mild-to-hot day')}; ${cycleWhy}`,
    { role: 'top', kind: 'short', wears: shortWears, slot: { category: 'top', kinds: ['tshirt', 'polo', 'tank', 'shirt'], warmth: ['light', 'mid'], ...fabrics, ...look } });
  add('clothes', 'top-long', 'Long-sleeve tops', Math.ceil(longDays / longWears),
    `${plural(w.bands.mild + w.bands.cool + w.coldDays, 'mild-to-cold day')}; ${cycleWhy}`,
    { role: 'top', kind: 'long', wears: longWears, slot: { category: 'top', kinds: ['longsleeve', 'shirt'], warmth: w.coldDays ? ['warm', 'mid'] : ['mid', 'warm', 'light'], ...fabrics, ...look } });
  if (is('safari') && longDays === 0) {
    add('clothes', 'safari-shirt', 'Light long-sleeve shirt', 1, 'keeps sun and insects off on game drives',
      { slot: { category: 'top', kinds: ['longsleeve', 'shirt'], warmth: ['light', 'mid'], ...fabrics, ...look } });
  }

  // ---- Bottoms
  let bottomWears = BOTTOM_WEARS[rewear];
  if (w.band === 'hot') bottomWears = Math.max(1, bottomWears - 1);
  let bottoms = Math.ceil(cycle / bottomWears);
  if (n >= 3) bottoms = Math.max(bottoms, 2);
  const shortsShare = (w.bands.hot + w.bands.warm * 0.5) / n;
  let shorts = Math.round(bottoms * shortsShare);
  if (bottoms >= 2) {
    if (w.bands.hot > 0) shorts = Math.max(shorts, 1);
    shorts = Math.min(shorts, bottoms - 1); // always keep one pair of trousers
  } else {
    shorts = shortsShare > 0.6 ? 1 : 0;
  }
  add('clothes', 'bottom-shorts', 'Shorts', shorts, `${plural(w.bands.hot + w.bands.warm, 'warm or hot day')}`,
    { role: 'bottom', kind: 'shorts', wears: bottomWears, slot: { category: 'bottom', kinds: ['shorts', 'skirt'], warmth: ['light'], ...fabrics, ...look } });
  add('clothes', 'bottom-trousers', w.coldDays ? 'Warm trousers' : 'Trousers or jeans', bottoms - shorts,
    `each pair is good for about ${plural(bottomWears, 'wear')}`,
    { role: 'bottom', kind: 'trousers', wears: bottomWears, slot: { category: 'bottom', kinds: ['jeans', 'trousers', 'leggings'], warmth: w.coldDays ? ['warm', 'mid'] : ['mid', 'light', 'warm'], ...fabrics, ...look } });

  add('clothes', 'underwear', 'Underwear', cycle + 1, `one a day plus a spare; ${cycleWhy}`, { slot: { category: 'underwear', ...fabrics } });
  add('clothes', 'socks', 'Pairs of socks', cycle + 1, `one a day plus a spare`, { slot: { category: 'socks', ...fabrics } });
  add('clothes', 'sleepwear', 'Sleepwear', Math.ceil(cycle / 4), 'one set lasts about four nights', { slot: { category: 'sleepwear' } });

  // ---- Layers and outerwear
  if (w.layerDays > 0) {
    add('layers', 'midlayer', w.coldDays ? 'Warm jumper or fleece' : 'Light jumper or overshirt',
      clamp(Math.ceil(perCycle(w.layerDays) / 5), 1, 3),
      `${plural(w.layerDays, 'day')} with a cool daytime or chilly evening`,
      { role: 'layer', slot: { category: 'midlayer', warmth: w.coldDays ? ['warm', 'mid'] : ['mid', 'light', 'warm'], materials: w.coldDays ? ['wool', 'fleece'] : [] } });
  }
  if (is('safari') && w.layerDays === 0) {
    add('layers', 'safari-layer', 'Fleece or warm layer', 1, 'dawn and dusk game drives are cold in an open vehicle',
      { slot: { category: 'midlayer', warmth: ['mid', 'warm', 'light'] } });
  }
  const thermalDays = Math.max(w.bands.freezing, act.ski || 0);
  if (thermalDays > 0) {
    add('layers', 'thermals', 'Thermal base layers (top and leggings)', clamp(Math.ceil(perCycle(thermalDays) / 3), 1, 3),
      act.ski ? `${plural(act.ski, 'day')} on the slopes` : `${plural(w.bands.freezing, 'day')} below freezing`);
  }
  const wet = w.rainy > 0 || w.snowy > 0;
  const coat = { freezing: 'Insulated winter coat', cold: 'Warm coat', cool: 'Jacket' }[w.coldest];
  if (coat) {
    add('layers', 'coat', wet ? `${coat}, ideally waterproof` : coat, 1,
      `coldest day feels ${w.coldest}${wet ? ', and it may be wet' : ''}`,
      { role: 'outer', slot: {
        category: 'outerwear',
        kinds: w.coldest === 'cool' ? ['lightjacket', 'coat', 'puffer', 'rainjacket'] : ['coat', 'puffer'],
        warmth: w.coldest === 'cool' ? ['mid', 'light', 'warm'] : ['warm', 'mid'],
        prefer: wet ? ['waterproof'] : [],
        materials: w.coldest === 'cool' ? [] : ['down', 'wool'],
      } });
  } else if (w.rainy > 0) {
    add('layers', 'rain-jacket', 'Light rain jacket', 1, `rain likely on ${plural(w.rainy, 'day')}`,
      { role: 'outer', slot: { category: 'outerwear', kinds: ['rainjacket', 'lightjacket'], warmth: ['light', 'mid'], tags: ['waterproof'] } });
  } else if (w.windy > 0) {
    add('layers', 'wind-jacket', 'Light windproof jacket', 1, `strong wind on ${plural(w.windy, 'day')}`,
      { role: 'outer', slot: { category: 'outerwear', kinds: ['lightjacket', 'rainjacket'], warmth: ['light', 'mid'] } });
  }

  // ---- Shoes
  const mostlyWet = w.rainy * 2 >= n;
  add('shoes', 'shoes-everyday', mostlyWet ? 'Water-resistant everyday shoes' : 'Comfortable everyday shoes', 1,
    mostlyWet ? `rain likely on ${w.rainy} of ${plural(n, 'day')}` : 'for travelling and walking around',
    { slot: { category: 'shoes', kinds: mostlyWet ? ['boots', 'everyday', 'trainers'] : ['everyday', 'trainers', 'boots'], prefer: mostlyWet ? ['waterproof'] : ['casual'] } });
  if (w.snowy > 0) {
    add('shoes', 'shoes-snow', 'Insulated waterproof boots', 1, `snow likely on ${plural(w.snowy, 'day')}`,
      { slot: { category: 'shoes', kinds: ['boots', 'hikingboots'], warmth: ['warm'], prefer: ['waterproof'] } });
  }
  if (w.bands.hot > 0 || is('beach')) {
    add('shoes', 'shoes-sandals', 'Sandals', 1, is('beach') ? 'for the beach' : `${plural(w.bands.hot, 'hot day')}`,
      { slot: { category: 'shoes', kinds: ['sandals'], warmth: ['light'] } });
  }
  if (act.formal || act.business || act.nightlife) {
    add('shoes', 'shoes-smart', 'Smart shoes', 1, 'for meetings, dinners or nights out',
      { slot: { category: 'shoes', kinds: ['smartshoes', 'boots', 'everyday'], tags: ['smart'] } });
  }

  // ---- Activities
  if (act.business) {
    add('activity', 'biz-shirts', 'Smart shirts or tops', biz, `${plural(act.business, 'day')} of meetings, one fresh per day`,
      { role: 'top', kind: 'smart', wears: 1, slot: { category: 'top', kinds: ['shirt', 'polo', 'longsleeve'], tags: ['smart'] } });
    add('activity', 'biz-trousers', 'Smart trousers or suit', clamp(Math.ceil(biz / 3), 1, 2), 'worn about three times each',
      { slot: { category: 'bottom', kinds: ['trousers', 'skirt'], tags: ['smart'] } });
    add('activity', 'biz-blazer', 'Blazer', 1, 'for meetings', { slot: { category: 'outerwear', kinds: ['blazer'], tags: ['smart'] } });
  }
  if (act.formal) {
    add('activity', 'formal-outfit', 'Formal outfit', act.formal >= 3 ? 2 : 1, `${plural(act.formal, 'formal event')}`);
  }
  if (act.nightlife) {
    add('activity', 'night-top', 'Going-out tops', Math.min(perCycle(act.nightlife), 3), `${plural(act.nightlife, 'night')} out`,
      { slot: { category: 'top', tags: ['smart'] } });
  }
  if (act.gym) {
    const sets = perCycle(Math.min(act.gym, n));
    add('activity', 'gym-kit', 'Workout sets (top, shorts, sports socks)', sets,
      washing ? `${plural(act.gym, 'session')}, washed between` : `${plural(act.gym, 'session')}, one set each`,
      { slot: { category: 'activewear' } });
  }
  if (act.sport) {
    const sets = perCycle(Math.min(act.sport, n));
    add('activity', 'sport-kit', 'Sports kit sets (top, shorts, sports socks)', sets,
      washing ? `${plural(act.sport, 'session')} of sport, washed between` : `${plural(act.sport, 'session')} of sport, one set each`,
      { slot: { category: 'activewear' } });
    add('activity', 'sport-gear', 'Racket, ball or other gear', 1, 'unless you are hiring it there');
  }
  if (act.gym || act.sport) {
    add('activity', 'gym-shoes', act.sport ? 'Sports shoes or trainers' : 'Trainers', 1,
      act.sport ? (act.gym ? 'for sport and the gym' : 'for the court or pitch') : 'for the gym or running',
      { slot: { category: 'shoes', kinds: ['trainers'], tags: ['active'] } });
  }
  if (act.golf) {
    const rounds = perCycle(Math.min(act.golf, n));
    add('activity', 'golf-tops', 'Polo shirts for golf', rounds, `${plural(act.golf, 'round')}; most courses ask for a collar`,
      { slot: { category: 'top', kinds: ['polo'], warmth: ['light', 'mid'] } });
    add('activity', 'golf-bottoms', 'Golf trousers or tailored shorts', rounds > 2 ? 2 : 1, 'jeans are not allowed on most courses',
      { slot: { category: 'bottom', kinds: ['trousers', 'shorts'], avoid: ['denim'] } });
    add('activity', 'golf-shoes', 'Golf shoes', 1, 'or trainers, if the course allows them');
    add('activity', 'golf-kit', 'Golf glove, balls and cap', 1, 'clubs can usually be hired at the course');
  }
  if (act.hiking) {
    const hikes = perCycle(Math.min(act.hiking, n));
    add('activity', 'hike-tops', 'Quick-dry hiking tops', hikes, `${plural(act.hiking, 'day')} of hiking`,
      { slot: { category: 'activewear', kinds: ['activetop'], prefer: ['active'], materials: ['synthetic', 'wool'] } });
    add('activity', 'hike-trousers', 'Hiking trousers or shorts', hikes > 3 ? 2 : 1, 'fine to re-wear on the trail');
    add('activity', 'hike-socks', 'Pairs of hiking socks', hikes, 'a dry pair for each hike');
    add('activity', 'hike-boots', 'Hiking boots or trail shoes', 1, 'for uneven ground',
      { slot: { category: 'shoes', kinds: ['hikingboots', 'trainers'], tags: ['active'], prefer: ['waterproof'] } });
    add('activity', 'hike-pack', 'Daypack and water bottle', 1, 'for carrying layers, water and food');
  }
  const swimDays = act.swim || (is('beach') ? n : 0);
  if (swimDays) {
    add('activity', 'swimwear', 'Swimwear', swimDays > 2 ? 2 : 1, swimDays > 2 ? 'one to wear while the other dries' : `${plural(swimDays, 'day')} of swimming`,
      { slot: { category: 'swimwear' } });
    add('activity', 'swim-towel', 'Quick-dry towel', 1, 'pool and beach towels are not always provided');
  }
  if (act.ski) {
    add('activity', 'ski-shell', 'Ski jacket and ski trousers', 1, `${plural(act.ski, 'day')} of skiing`);
    add('activity', 'ski-socks', 'Pairs of ski socks', Math.min(perCycle(act.ski), 4), 'a dry pair each day');
    add('activity', 'ski-kit', 'Ski gloves, goggles and neck warmer', 1, 'cold, glare and wind on the lifts');
  }

  // ---- Accessories
  if (w.coldDays > 0) add('accessories', 'cold-kit', 'Warm hat, gloves and scarf', 1, `${plural(w.coldDays, 'cold day')}`);
  if (w.rainy > 0 && (is('city', 'business', 'family') || !kinds.size)) {
    add('accessories', 'umbrella', 'Compact umbrella', 1, `rain likely on ${plural(w.rainy, 'day')}`);
  }
  const highUp = (trip.elevation ?? 0) >= T.highAltitudeM;
  // Sunglasses, sun cream and a cap travel in the hand luggage (below). A long sunny trip needs a big bottle too.
  if (w.sunny >= 4 || is('beach')) {
    add('accessories', 'sunscreen-full', 'Sunscreen, full size', 1, 'the travel size in your hand luggage will not last the trip');
  }
  if (is('city', 'family') || !kinds.size) add('accessories', 'day-bag', 'Day bag', 1, 'for days out');
  if (is('beach')) add('accessories', 'beach-bag', 'Beach bag', 1, 'for towel, water and sunscreen');
  if (is('outdoors', 'safari') && !act.hiking) add('accessories', 'daypack', 'Daypack and water bottle', 1, is('safari') ? 'for game drives and days outside' : 'for days outside');
  if (is('safari')) {
    add('accessories', 'repellent', 'Insect repellent', 1, 'mosquitoes are most active at dawn and dusk');
    add('accessories', 'binoculars', 'Binoculars', 1, 'for spotting wildlife at a distance');
  } else if (is('outdoors') && w.bands.hot + w.bands.warm > 0) {
    add('accessories', 'repellent', 'Insect repellent', 1, 'warm weather outdoors');
  }

  // ---- Laundry kit
  const mode = trip.laundry?.mode || 'none';
  add('laundry', 'laundry-bag', 'Bag for worn clothes', 1, 'keeps clean and worn apart');
  if (washing && mode === 'machine') add('laundry', 'detergent', 'Detergent sheets or pods', washDays.length, `${plural(washDays.length, 'wash')} planned`);
  if (washing && mode === 'sink') {
    add('laundry', 'travel-wash', 'Travel wash or detergent sheets', 1, `${plural(washDays.length, 'sink wash')} planned`);
    add('laundry', 'clothesline', 'Travel clothesline and sink stopper', 1, 'for drying overnight');
  }

  // ---- Essentials
  add('essentials', 'toiletries', 'Toiletries bag', 1, 'the daily basics');

  // ---- Hand luggage: what stays with you on the journey, whatever happens to the suitcase.
  const abroad = Boolean(trip.international);
  const work = is('business') || Boolean(act.business);
  if (abroad) add('hand', 'passport', 'Passport and travel documents', 1, 'travelling abroad');
  else add('hand', 'photo-id', 'Photo ID and tickets', 1, 'for check-in and boarding');
  add('hand', 'wallet', 'Wallet, cards and some cash', 1, abroad ? 'a little local currency helps on arrival' : 'keep money on you, not in the suitcase');
  add('hand', 'chargers', 'Phone, charger and power bank', 1, 'power banks are not allowed in checked bags');
  if (abroad) add('hand', 'adapter', 'Travel plug adapter', 1, 'sockets may differ');
  add('hand', 'laptop', 'Laptop and charger', 1, work ? 'for work' : 'if you are taking it, keep it with you and never in a checked bag');
  add('hand', 'headphones', 'Headphones', 1, 'for the journey');
  add('hand', 'meds', 'Medication and a few plasters', 1, 'enough for the whole trip, kept with you in case a bag is delayed');
  const sunWhy = act.ski ? 'snow glare is strong'
    : w.sunny > 0 ? `strong sun on ${plural(w.sunny, 'day')}`
      : highUp ? 'sun is stronger at altitude' : '';
  add('hand', 'sunglasses', 'Sunglasses', 1, sunWhy || 'for bright days and the journey');
  // Sun cream and a cap are left off only when the whole trip is cool with no strong sun.
  if (sunWhy || w.bands.hot + w.bands.warm > 0 || is('beach', 'safari')) {
    add('hand', 'sun-cream', 'Sun cream, travel size', 1, `${sunWhy || 'warm days outside'}; 100 ml or less to pass airport security`);
    add('hand', 'sun-hat', 'Cap or sun hat', 1,
      is('safari') ? 'open safari vehicles give little shade' : w.bands.hot > 0 ? 'long stretches in direct sun' : 'for sun on days out');
  }

  // ---- Notes
  if (washing) {
    const when = washDays.length === 1 ? `day ${washDays[0]}` : `days ${washDays.slice(0, -1).join(', ')} and ${washDays[washDays.length - 1]}`;
    notes.push(`Wash on ${when}. That lets you carry ${plural(cycle, 'day')} of clothes instead of ${n}.`);
    if (mode === 'sink') notes.push('Favour quick-dry fabrics: cotton and denim can take more than a night to dry.');
    if (mode === 'service') notes.push('Check the hotel\'s turnaround time before relying on same-day service.');
  } else if (mode !== 'none') {
    notes.push('The trip is short enough that no wash is needed.');
  }
  if (is('safari')) {
    notes.push('On safari, wear neutral colours such as beige, khaki, green and brown. Bright colours stand out, and dark blue and black attract tsetse flies.');
    notes.push('Small planes to safari camps often allow only soft bags of about 15 kg. Check your operator\'s limit before you pack.');
    notes.push('Check travel health advice for where you are going well before you leave: some safari regions call for vaccinations or malaria tablets.');
  }
  if (w.swing >= 12) notes.push('Days and nights differ a lot here, so dress in layers you can take off.');
  if (w.windy > 0 && coat) notes.push(`Strong wind on ${plural(w.windy, 'day')}: it will feel colder than the thermometer says.`);
  if (highUp) notes.push('This place is at altitude: expect stronger sun and colder nights than the numbers suggest.');
  if (w.typicalDays > 0) notes.push(`${plural(w.typicalDays, 'day')} ${w.typicalDays === 1 ? 'is' : 'are'} too far ahead to forecast and use typical weather for those dates. Rebuild the list closer to departure.`);

  const LABELS = { hand: 'Hand luggage', clothes: 'Clothes', layers: 'Layers and outerwear', shoes: 'Shoes', activity: 'Activity gear', accessories: 'Accessories', laundry: 'Laundry kit', essentials: 'Essentials' };
  const sections = Object.keys(sec).filter((id) => sec[id].length).map((id) => ({ id, label: LABELS[id], items: sec[id] }));
  return { summary: w, cycle, washDays, sections, notes };
}
