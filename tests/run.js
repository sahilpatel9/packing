// Runs every test file. In a browser, open tests/index.html.
// From a terminal on macOS (no Node needed), from the project folder:
//   /System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc -m tests/run.js
// With Node installed: node tests/run.js

import { results } from './harness.js';
import './rules.test.js';
import './rotation.test.js';
import './importer.test.js';
import './describe.test.js';
import './style.test.js';
import './choice.test.js';
import './shopping.test.js';
import './nextbuy.test.js';
import './shops.test.js';
import './sizes.test.js';
import './prices.test.js';
import './find.test.js';
import './live.test.js';
import './ideas.test.js';
import './update.test.js';
import './receipts.test.js';
import './check.test.js';
import './sync.test.js';

const failed = results.filter((r) => !r.ok);
const out = typeof print === 'function' ? print : console.log;

if (typeof document !== 'undefined') {
  const root = document.getElementById('results');
  const h = document.createElement('h1');
  h.textContent = failed.length ? `${failed.length} of ${results.length} tests failed` : `All ${results.length} tests passed`;
  root.append(h);
  for (const r of results) {
    const p = document.createElement('p');
    p.textContent = `${r.ok ? 'pass' : 'FAIL'}  ${r.name}${r.ok ? '' : ' — ' + r.message}`;
    p.style.color = r.ok ? 'inherit' : '#b3261e';
    root.append(p);
  }
} else {
  for (const r of results) out(`${r.ok ? 'pass' : 'FAIL'}  ${r.name}${r.ok ? '' : '\n      ' + r.message}`);
  out(failed.length ? `\n${failed.length} of ${results.length} tests failed` : `\nAll ${results.length} tests passed`);
}
