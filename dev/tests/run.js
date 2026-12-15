#!/usr/bin/env node
/*
 * Run dev/tests/specs.js in Node:   node dev/tests/run.js
 * The extension's scripts load into a sandbox with a minimal stand-in for
 * the page (document, sessionStorage, chrome.storage). Tests marked
 * dom: true need a real DOMParser and are skipped here; the browser page
 * (dev/tests/index.html) runs them.
 */
'use strict';

const vm = require('vm');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const FILES = [
  'dev/tests/fixture-schools.js',
  'shared/settings.js',
  'content/core.js',
  'content/course-names.js',
  'content/schedule.js',
  'content/school-submit.js',
  'shared/feed-parse.js',
  'content/search-brain.js',
  'dev/tests/specs.js'
];

const stub = () => ({
  setAttribute() {}, removeAttribute() {}, toggleAttribute() {}, getAttribute() { return null; }, hasAttribute() { return false; },
  classList: { add() {}, remove() {}, toggle() {} }, style: {}, append() {}, appendChild() {}, dataset: {}
});
const session = new Map();
const sandbox = {
  console, setTimeout, clearTimeout, setInterval, clearInterval, Intl, URL, URLSearchParams, AbortController, performance,
  sessionStorage: { getItem: (k) => (session.has(k) ? session.get(k) : null), setItem: (k, v) => session.set(k, String(v)), removeItem: (k) => session.delete(k) },
  document: {
    hidden: false, addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    documentElement: stub(), head: stub(), body: stub(), createElement: stub, querySelector: () => null, querySelectorAll: () => []
  },
  location: { pathname: '/home', origin: 'https://schoology.wcasd.net', href: 'https://schoology.wcasd.net/home' },
  navigator: { userAgent: 'node' },
  CustomEvent: class { constructor(type) { this.type = type; } },
  chrome: { storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } }, runtime: { id: 'test' } }
};
sandbox.globalThis = sandbox;
sandbox.window = sandbox;
vm.createContext(sandbox);

for (const file of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), sandbox, { filename: file });

let pass = 0;
let fail = 0;
let skip = 0;
for (const spec of sandbox.SGYR_TESTS) {
  if (spec.dom && typeof sandbox.DOMParser === 'undefined') { skip += 1; console.log('  - ' + spec.name + ' (browser only)'); continue; }
  const problems = [];
  const t = {
    eq(actual, expected, label) { if (actual !== expected) problems.push((label || 'value') + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); },
    ok(value, label) { if (!value) problems.push((label || 'check') + ' failed'); }
  };
  try { spec.fn(t); } catch (err) { problems.push('threw: ' + (err && err.stack || err)); }
  if (problems.length) { fail += 1; console.log('  ✗ ' + spec.name); for (const p of problems) console.log('      ' + p); } else { pass += 1; console.log('  ✓ ' + spec.name); }
}
console.log('\n' + pass + ' passed, ' + fail + ' failed' + (skip ? ', ' + skip + ' browser-only skipped' : ''));
process.exit(fail ? 1 : 0);
