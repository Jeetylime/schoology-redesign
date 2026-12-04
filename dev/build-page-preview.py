#!/usr/bin/env python3
"""
Build self-contained previews of the popup and options pages for testing
outside Chrome's extension context (dev aid only).

Inlines every <link rel="stylesheet"> and <script src> and adds a small
in-memory stand-in for chrome.storage / chrome.runtime.

Usage:  python3 dev/build-page-preview.py   -> dev/out/{popup,options}-preview.html
"""

import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "dev" / "out"

SHIM = """<script>
(() => {
  const data = {};
  const listeners = new Set();
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  window.chrome = {
    storage: {
      local: {
        async get(k) { const out = {}; for (const key of [].concat(k)) if (key in data) out[key] = clone(data[key]); return out; },
        async set(o) { const ch = {}; for (const [k, v] of Object.entries(o)) { ch[k] = { oldValue: data[k], newValue: clone(v) }; data[k] = clone(v); } listeners.forEach((fn) => setTimeout(() => fn(ch, 'local'))); },
        async remove(k) { for (const key of [].concat(k)) delete data[key]; }
      },
      onChanged: { addListener: (fn) => listeners.add(fn), removeListener: (fn) => listeners.delete(fn) }
    },
    runtime: { id: 'preview', getManifest: () => ({ version: '1.0.0', version_name: '1.0.0 · preview' }), openOptionsPage() { console.info('[preview] openOptionsPage'); }, sendMessage() { return Promise.resolve(); } }
  };
})();
</script>"""


def inline(page: pathlib.Path) -> str:
    html = page.read_text()
    base = page.parent

    def css(match):
        path = (base / match.group(1)).resolve()
        return "<style>\n" + path.read_text().replace("__MSG_@@extension_id__", "preview") + "\n</style>"

    def js(match):
        path = (base / match.group(1)).resolve()
        return "<script>\n" + path.read_text() + "\n</script>"

    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)
    html = re.sub(r'<script src="([^"]+)"></script>', js, html)
    html = html.replace("<head>", "<head>\n" + SHIM, 1)
    # Icons: point at the real files so the preview shows them.
    html = html.replace('src="../assets/', 'src="../../assets/')
    # "What's new" reads the changelog relative to the page.
    html = html.replace("fetch('../CHANGELOG.md'", "fetch('../../CHANGELOG.md'")
    return html


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name in ("popup/popup.html", "options/options.html"):
        page = ROOT / name
        target = OUT / (page.stem + "-preview.html")
        target.write_text(inline(page))
        print(f"wrote {target.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
