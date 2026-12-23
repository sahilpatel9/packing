// Where to look for something on the "What to buy" list: search links, and text to paste to Claude.
// Pure functions only. The app never contacts a shop itself; a link opens only when you press it,
// and carries nothing but the search words.

import { COLOURS } from './catalog.js';

export const COUNTRIES = [
  { id: 'uk', label: 'UK', google: 'gl=uk&hl=en' },
  { id: 'ke', label: 'Kenya', google: 'gl=ke&hl=en' },
];

// `search` is used only where the shop's own search address has been checked. The others go through
// a web search of that shop's site, which keeps working when a shop rearranges its pages.
const SHOPS = [
  { country: 'uk', name: 'Marks & Spencer', site: 'marksandspencer.com' },
  { country: 'uk', name: 'Uniqlo', site: 'uniqlo.com/uk' },
  { country: 'uk', name: 'Next', site: 'next.co.uk' },
  { country: 'uk', name: 'John Lewis', site: 'johnlewis.com' },
  { country: 'uk', name: 'Decathlon UK', site: 'decathlon.co.uk' },
  { country: 'ke', name: 'Jumia', site: 'jumia.co.ke', search: 'https://www.jumia.co.ke/catalog/?q=' },
  { country: 'ke', name: 'Kilimall', site: 'kilimall.co.ke', search: 'https://www.kilimall.co.ke/search?q=' },
  { country: 'ke', name: 'Decathlon Kenya', site: 'decathlon.co.ke' },
];

export const FITS = [
  { id: '', label: 'Any' },
  { id: 'mens', label: "Men's" },
  { id: 'womens', label: "Women's" },
];

export const DEFAULT_SHOPPING = { countries: ['uk', 'ke'], custom: [], fit: '', notes: '', skip: [] };

// What shops call each kind of thing.
const WORDS = {
  tshirt: 't-shirt', polo: 'polo shirt', shirt: 'shirt', longsleeve: 'long sleeve top', tank: 'vest top',
  jeans: 'jeans', trousers: 'trousers', shorts: 'shorts', skirt: 'skirt', leggings: 'leggings',
  jumper: 'jumper', cardigan: 'cardigan', hoodie: 'hoodie', fleecetop: 'fleece', overshirt: 'overshirt',
  rainjacket: 'rain jacket', lightjacket: 'light jacket', coat: 'coat', puffer: 'puffer jacket', blazer: 'blazer',
  trainers: 'trainers', everyday: 'casual shoes', boots: 'boots', sandals: 'sandals', smartshoes: 'smart shoes', hikingboots: 'hiking boots',
  activetop: 'sports top', activebottom: 'sports shorts', swimshorts: 'swim shorts', swimsuit: 'swimsuit',
  top: 'top', bottom: 'trousers', midlayer: 'jumper', outerwear: 'jacket', shoes: 'shoes', activewear: 'sportswear',
  swimwear: 'swimwear', underwear: 'underwear', socks: 'socks', sleepwear: 'pyjamas', accessory: 'accessories',
};

const fitLabel = (fit) => (fit && FITS.find((f) => f.id === fit)?.label.toLowerCase()) || '';

export function searchWords({ draft }, fit = '') {
  const { category, kind, warmth, tags = [] } = draft;
  const words = WORDS[kind] || WORDS[category] || category;
  // Something good for both smart and casual wear is easier to find without either word.
  const smart = tags.includes('smart') && !tags.includes('casual') && !words.includes('smart');
  return [
    fitLabel(fit),
    warmth === 'warm' && ['outerwear', 'midlayer', 'bottom', 'shoes'].includes(category) && 'warm',
    tags.includes('waterproof') && 'waterproof',
    smart && 'smart',
    words,
  ].filter(Boolean).join(' ');
}

const google = (words, extra = '') => `https://www.google.com/search?q=${encodeURIComponent(words)}${extra && `&${extra}`}`;

// { offers, shops }: a search of the whole web for each country, then one for each shop, yours first.
export function shopLinks(item, shopping) {
  const words = searchWords(item, shopping.fit);
  const countries = COUNTRIES.filter((c) => shopping.countries.includes(c.id));
  const own = shopping.custom.map((site) => ({ name: site, site }));
  return {
    offers: countries.map((c) => ({ name: `${c.label} offers`, url: google(`${words} sale discount ${c.label}`, c.google) })),
    shops: [...own, ...SHOPS.filter((s) => shopping.countries.includes(s.country))].map((s) => ({
      name: s.name,
      url: s.search ? s.search + encodeURIComponent(words) : google(`${words} sale site:${s.site}`),
    })),
  };
}

// The site in whatever was typed: "https://www.next.co.uk/men" → "next.co.uk". Null when there is none.
export function siteFrom(text) {
  const host = String(text ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host) ? host : null;
}

const longDate = (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const colourName = (id) => COLOURS.find((c) => c.id === id)?.label.toLowerCase() || id;

// Everything Claude needs to search for offers. It says when things are needed, but not where you are going.
export function briefForClaude({ items, plenty }, shopping) {
  const countries = COUNTRIES.filter((c) => shopping.countries.includes(c.id)).map((c) => c.label);
  const shops = [...shopping.custom, ...SHOPS.filter((s) => shopping.countries.includes(s.country)).map((s) => s.name)];
  const lines = items.map((it, i) => {
    const more = [
      it.hints?.length && `Look for: ${it.hints.join(', ')}.`,
      it.colours?.pick.length && `Best colours: ${it.colours.pick.map(colourName).join(' or ')}.`,
      it.closest?.length && `Closest I own: ${it.closest.map((c) => (c.reason ? `${c.name} (${c.reason})` : c.name)).join('; ')}.`,
    ].filter(Boolean).map((l) => `   ${l}`);
    return [`${i + 1}. ${it.buy} x ${searchWords(it, shopping.fit)}${it.by ? `, needed by ${longDate(it.by)}` : ''}`, ...more].join('\n');
  });
  return [
    `Search the web for current offers on the clothes below${countries.length ? `, for delivery in ${countries.map((c) => (c === 'UK' ? 'the UK' : c)).join(' and ')}` : ''}.`,
    '',
    ...lines,
    '',
    shops.length && `Try these shops first, then anywhere else reputable: ${shops.join(', ')}.`,
    plenty?.length && `I have plenty of these, so do not suggest them: ${plenty.map((p) => `${p.label} (${p.count})`).join(', ')}.`,
    shopping.notes && `Sizes, budget and preferences: ${shopping.notes}`,
    '',
    'For each item, give me up to three options with the price now, the price before, any discount code and when it ends, and a link to the product page. Open each page to check the price and stock, and say so plainly when you could not confirm something. Do not suggest anything too close to what I already own. Finish with what to buy first.',
  ].filter((l) => l !== false && l !== undefined && l !== 0).join('\n');
}
