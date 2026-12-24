// The search bar on What to buy: understands what was typed, and finds it among Claude's picks.
// Pure functions, no browser APIs. The searches of shops are in shops.js.

import { MATERIALS } from './catalog.js';
import { describedIn } from './importer.js';
import { shopOf } from './ideas.js';

const LONGEST = 80;
const EMPTY = new Set(['a', 'an', 'the', 'and', 'or', 'in', 'of', 'for', 'with', 'to', 'some', 'men', 'mens', 'man', 'women', 'womens', 'my']);
// "under £50", "over 50 pounds", "£30 to £90" or just "£50", which means at most.
const NUMBER = '(\\d[\\d,]*(?:\\.\\d{1,2})?)(?!\\w)';
const PRICE = new RegExp(`(?:\\b(?:under|below|up to|max|less than|between|(over|above|from|more than|at least))\\s*£?|£)\\s*${NUMBER}(?:\\s*(?:-|–|to|and)\\s*£?\\s*${NUMBER})?(?:\\s*(?:pounds|quid|gbp)\\b)?`, 'i');

// "T-shirt" is one word here, so that looking for a shirt does not find it.
const wordsOf = (text) => String(text).toLowerCase().replace(/\bt[- ]?shirt/g, 'tshirt').replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
// "Striped", "stripes" and "stripe" are the same thing to look for.
const stem = (word) => word.match(/^(.{4,}?)(?:ed|es|e|s)$/)?.[1] || word;
const has = (words, wanted) => wanted.every((w) => words.some((x) => x.startsWith(stem(w))));

// The lowest and highest price typed, 0 when there is none.
function pricesIn(text) {
  const [, over, first, second] = text.match(PRICE) || [];
  const [a, b] = [first, second].map((n) => Number(String(n ?? 0).replace(/,/g, '')));
  return b ? { least: Math.min(a, b), most: Math.max(a, b) } : over ? { least: a, most: 0 } : { least: 0, most: a };
}

// What was typed, or null when there is nothing to look for.
export function readSearch(typed) {
  const text = String(typed ?? '').replace(/\s+/g, ' ').trim().slice(0, LONGEST).trim();
  if (!wordsOf(text).length) return null;
  const { kind, category, kindWord, colour, colourWord } = describedIn(text);
  const isColour = colour && colour !== 'multi'; // "striped" and "floral" are found by the word
  const used = [...wordsOf(kindWord), ...(isColour ? wordsOf(colourWord) : [])];
  return {
    text,
    kind,
    category,
    colour: isColour ? colour : '',
    ...pricesIn(text),
    kindWords: wordsOf(kindWord),
    colourWords: isColour ? wordsOf(colourWord) : [],
    others: wordsOf(text.replace(PRICE, ' ')).filter((w) => !EMPTY.has(w) && !used.some((u) => stem(u) === stem(w))),
  };
}

export function findPicks(picks, { kind, category, colour, least, most, kindWords, colourWords, others }) {
  return picks.filter((it) => {
    const name = wordsOf(it.name);
    const all = [...name, ...wordsOf(MATERIALS.find((m) => m.id === it.material)?.label || '')];
    const shop = shopOf(it); // "John Lewis" is johnlewis.com
    const sameType = it.category === category;
    return it.now >= least && (!most || it.now <= most)
      // A rugby shirt is a long-sleeve top, but its name says shirt.
      && (!category || (kind ? it.kind === kind || (sameType && has(name, kindWords)) : sameType))
      && (!colour || it.colour === colour || has(name, colourWords))
      && others.every((w) => has(all, [w]) || (w.length > 2 && shop.includes(w)));
  });
}
