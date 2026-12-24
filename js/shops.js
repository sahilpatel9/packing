// Where to look for something on the "What to buy" list: search links, and text to paste to Claude.
// Pure functions only. A link opens only when you press it, and carries nothing but the search
// words. The app itself contacts shops only to show photos of picks, and to search the ones in live.js.

import { COLOURS } from './catalog.js';
import { PRICED, cleanPrices, priceWords } from './prices.js';
import { SIZES, cleanSizes } from './sizes.js';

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

// Shops and brands to look for in the names of your clothes, with their UK sites. `as` lists other
// ways a name is written. `not` lists words that follow when it is only an everyday word.
const BRANDS = [
  { name: 'Abercrombie & Fitch', site: 'abercrombie.com', as: ['Abercrombie'] },
  { name: 'Adidas', site: 'adidas.co.uk' },
  { name: 'Aldo', site: 'aldoshoes.co.uk' },
  { name: 'Amazon', site: 'amazon.co.uk' },
  { name: "Arc'teryx", site: 'arcteryx.com', as: ['Arcteryx'] },
  { name: 'Arket', site: 'arket.com' },
  { name: 'Arne', site: 'arneclo.com' },
  { name: 'Asos', site: 'asos.com' },
  { name: 'Axel Arigato', site: 'axelarigato.com', as: ['Axel'] },
  { name: 'Barbour', site: 'barbour.com' },
  { name: 'Boden', site: 'boden.com' },
  { name: 'Calvin Klein', site: 'calvinklein.co.uk' },
  { name: 'Charles Tyrwhitt', site: 'charlestyrwhitt.com/uk', as: ['Tyrwhitt'] },
  { name: 'Clarks', site: 'clarks.com' },
  { name: 'Columbia', site: 'columbiasportswear.co.uk' },
  { name: 'COS', site: 'cos.com' },
  { name: 'Dr. Martens', site: 'drmartens.com', as: ['Dr Martens'] },
  { name: 'Fat Face', site: 'fatface.com', as: ['FatFace'] },
  { name: 'Gap', site: 'gap.co.uk' },
  { name: 'Gymshark', site: 'gymshark.com' },
  { name: 'H&M', site: 'hm.com' },
  { name: 'Hollister', site: 'hollisterco.com' },
  { name: 'Hugo Boss', site: 'hugoboss.com/uk', as: ['Boss', 'Hugo'] },
  { name: 'Jack & Jones', site: 'jackjones.com', as: ['Jack and Jones'] },
  { name: 'John Lewis', site: 'johnlewis.com' },
  { name: 'Lacoste', site: 'lacoste.com/gb' },
  { name: "Levi's", site: 'levi.com/GB', as: ['Levis', 'Levi'] },
  { name: 'Lululemon', site: 'lululemon.co.uk' },
  { name: 'Mango', site: 'shop.mango.com/gb' },
  { name: 'Marks & Spencer', site: 'marksandspencer.com', as: ['M&S', 'Marks and Spencer'] },
  { name: 'Massimo Dutti', site: 'massimodutti.com/gb', as: ['Massimo'] },
  { name: 'Moss', site: 'moss.co.uk', as: ['Moss Bros'], not: ['green'] },
  { name: 'New Balance', site: 'newbalance.co.uk' },
  { name: 'Next', site: 'next.co.uk' },
  { name: 'Nike', site: 'nike.com/gb' },
  { name: 'Patagonia', site: 'eu.patagonia.com/gb' },
  { name: 'Primark', site: 'primark.com' },
  { name: 'Puma', site: 'puma.com' },
  { name: 'Quiksilver', site: 'quiksilver.co.uk' },
  { name: 'Quince', site: 'quince.com/uk' },
  { name: 'Ralph Lauren', site: 'ralphlauren.co.uk' },
  { name: 'Reiss', site: 'reiss.com' },
  { name: 'River Island', site: 'riverisland.com' },
  { name: 'Superdry', site: 'superdry.com' },
  { name: 'Ted Baker', site: 'tedbaker.com' },
  { name: 'The North Face', site: 'thenorthface.co.uk', as: ['North Face'] },
  { name: 'Timberland', site: 'timberland.co.uk' },
  { name: 'Tommy Hilfiger', site: 'uk.tommy.com' },
  { name: 'Uniqlo', site: 'uniqlo.com/uk' },
  { name: 'White Stuff', site: 'whitestuff.com' },
  { name: 'Zara', site: 'zara.com/uk' },
].map(({ name, site, as = [], not = [] }) => {
  const ways = [name, ...as].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const after = `(?![\\w&])${not.length ? `(?! (?:${not.join('|')})\\b)` : ''}`;
  // At the start of a name in any case; further in, only with its capital, as in "Brown Next jacket".
  return { name, site, start: new RegExp(`^(?:${ways})${after}`, 'i'), within: new RegExp(`\\s(?:${ways})${after}`) };
});

const HABIT = 3; // different pieces from one shop
const MOST_USUAL = 15;

// The shops you buy from most, going by the names in My clothes: [{ name, site, pieces }].
// Pieces are counted once each, however many you own, so a pack of socks is one choice of shop.
export function usualShops(inventory) {
  const found = new Map();
  for (const it of inventory) {
    const name = it.name.trim();
    const brand = BRANDS.find((b) => b.start.test(name)) || BRANDS.find((b) => b.within.test(name));
    if (brand) found.set(brand, (found.get(brand) || 0) + 1);
  }
  return [...found].filter(([, pieces]) => pieces >= HABIT)
    .map(([{ name, site }, pieces]) => ({ name, site, pieces }))
    .sort((a, b) => b.pieces - a.pieces || a.name.localeCompare(b.name))
    .slice(0, MOST_USUAL);
}

export const FITS = [
  { id: '', label: 'Any' },
  { id: 'mens', label: "Men's" },
  { id: 'womens', label: "Women's" },
];

// `without` lists the sites of usual shops you have left out. `ideas` and `passed` are explained in ideas.js.
export const DEFAULT_SHOPPING = { countries: ['uk', 'ke'], custom: [], without: [], fit: '', sizes: {}, prices: {}, notes: '', skip: [], ideas: [], passed: [] };

// A typed favourite has no path, so "zara.com" and "zara.com/uk" are the same shop.
const host = ({ site }) => site.split('/')[0];

// Every shop to try, each once: your favourites, then the ones you buy from most, then the standard list.
// A shop is left out only while it is a usual one, as that is when there is a tick box to bring it back.
function shopsToTry({ countries, custom, without }, usual) {
  const left = usual.filter((s) => without.includes(s.site)).map(host);
  const others = [
    ...(countries.includes('uk') ? usual : []),
    ...SHOPS.filter((s) => countries.includes(s.country)),
  ].filter((s) => !left.includes(host(s)));
  const all = [...custom.map((site) => ({ name: site, site })), ...others];
  return all.filter((s, i) => all.findIndex((x) => host(x) === host(s)) === i);
}

// The shops left out after a change to the tick boxes. Choices about shops not shown there are kept.
export const leaveOut = (before, usual, unticked) => [...before.filter((site) => !usual.some((s) => s.site === site)), ...unticked];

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
// `range` is only for the UK, as it is in pounds.
function linksFor(words, shopping, usual, range = '') {
  const countries = COUNTRIES.filter((c) => shopping.countries.includes(c.id));
  return {
    offers: countries.map((c) => ({ name: `${c.label} offers`, url: google(`${words}${range && c.id === 'uk' ? ` ${range}` : ''} sale discount ${c.label}`, c.google) })),
    shops: shopsToTry(shopping, usual).map((s) => ({
      name: s.name,
      url: s.search ? s.search + encodeURIComponent(words) : google(`${words} sale site:${s.site}`),
    })),
  };
}

export const shopLinks = (item, shopping, usual = []) => linksFor(searchWords(item, shopping.fit), shopping, usual);

// The same for something typed (see readSearch in find.js), with the price range it uses for the UK.
// A fit or a price in the words themselves comes first.
export function searchLinks({ text, kind, least, most }, shopping, usual = []) {
  const range = !least && !most && cleanPrices(shopping.prices)[kind];
  const said = range ? priceWords(range) : '';
  const words = /\b((wo)?m[ea]n('?s)?|ladies)\b/i.test(text) ? text : [fitLabel(shopping.fit), text].filter(Boolean).join(' ');
  return { ...linksFor(words, shopping, usual, said), range: said };
}

// A search for money back at one shop. Cashback sites have no address for a shop that can be relied on.
export const savingsLink = (site) => google(`${site} cashback discount code UK`, 'gl=uk&hl=en');

// The site in whatever was typed: "https://www.next.co.uk/men" → "next.co.uk". Null when there is none.
export function siteFrom(text) {
  const host = String(text ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(host) ? host : null;
}

const longDate = (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const colourName = (id) => COLOURS.find((c) => c.id === id)?.label.toLowerCase() || id;

// Everything Claude needs to search for offers. It says when things are needed, but not where you are going.
export function briefForClaude({ items, plenty }, shopping, usual = []) {
  const countries = COUNTRIES.filter((c) => shopping.countries.includes(c.id)).map((c) => c.label);
  const shops = shopsToTry(shopping, usual).map((s) => s.name);
  const given = cleanSizes(shopping.sizes);
  const sizes = SIZES.filter((s) => given[s.id]).map((s) => `${s.label.toLowerCase()} ${given[s.id]}`);
  const ranges = cleanPrices(shopping.prices);
  const prices = PRICED.filter((k) => ranges[k.id]).map((k) => `${k.label.toLowerCase().replace('t-shirt', 'T-shirt')} ${priceWords(ranges[k.id])}`);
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
    sizes.length && `My usual sizes: ${sizes.join('; ')}.`,
    prices.length && `What I would pay for each: ${prices.join('; ')}.`,
    shopping.notes && `Sizes, budget and preferences: ${shopping.notes}`,
    '',
    'For each item, give me up to three options with the price now, the price before, any discount code and when it ends, and a link to the product page. Open each page to check the price and stock, and say so plainly when you could not confirm something. Do not suggest anything too close to what I already own. Finish with what to buy first.',
  ].filter((l) => l !== false && l !== undefined && l !== 0).join('\n');
}
