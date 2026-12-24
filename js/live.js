// Live results for the search bar on What to buy: asks shops for what was typed and shows what they
// have in stock. Only shops that let any web page search them can be here. They all run on Shopify,
// whose product search is open to anyone and needs no account:
// https://shopify.dev/docs/api/storefront/latest#tokenless-access
// A shop is sent the words and the price range, and nothing else. Everything but searchLive is pure.

import { describedIn } from './importer.js';
import { cleanPick, ideasToShow } from './ideas.js';
import { cleanPrices } from './prices.js';
import { findPicks, wordsOf, has } from './find.js';

const VERSION = '2026-10';
const FROM_EACH = 30; // products asked of each shop, before anything unsuitable is dropped
const PATIENCE = 8000; // milliseconds to wait for a shop

// `at` is where a shop answers searches, when that is not its own site. `only` limits what it is asked for.
const SHOPS = [
  { name: 'Farah', site: 'www.farah.co.uk' },
  { name: 'Crew Clothing', site: 'www.crewclothing.co.uk' },
  { name: 'Arne', site: 'arneclo.com' },
  { name: 'T.M.Lewin', site: 'tmlewin.co.uk' },
  { name: 'Community Clothing', site: 'communityclothing.co.uk' },
  { name: 'Lyle & Scott', site: 'www.lyleandscott.com' },
  { name: 'Brave Soul', site: 'bravesoul.co.uk' },
  { name: 'Original Penguin', site: 'www.originalpenguin.co.uk' },
  { name: 'Aubin', site: 'aubinandwills.com' },
  { name: 'Threadbare', site: 'threadbare.com' },
  { name: 'Savile Row Company', site: 'savilerowco.com' },
  { name: 'Finisterre', site: 'finisterre.com' },
  { name: 'Percival', site: 'www.percivalclo.com' },
  { name: 'Passenger', site: 'www.passenger-clothing.com' },
  { name: 'Wax London', site: 'waxlondon.com' },
  { name: 'Brakeburn', site: 'www.brakeburn.com' },
  { name: 'Saltrock', site: 'www.saltrock.com' },
  { name: 'Uskees', site: 'uskees.com' },
  { name: 'Le Strange', site: 'lestrangelondon.com' },
  { name: 'Oliver Spencer', site: 'oliverspencer.co.uk' },
  { name: 'Merc', site: 'www.merc.com' },
  { name: 'Albam', site: 'www.albamclothing.com' },
  { name: 'Represent', site: 'uk.representclo.com' },
  { name: 'SikSilk', site: 'siksilk.com' },
  { name: 'BAM', site: 'bambooclothing.co.uk' },
  { name: 'Animal', site: 'www.animal.co.uk' },
  { name: 'Alpkit', site: 'alpkit.com' },
  { name: 'Gymshark', site: 'www.gymshark.com', at: 'gymshark.myshopify.com' },
  { name: 'Jones Bootmaker', site: 'www.jonesbootmaker.com', only: 'shoes' },
  { name: 'Kickers', site: 'www.kickers.co.uk', only: 'shoes' },
  { name: 'Base London', site: 'baselondon.com', only: 'shoes' },
  { name: 'Oliver Sweeney', site: 'www.oliversweeney.com', only: 'shoes' },
  { name: 'Walk London', site: 'www.walklondonshoes.com', only: 'shoes' },
  { name: 'Allbirds', site: 'www.allbirds.co.uk', only: 'shoes' },
];

const host = ({ site }) => site.replace(/^www\./, '').split('/')[0];

// The shops to ask, the ones you buy from most first. All of them sell in the UK, in pounds.
// As in shops.js, a shop is left out only while it is a usual one, when there is a tick box to bring it back.
export function shopsToSearch({ category, others }, { countries, without }, usual = []) {
  if (!countries.includes('uk')) return [];
  const left = usual.filter((s) => without.includes(s.site)).map(host);
  const suits = (s) => !s.only || s.only === category || others.includes(wordsOf(s.name)[0]); // or it was asked for by name
  const yours = usual.map(host);
  const place = (s) => (yours.includes(host(s)) ? yours.indexOf(host(s)) : yours.length);
  return SHOPS.filter((s) => suits(s) && !left.includes(host(s))).sort((a, b) => place(a) - place(b));
}

// The lowest and highest price to look for, 0 for an open end: what was typed, or else your range.
export function pricesFor({ kind, least, most }, { prices }) {
  return least || most ? [least, most] : cleanPrices(prices)[kind] || [0, 0];
}

const QUERY = `query($words: String!, $prices: [ProductFilter!]) @inContext(country: GB) {
  search(query: $words, first: ${FROM_EACH}, types: PRODUCT, unavailableProducts: HIDE, productFilters: $prices) {
    nodes { ... on Product {
      title handle productType tags
      options(first: 3) { name optionValues { name } }
      featuredImage { url(transform: { maxWidth: 600 }) }
      priceRange { minVariantPrice { amount currencyCode } }
      compareAtPriceRange { minVariantPrice { amount } }
    } }
  }
}`;

export function requestFor(wanted, shopping) {
  const [min, max] = pricesFor(wanted, shopping);
  const price = { ...(min && { min }), ...(max && { max }) };
  return JSON.stringify({ query: QUERY, variables: { words: wanted.plain, prices: min || max ? [{ price }] : [] } });
}

// Everything that decides what the shops answer. While it stays the same, there is no need to ask again.
export const askedOf = (wanted, shopping, usual) => [requestFor(wanted, shopping), ...shopsToSearch(wanted, shopping, usual).map((s) => s.name).sort()].join();

const MENS = /\b(men|mens|man|male)\b/;
const WOMENS = /\b(women|womens|woman|female|ladies)\b/;
const CHILDS = /\b(kids?|boys?|girls?|baby(?! (?:blue|pink|yellow|green|lilac|cord|corduroy)\b)|toddlers?|juniors?|youth)\b/;
const SOCKS = /\bsocks?\b/;
const NOT_THESE = /\b(dress(?! (shirt|shoe|boot|trouser))|dresses|jumpsuit|playsuit|laces|insoles?|gift card)/;
const flat = (text) => String(text ?? '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ');

// Who a text says something is for: 'mens', 'womens', or '' when it says both or neither.
function fitIn(text) {
  const [men, women] = [MENS.test(flat(text)), WOMENS.test(flat(text))];
  return men === women ? '' : men ? 'mens' : 'womens';
}

// The surest place is the name, but "trainer socks" are not trainers, nor a "shirt dress" a shirt.
function thingIn(title, type) {
  if (SOCKS.test(flat(title))) return { category: 'socks' };
  if (NOT_THESE.test(flat(title))) return {};
  return [title, type].map(describedIn).find((d) => d.kind) || {};
}

const list = (x) => (Array.isArray(x) ? x : []);

function readProduct(shop, raw, today) {
  const price = raw?.priceRange?.minVariantPrice;
  if (price?.currencyCode !== 'GBP' || !/^[\w%-]+$/.test(raw.handle)) return null;
  const title = String(raw.title ?? '').replace(/\s*\|+\s*/g, ', ');
  const type = String(raw.productType ?? '');
  const tags = list(raw.tags).map(String);
  if (CHILDS.test(flat([title, type, ...tags].join(' ')))) return null;
  const { kind, category } = thingIn(title, type);
  // Shops put the colour in different places too.
  const choices = (options) => options.flatMap((o) => list(o?.optionValues).map((v) => v?.name));
  const colours = choices(list(raw.options).filter((o) => /colou?r/i.test(o?.name)));
  const colour = [title, raw.handle, colours.length === 1 ? colours[0] : '', ...tags.filter((t) => /^colou?r/i.test(t))]
    .map((text) => describedIn(String(text ?? '').replace(/[_-]/g, ' ')).colour).find(Boolean);
  const pick = cleanPick({
    name: title,
    url: `https://${shop.site}/products/${raw.handle}`,
    photo: raw.featuredImage?.url,
    now: Number(price.amount),
    was: Number(raw.compareAtPriceRange?.minVariantPrice?.amount),
    checked: today,
    category,
    kind,
    colour,
  });
  return pick && { ...pick, shop: shop.name, fit: fitIn(title) || fitIn(type) || fitIn(tags.join(' ')), words: wordsOf([type, raw.handle, ...tags, ...choices(list(raw.options))].join(' ')) };
}

// What a shop answered, as picks like those in Something different. Nothing in it is trusted.
export const readAnswer = (shop, json, today) => list(json?.data?.search?.nodes).map((raw) => readProduct(shop, raw, today)).filter(Boolean);

// The picks to show from every shop's answer. Those that say the very word typed come first, so "chinos"
// is not lost among other trousers, and then shops take turns, each in the order it chose itself.
export function bestPicks(answers, wanted, shopping) {
  const [least, most] = pricesFor(wanted, shopping);
  const fit = fitIn(wanted.text) || shopping.fit;
  const says = (it) => has([...wordsOf(it.name), ...it.words], wanted.kindWords);
  const ranked = answers.flatMap((picks) => {
    const fits = findPicks(picks, { ...wanted, least, most }).filter((it) => !fit || !it.fit || it.fit === fit);
    return [fits.filter(says), fits.filter((it) => !says(it))].flatMap((some, second) => some.map((it, turn) => ({ it, second, turn })));
  }).sort((a, b) => a.second - b.second || a.turn - b.turn).map(({ it }) => it);
  // A search for knitwear has no range of its own, but jumpers and cardigans may each have one.
  const prices = wanted.least || wanted.most ? {} : shopping.prices;
  return ideasToShow({ ideas: ranked, passed: shopping.passed, prices }, []);
}

// The addresses of pieces that would be there if you had not said they are not for you.
export const hiddenIn = (answers, wanted, shopping) => bestPicks(answers, wanted, { ...shopping, passed: [] }).map((it) => it.url).filter((url) => shopping.passed.includes(url));

async function ask(shop, body, today) {
  const res = await fetch(`https://${shop.at || shop.site}/api/${VERSION}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.timeout(PATIENCE),
  });
  const json = await res.json();
  if (!json?.data) throw new Error('No answer');
  return readAnswer(shop, json, today);
}

// Asks every shop at once: { answers: a list of picks from each that answered, asked: how many were asked }.
export async function searchLive(wanted, shopping, usual, today) {
  const shops = shopsToSearch(wanted, shopping, usual);
  const body = requestFor(wanted, shopping);
  const replies = await Promise.allSettled(shops.map((s) => ask(s, body, today)));
  return { answers: replies.filter((r) => r.status === 'fulfilled').map((r) => r.value), asked: shops.length };
}
