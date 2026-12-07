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

export const TRIP_TYPES = [
  { id: 'city', label: 'City break' },
  { id: 'beach', label: 'Beach' },
  { id: 'outdoors', label: 'Outdoors' },
  { id: 'business', label: 'Work trip' },
  { id: 'family', label: 'Visiting people' },
];

// unit: what the count means; null = a simple yes/no activity.
export const ACTIVITIES = [
  { id: 'hiking', label: 'Hiking', unit: 'days' },
  { id: 'gym', label: 'Gym or running', unit: 'sessions' },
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
