// Reads a Markdown list of clothes into inventory items. Pure functions, no browser APIs.
//
// Two layouts are understood, and can be mixed in one file:
//   1. A table with a header row: | Name | Type | Kind | Colour | Material | Warmth | Good for | Qty |
//   2. Headings naming a type, with bullets under them:
//        ## Tops
//        - White T-shirt x3 (cotton, casual)
// Anything left blank is worked out from the item's name where possible.

import { CATEGORIES, COLOURS, MATERIALS, WARMTHS, TAGS, KINDS } from './catalog.js';

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---- Vocabularies: each maps an id to the words that mean it.
const CATEGORY_WORDS = {
  top: ['top', 'tops', 'shirts', 't shirts', 'tees'],
  bottom: ['bottom', 'bottoms', 'trousers', 'pants', 'legwear'],
  midlayer: ['midlayer', 'midlayers', 'mid layer', 'mid layers', 'jumper', 'jumpers', 'sweaters', 'knitwear', 'layers'],
  outerwear: ['outerwear', 'coat', 'coats', 'jacket', 'jackets'],
  shoes: ['shoe', 'shoes', 'footwear'],
  activewear: ['activewear', 'sportswear', 'gym', 'gym kit', 'workout', 'sports kit'],
  swimwear: ['swimwear', 'swim'],
  underwear: ['underwear'],
  socks: ['socks'],
  sleepwear: ['sleepwear', 'nightwear', 'pyjamas', 'pajamas'],
  accessory: ['accessory', 'accessories'],
};
const KIND_WORDS = {
  tshirt: ['t shirt', 't shirts', 'tshirt', 'tshirts', 'tee', 'tees'],
  polo: ['polo', 'polos', 'polo shirt', 'polo shirts'],
  shirt: ['shirt', 'shirts', 'button down', 'blouse'],
  longsleeve: ['long sleeve', 'long sleeves', 'long sleeve top', 'longsleeve', 'henley'],
  tank: ['tank', 'tank top', 'vest', 'singlet'],
  jeans: ['jeans'],
  trousers: ['trousers', 'chinos', 'pants', 'slacks', 'joggers'],
  shorts: ['shorts'],
  skirt: ['skirt', 'skirts'],
  leggings: ['leggings', 'tights'],
  jumper: ['jumper', 'jumpers', 'sweater', 'sweaters', 'pullover', 'sweatshirt', 'crewneck'],
  cardigan: ['cardigan', 'cardigans'],
  hoodie: ['hoodie', 'hoodies', 'hoody'],
  fleecetop: ['fleece'],
  overshirt: ['overshirt', 'shacket'],
  rainjacket: ['rain jacket', 'raincoat', 'rain coat', 'waterproof jacket', 'shell jacket', 'anorak'],
  lightjacket: ['light jacket', 'jacket', 'bomber', 'windbreaker'],
  coat: ['coat', 'overcoat', 'parka', 'trench', 'trench coat'],
  puffer: ['puffer', 'puffer jacket', 'down jacket', 'padded jacket'],
  blazer: ['blazer', 'suit jacket', 'sport coat'],
  trainers: ['trainers', 'sneakers', 'running shoes', 'runners'],
  everyday: ['everyday shoes', 'casual shoes', 'shoes'],
  boots: ['boots', 'chelsea boots'],
  sandals: ['sandals', 'flip flops', 'sliders', 'slides'],
  smartshoes: ['smart shoes', 'dress shoes', 'oxfords', 'brogues', 'loafers', 'heels'],
  hikingboots: ['hiking boots', 'walking boots', 'hiking shoes', 'trail shoes'],
  activetop: ['sports top', 'gym top', 'running top', 'workout top', 'sports bra', 'sports bras'],
  activebottom: ['gym shorts', 'running shorts', 'sports shorts', 'gym leggings', 'sports leggings', 'running tights'],
  swimshorts: ['swim shorts', 'swimming trunks', 'trunks', 'board shorts', 'boardshorts'],
  swimsuit: ['swimsuit', 'bikini', 'swimming costume'],
  hat: ['hat', 'cap', 'beanie'],
  gloves: ['gloves'],
  scarf: ['scarf'],
  belt: ['belt'],
  bag: ['bag', 'backpack', 'tote'],
  sunglasses: ['sunglasses', 'shades'],
};
// Words that give away a type which has no kinds of its own.
const TYPE_HINTS = {
  underwear: ['underwear', 'boxers', 'briefs', 'knickers', 'bra', 'bras'],
  socks: ['socks', 'sock'],
  sleepwear: ['pyjamas', 'pajamas', 'pjs', 'nightdress', 'nightshirt'],
};
const COLOUR_WORDS = {
  black: ['black'],
  white: ['white', 'off white'],
  grey: ['grey', 'gray', 'charcoal'],
  navy: ['navy', 'navy blue'],
  blue: ['blue', 'light blue', 'sky blue'],
  green: ['green', 'olive'],
  brown: ['brown', 'tan'],
  beige: ['beige', 'cream', 'stone', 'sand', 'khaki'],
  red: ['red', 'burgundy', 'maroon'],
  pink: ['pink'],
  purple: ['purple', 'lilac'],
  yellow: ['yellow', 'mustard'],
  orange: ['orange'],
  multi: ['multi', 'multicolour', 'multicolor', 'patterned', 'striped', 'floral', 'print'],
};
const MATERIAL_WORDS = {
  cotton: ['cotton'],
  linen: ['linen'],
  wool: ['wool', 'woollen', 'merino', 'cashmere'],
  denim: ['denim'],
  synthetic: ['synthetic', 'polyester', 'nylon', 'quick dry', 'technical'],
  fleece: ['fleece'],
  down: ['down'],
  leather: ['leather', 'suede'],
};
const WARMTH_WORDS = {
  light: ['light', 'lightweight', 'thin', 'summer'],
  mid: ['mid', 'medium', 'midweight'],
  warm: ['warm', 'heavy', 'thick', 'winter'],
};
const TAG_WORDS = {
  casual: ['casual'],
  smart: ['smart', 'formal', 'work', 'office', 'dressy'],
  active: ['active', 'sport', 'sports', 'gym', 'running', 'hiking'],
  waterproof: ['waterproof', 'water resistant', 'rain'],
};

const KIND_CATEGORY = Object.fromEntries(Object.entries(KINDS).flatMap(([cat, kinds]) => kinds.map((k) => [k.id, cat])));

// Display labels count as words too, so "Wool or merino" or "Coats and jackets" are recognised.
function withLabels(words, list) {
  const out = Object.fromEntries(Object.entries(words).map(([id, w]) => [id, [...w]]));
  for (const { id, label } of list) (out[id] ||= []).push(norm(label));
  return out;
}
const VOCAB = {
  category: withLabels(CATEGORY_WORDS, CATEGORIES),
  kind: withLabels(KIND_WORDS, Object.values(KINDS).flat()),
  colour: withLabels(COLOUR_WORDS, COLOURS),
  material: withLabels(MATERIAL_WORDS, MATERIALS),
  warmth: withLabels(WARMTH_WORDS, WARMTHS),
  tag: withLabels(TAG_WORDS, TAGS),
  hint: TYPE_HINTS,
};

// The whole text is exactly one of the words.
function exact(vocab, text) {
  const t = norm(text);
  for (const [id, words] of Object.entries(vocab)) if (words.includes(t)) return id;
  return '';
}

// The longest word found inside the text wins; on a tie, the one nearer the end
// ("fleece jumper" is a jumper, "denim jacket" is a jacket).
function within(vocab, text) {
  const t = ` ${norm(text)} `;
  let best = null;
  for (const [id, words] of Object.entries(vocab)) {
    for (const word of words) {
      const at = t.lastIndexOf(` ${word} `);
      if (at < 0) continue;
      if (!best || word.length > best.word.length || (word.length === best.word.length && at > best.at)) best = { id, word, at };
    }
  }
  return best;
}

// Things that come in pairs, which shops often name in the singular: "slim fit chino".
const paired = (text) => norm(text).replace(/\b(chino|trouser|jean|trainer|sneaker|boot|loafer|brogue|sandal|shoe)\b/g, '$1s');

// The kind and colour that typed words describe, and the words that say so. "Coats" is read as "coat".
// With no kind, the wider type is read instead, such as "tops" or "knitwear".
export function describedIn(text) {
  const kind = within(VOCAB.kind, text) || within(VOCAB.kind, norm(text).replace(/s\b/g, '')) || within(VOCAB.kind, paired(text));
  const type = kind ? null : within(VOCAB.category, text) || within(VOCAB.hint, text);
  const colour = within(VOCAB.colour, text);
  return { kind: kind?.id || '', category: kind ? KIND_CATEGORY[kind.id] : type?.id || '', kindWord: (kind || type)?.word || '', colour: colour?.id || '', colourWord: colour?.word || '' };
}

// Which half of a sports outfit a name describes: 'activetop', 'activebottom', or '' when it says
// both or neither ("Padel top and shorts", "Dri-FIT").
const wordsFor = (category, active) => [...KINDS[category].flatMap((k) => VOCAB.kind[k.id]), ...VOCAB.kind[active]];
const HALVES = {
  activetop: [...wordsFor('top', 'activetop'), 'top', 'tops', 'jersey', 'jerseys', 'bra', 'bras'],
  activebottom: [...wordsFor('bottom', 'activebottom'), 'bottom', 'bottoms', 'skort', 'skorts'],
};
// "High-top", "mid-top" and "low-top" describe shoes, so their "top" is not a piece of clothing.
const withoutShoeTops = (text) => text.replace(/\b(high|hi|mid|low) tops?\b/g, ' ');
const SET = /\b(sets?|kits?|outfits?|tracksuits?)\b/;
function halvesIn(name) {
  const t = ` ${withoutShoeTops(norm(name))} `;
  return Object.keys(HALVES).filter((id) => HALVES[id].some((word) => t.includes(` ${word} `)));
}
function activewearKind(name) {
  const found = halvesIn(name);
  return found.length === 1 ? found[0] : '';
}

// The kinds to match a piece of clothing by. Activewear saved without one is judged by its name:
// a set is both halves of an outfit, and 'other' is neither (sports socks, a running jacket).
export function kindsToMatch(item) {
  if (item.kind || item.category !== 'activewear') return [item.kind];
  const halves = halvesIn(item.name);
  if (halves.length) return halves;
  const name = norm(item.name);
  if (withoutShoeTops(name) !== name) return ['other'];
  const kind = within(VOCAB.kind, item.name);
  const elsewhere = kind && !['top', 'bottom', 'activewear'].includes(KIND_CATEGORY[kind.id]);
  if (elsewhere || (!kind && within(VOCAB.hint, item.name))) return ['other'];
  return SET.test(name) ? Object.keys(HALVES) : [''];
}

function parseQty(text) {
  const n = parseInt(String(text).replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) ? Math.min(99, Math.max(1, n)) : 1;
}

// Turns loosely filled fields into a complete item, or returns a reason it cannot.
export function readClothes(raw, headingCategory) {
  const name = String(raw.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!name) return { reason: 'no name' };

  // Claude gives a kind by the app's own id, such as "lightjacket"; a list gives it in words.
  let kind = raw.kind ? (Object.hasOwn(KIND_CATEGORY, raw.kind) && raw.kind) || exact(VOCAB.kind, raw.kind) || within(VOCAB.kind, raw.kind)?.id || '' : '';
  const nameKind = within(VOCAB.kind, name);
  let category = raw.category ? exact(VOCAB.category, raw.category) || within(VOCAB.category, raw.category)?.id || '' : '';
  category ||= headingCategory || '';
  if (!kind && nameKind && (!category || KIND_CATEGORY[nameKind.id] === category)) kind = nameKind.id;
  category ||= (kind && KIND_CATEGORY[kind]) || within(VOCAB.hint, name)?.id || '';
  if (!category) return { reason: 'no type given. Put it under a heading such as "## Tops", or fill in the Type column' };
  if (kind && KIND_CATEGORY[kind] !== category) kind = '';
  // "Running T-shirt" under Activewear is an active top, not an everyday T-shirt.
  if (category === 'activewear' && !(raw.kind && kind)) kind = activewearKind(name);

  // Colour and material are read from the name ("button-down shirt" is not made of down).
  const rest = norm(name).replace(/\bbutton down\b/, ' ');
  const colour = raw.colour ? exact(VOCAB.colour, raw.colour) || within(VOCAB.colour, raw.colour)?.id || '' : within(VOCAB.colour, rest)?.id || '';
  let material = raw.material ? exact(VOCAB.material, raw.material) || within(VOCAB.material, raw.material)?.id || '' : within(VOCAB.material, rest)?.id || '';
  if (!material && kind === 'jeans') material = 'denim';

  let warmth = raw.warmth ? exact(VOCAB.warmth, raw.warmth) || within(VOCAB.warmth, raw.warmth)?.id || '' : '';
  if (!warmth) {
    if (['tshirt', 'tank', 'polo', 'shorts', 'skirt', 'sandals', 'swimshorts', 'swimsuit'].includes(kind) || material === 'linen') warmth = 'light';
    else if (['puffer', 'coat', 'fleecetop'].includes(kind) || ['wool', 'down', 'fleece'].includes(material)) warmth = 'warm';
    else warmth = 'mid';
  }

  let tags = [...new Set(String(raw.tags || '').split(/[,;/&]|\band\b/).map((t) => exact(VOCAB.tag, t)).filter(Boolean))];
  const kindImplies = Object.values(KINDS).flat().find((k) => k.id === kind)?.implies;
  if (!tags.length && !kindImplies && category !== 'activewear') tags = ['casual'];

  return { item: { name, category, kind, colour, material, warmth, tags, qty: raw.qty ? parseQty(raw.qty) : 1 } };
}

const HEADER_WORDS = {
  name: ['name', 'item', 'what', 'clothing', 'description'],
  category: ['type', 'category', 'section'],
  kind: ['kind', 'style', 'item kind'],
  colour: ['colour', 'color'],
  material: ['material', 'fabric'],
  warmth: ['warmth', 'weight'],
  tags: ['good for', 'tags', 'use', 'occasion', 'suitable for'],
  qty: ['qty', 'quantity', 'count', 'how many', 'number', 'owned'],
};

// "White T-shirt x3 (cotton, casual)" → fields. Details in brackets are sorted by what they are.
function parseBullet(text) {
  const raw = { tags: '' };
  let body = text.replace(/^\[[ xX]\]\s*/, '');
  body = body.replace(/\(([^)]*)\)/g, (_, inside) => {
    for (const part of inside.split(/[,;]/).map((p) => p.trim()).filter(Boolean)) {
      if (/^(x|×|qty)?\s*\d+\s*(x|×)?$/i.test(part)) raw.qty = part;
      else if (exact(VOCAB.colour, part)) raw.colour = part;
      else if (exact(VOCAB.material, part)) raw.material = part;
      else if (exact(VOCAB.kind, part)) raw.kind = part;
      else if (exact(VOCAB.tag, part)) raw.tags += `${part},`;
      else if (exact(VOCAB.warmth, part)) raw.warmth = part;
    }
    return ' ';
  });
  // "x3", "3x" or a leading "3 " all mean how many.
  body = body.replace(/(?:^|\s)(?:x|×)\s?(\d+)\b|\b(\d+)\s?(?:x|×)(?=\s|$)|^(\d{1,2})\s+(?=[a-z])/i, (_, a, b, c) => { raw.qty = a || b || c; return ' '; });
  raw.name = body.replace(/[*_`]/g, '').trim();
  return raw;
}

export function parseClothesMarkdown(text) {
  const items = [];
  const skipped = [];
  let heading = '';
  let columns = null;

  String(text).split(/\r?\n/).forEach((line, i) => {
    const t = line.trim();
    const add = (raw, shown, under = heading) => {
      const { item, reason } = readClothes(raw, under);
      if (item) items.push(item);
      else skipped.push({ line: i + 1, text: shown.slice(0, 80), reason });
    };

    if (!t.startsWith('|')) columns = null;
    if (/^#{1,6}\s/.test(t)) {
      const title = t.replace(/^#+\s*/, '');
      heading = exact(VOCAB.category, title) || within(VOCAB.category, title)?.id || '';
    } else if (t.startsWith('|')) {
      const cells = t.replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) return; // the |---|---| row
      if (!columns) {
        columns = cells.map((c) => exact(HEADER_WORDS, c));
        if (!columns.includes('name')) columns = null; // not a clothes table
        return;
      }
      const raw = {};
      columns.forEach((field, c) => { if (field && cells[c]) raw[field] = cells[c]; });
      // A table with its own Type column speaks for itself; the heading above it does not apply.
      if (Object.keys(raw).length) add(raw, raw.name || t, columns.includes('category') ? '' : heading);
    } else if (/^([-*+]|\d+[.)])\s+/.test(t)) {
      const body = t.replace(/^([-*+]|\d+[.)])\s+/, '');
      add(parseBullet(body), body);
    }
  });
  return { items, skipped };
}

// A starter file, built from the live vocabularies so it never lists a value the app does not know.
export function clothesTemplate() {
  const list = (xs) => xs.map((x) => x.label).join(', ');
  // Plain paragraphs, not bullets: bullets in this file are read as clothes.
  const kinds = CATEGORIES.filter((c) => KINDS[c.id]).map((c) => `${c.label}: ${list(KINDS[c.id])}`).join('\n\n');
  return `# My clothes

Replace the examples below with your own clothes, using either layout (or both),
then choose this file under "Add many at once".

Only the name is required. Anything left blank is worked out from the name where possible:
"Navy merino jumper" is read as a navy, wool jumper.

## Layout 1: a table

| Name | Type | Kind | Colour | Material | Warmth | Good for | Qty |
|---|---|---|---|---|---|---|---|
| White T-shirt | Tops | T-shirt | White | Cotton | Light | Casual | 3 |
| Oxford shirt | Tops | Shirt | Blue | Cotton | Medium | Smart | 2 |
| Dark jeans | Bottoms | Jeans | Navy | Denim | Medium | Casual | 2 |
| Navy merino jumper | | | | | | | 1 |

## Layout 2: headings and bullets

Put each item under a heading that names its type. Add "x3" for how many, and details in brackets.

## Shoes
- White trainers
- Brown leather boots (smart)

## Coats and jackets
- Black rain jacket (synthetic, waterproof)

## Socks
- Black socks x8

## Values the app knows

Type: ${list(CATEGORIES)}

Colour: ${list(COLOURS)}

Material: ${list(MATERIALS)}

Warmth: ${list(WARMTHS)}

Good for (one or more, separated by commas): ${list(TAGS)}

Kind, by type:

${kinds}
`;
}
