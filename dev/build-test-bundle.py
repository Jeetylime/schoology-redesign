#!/usr/bin/env python3
"""
Build a single-file test bundle of the extension for live-page testing.

The bundle contains every content-script stylesheet and script listed in
manifest.json (in manifest order) plus a tiny in-page stand-in for the
`chrome.storage` / `chrome.runtime` APIs (backed by sessionStorage).

It lets the redesign be exercised on the real, signed-in Schoology page
without installing the extension, e.g. by evaluating the bundle from
DevTools. It is a development aid only and is not used by the extension.

Usage:
    python3 dev/build-test-bundle.py            # writes dev/out/sgyr-test-bundle.js
"""

import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "dev" / "out" / "sgyr-test-bundle.js"

SHIM = r"""
  // --- chrome.* stand-in (test only) -------------------------------------
  try { if (window.SGYR && window.SGYR.bootstrap) window.SGYR.bootstrap.standDown('test re-inject'); } catch (e) {}
  document.querySelectorAll('style[data-sgyr-test]').forEach((s) => s.remove());
  try { delete window.SGYR; } catch (e) { window.SGYR = undefined; }
  const KEY = '__sgyrTestStorage';
  const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const listeners = new Set();
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const local = {
    async get(keys) {
      const all = read();
      if (keys == null) return all;
      const list = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const out = {};
      for (const k of list) if (k in all) out[k] = clone(all[k]);
      return out;
    },
    async set(obj) {
      const all = read();
      const changes = {};
      for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: all[k], newValue: clone(v) }; all[k] = clone(v); }
      sessionStorage.setItem(KEY, JSON.stringify(all));
      for (const fn of listeners) setTimeout(() => fn(changes, 'local'), 0);
    },
    async remove(keys) {
      const all = read();
      for (const k of [].concat(keys)) delete all[k];
      sessionStorage.setItem(KEY, JSON.stringify(all));
    }
  };
  window.chrome = window.chrome || {};
  window.chrome.storage = { local, onChanged: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) } };
  window.chrome.runtime = { id: 'sgyr-test', sendMessage: (m) => { console.info('[sgyr-test] sendMessage', m); return Promise.resolve({ ok: true }); }, getURL: (p) => p, getManifest: () => ({ version: window.__sgyrTestVersion || '1.0.0', version_name: (window.__sgyrTestVersion || '1.0.0') + ' · test' }) };
"""


def main():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    cs = manifest["content_scripts"][0]
    css = "\n".join((ROOT / p).read_text() for p in cs["css"])
    # Fonts are not bundled in test mode; keep local() sources only.
    css = re.sub(r',\s*url\("chrome-extension://[^)]*\)\s*format\("woff2"\)', "", css)
    js = "\n".join(f"/* ---- {p} ---- */\n" + (ROOT / p).read_text() for p in cs["js"])
    bundle = (
        "(() => {\n"
        + SHIM
        + "  const style = document.createElement('style');\n"
        + "  style.setAttribute('data-sgyr-test', '');\n"
        + "  style.textContent = " + json.dumps(css) + ";\n"
        # Insert first so Schoology's own sheets win specificity ties, as they
        # may in the real extension.
        + "  (document.head || document.documentElement).prepend(style);\n"
        + "})();\n"
        + js
        + "\n"
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(bundle)
    print(f"wrote {OUT.relative_to(ROOT)} ({len(bundle) // 1024} KB)")


if __name__ == "__main__":
    main()
