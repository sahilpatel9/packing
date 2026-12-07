// Fixed reference data: clothing categories, activities, trip types and thresholds.

export const CATEGORIES = [
  { id: 'top', label: 'Tops' },
  { id: 'bottom', label: 'Bottoms' },
  { id: 'midlayer', label: 'Jumpers and mid-layers' },
  { id: 'outerwear', label: 'Coats and jackets' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'activewear', label: 'Activewear' },
  { id: 'swimwear', label: 'Swimwear' },
  { id: 'underwear', label: 'Underwear' },
  { id: 'socks', label: 'Socks' },
  { id: 'sleepwear', label: 'Sleepwear' },
  { id: 'accessory', label: 'Accessories' },
];

export const WARMTHS = [
  { id: 'light', label: 'Light' },
  { id: 'mid', label: 'Medium' },
  { id: 'warm', label: 'Warm' },
];

export const TAGS = [
  { id: 'casual', label: 'Casual' },
  { id: 'smart', label: 'Smart' },
  { id: 'active', label: 'Active' },
  { id: 'waterproof', label: 'Waterproof' },
];

export const COLOURS = [
  { id: 'black', label: 'Black', hex: '#1b1d22' },
  { id: 'white', label: 'White', hex: '#ffffff' },
  { id: 'grey', label: 'Grey', hex: '#9aa1ab' },
  { id: 'navy', label: 'Navy', hex: '#1f2f57' },
  { id: 'blue', label: 'Blue', hex: '#3b82f6' },
  { id: 'green', label: 'Green', hex: '#3f9d63' },
  { id: 'brown', label: 'Brown', hex: '#7a5136' },
  { id: 'beige', label: 'Beige', hex: '#d9c7a8' },
  { id: 'red', label: 'Red', hex: '#d64545' },
  { id: 'pink', label: 'Pink', hex: '#ee8fb1' },
  { id: 'purple', label: 'Purple', hex: '#8457c9' },
  { id: 'yellow', label: 'Yellow', hex: '#f0c63b' },
  { id: 'orange', label: 'Orange', hex: '#ee8a3a' },
  { id: 'multi', label: 'Multicolour', hex: 'conic-gradient(#d64545, #f0c63b, #3f9d63, #3b82f6, #8457c9, #d64545)' },
];

export const MATERIALS = [
  { id: 'cotton', label: 'Cotton' },
  { id: 'linen', label: 'Linen' },
  { id: 'wool', label: 'Wool or merino' },
  { id: 'denim', label: 'Denim' },
  { id: 'synthetic', label: 'Synthetic, quick-dry' },
  { id: 'fleece', label: 'Fleece' },
  { id: 'down', label: 'Down' },
  { id: 'leather', label: 'Leather' },
];

// What an item is within its type. `implies` are "good for" tags the kind carries by nature.
export const KINDS = {
  top: [
    { id: 'tshirt', label: 'T-shirt' },
    { id: 'polo', label: 'Polo shirt' },
    { id: 'shirt', label: 'Shirt' },
    { id: 'longsleeve', label: 'Long-sleeve top' },
    { id: 'tank', label: 'Vest or tank top' },
  ],
  bottom: [
    { id: 'jeans', label: 'Jeans' },
    { id: 'trousers', label: 'Trousers or chinos' },
    { id: 'shorts', label: 'Shorts' },
    { id: 'skirt', label: 'Skirt' },
    { id: 'leggings', label: 'Leggings' },
  ],
  midlayer: [
    { id: 'jumper', label: 'Jumper or sweater' },
    { id: 'cardigan', label: 'Cardigan' },
    { id: 'hoodie', label: 'Hoodie' },
    { id: 'fleecetop', label: 'Fleece' },
    { id: 'overshirt', label: 'Overshirt' },
  ],
  outerwear: [
    { id: 'rainjacket', label: 'Rain jacket', implies: ['waterproof'] },
    { id: 'lightjacket', label: 'Light jacket' },
    { id: 'coat', label: 'Coat' },
    { id: 'puffer', label: 'Puffer or down jacket' },
    { id: 'blazer', label: 'Blazer', implies: ['smart'] },
  ],
  shoes: [
    { id: 'trainers', label: 'Trainers', implies: ['active'] },
    { id: 'everyday', label: 'Everyday shoes' },
    { id: 'boots', label: 'Boots' },
    { id: 'sandals', label: 'Sandals' },
    { id: 'smartshoes', label: 'Smart shoes', implies: ['smart'] },
    { id: 'hikingboots', label: 'Hiking boots', implies: ['active'] },
  ],
  activewear: [
    { id: 'activetop', label: 'Sports top', implies: ['active'] },
    { id: 'activebottom', label: 'Sports shorts or leggings', implies: ['active'] },
  ],
  swimwear: [
    { id: 'swimshorts', label: 'Swim shorts' },
    { id: 'swimsuit', label: 'Swimsuit or bikini' },
  ],
  accessory: [
    { id: 'hat', label: 'Hat' },
    { id: 'gloves', label: 'Gloves' },
    { id: 'scarf', label: 'Scarf' },
    { id: 'belt', label: 'Belt' },
    { id: 'bag', label: 'Bag' },
    { id: 'sunglasses', label: 'Sunglasses' },
  ],
};

export const kindsFor = (category) => KINDS[category] || [];
export const findKind = (category, id) => kindsFor(category).find((k) => k.id === id) || null;
// The tags an item counts as having: its own, plus any its kind implies.
export const effectiveTags = (item) => [...new Set([...(item.tags || []), ...(findKind(item.category, item.kind)?.implies || [])])];

// A trip can be several of these at once, or none (a plain, casual trip).
export const TRIP_TYPES = [
  { id: 'city', label: 'City break' },
  { id: 'beach', label: 'Beach' },
  { id: 'outdoors', label: 'Outdoors' },
  { id: 'safari', label: 'Safari' },
  { id: 'business', label: 'Work trip' },
  { id: 'family', label: 'Visiting people' },
];

// The kinds a trip has. Trips saved before kinds could be combined have a single `type`.
export const tripKinds = (trip) => (Array.isArray(trip?.types) ? trip.types : trip?.type ? [trip.type] : []);

// unit: what the count means; null = a simple yes/no activity.
export const ACTIVITIES = [
  { id: 'hiking', label: 'Hiking', unit: 'days' },
  { id: 'gym', label: 'Gym or running', unit: 'sessions' },
  { id: 'sport', label: 'Sport (padel, tennis, football)', unit: 'sessions' },
  { id: 'golf', label: 'Golf', unit: 'rounds' },
  { id: 'swim', label: 'Swimming', unit: 'days' },
  { id: 'formal', label: 'Formal dinner or event', unit: 'events' },
  { id: 'business', label: 'Meetings', unit: 'days' },
  { id: 'ski', label: 'Skiing', unit: 'days' },
  { id: 'nightlife', label: 'Nights out', unit: 'nights' },
];

export const LAUNDRY_MODES = [
  { id: 'none', label: 'No laundry' },
  { id: 'machine', label: 'Washing machine' },
  { id: 'sink', label: 'Hand-wash in a sink' },
  { id: 'service', label: 'Hotel laundry service' },
];

export const REWEAR = [
  { id: 'low', label: 'Fresh clothes every day' },
  { id: 'normal', label: 'Re-wear when it makes sense' },
  { id: 'high', label: 'Happy to re-wear a lot' },
];

// How tight the list is. Light removes spares and wears things once more; extra choice adds spares.
// How often you change into a second, smarter outfit for the evening.
export const EVENINGS = [
  { id: 'none', label: 'Never', share: 0 },
  { id: 'some', label: 'Some evenings', share: 1 / 3 },
  { id: 'most', label: 'Most evenings', share: 2 / 3 },
  { id: 'all', label: 'Every evening', share: 1 },
];
// Used when a trip has not said, so the list offers an evening outfit unless you turn it off.
export const DEFAULT_EVENINGS = 'some';

export const PACK_STYLES = [
  { id: 'lean', label: 'Pack light', help: 'The minimum that works: no spares, and tops and bottoms are each worn once more than usual.' },
  { id: 'balanced', label: 'Balanced', help: 'Enough for every day, plus one spare set of underwear and socks.' },
  { id: 'choice', label: 'Extra choice', help: 'Spare tops, an extra pair of bottoms and an extra layer, so you can decide what to wear on the day.' },
];

// Bands are judged on the day's feels-like high, in °C.
export const BANDS = [
  { id: 'hot', min: 28, label: 'Hot' },
  { id: 'warm', min: 22, label: 'Warm' },
  { id: 'mild', min: 15, label: 'Mild' },
  { id: 'cool', min: 8, label: 'Cool' },
  { id: 'cold', min: 0, label: 'Cold' },
  { id: 'freezing', min: -Infinity, label: 'Freezing' },
];

export const THRESHOLDS = {
  rainProb: 40, // % chance at which a forecast day counts as rainy
  rainProbTypical: 50, // for typical days: share of recent years in which that date was wet
  rainMm: 2, // used when no probability is available
  snowCm: 0.5,
  windKmh: 40,
  uv: 6,
  layerHigh: 18, // a day with a feels-like high below this wants a mid-layer
  layerLow: 12, // ...or a feels-like low below this
  highAltitudeM: 1500,
};

export function bandFor(feelsHigh) {
  return BANDS.find((b) => feelsHigh >= b.min).id;
}

export function bandLabel(id) {
  return BANDS.find((b) => b.id === id).label;
}
