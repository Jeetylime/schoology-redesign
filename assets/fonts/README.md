# Optional fonts

The extension works without any files in this folder. The **Readable** and
**Dyslexia-friendly** font settings first use a copy installed on your device,
then these files if present, then a similar system font (Verdana, Comic Sans,
Segoe UI, …).

To bundle the fonts, put these exact file names here and reload the extension
on `chrome://extensions`:

| Setting | Files |
| --- | --- |
| Readable | `AtkinsonHyperlegible-Regular.woff2`, `AtkinsonHyperlegible-Bold.woff2` |
| Dyslexia-friendly | `OpenDyslexic-Regular.woff2`, `OpenDyslexic-Bold.woff2` |

Both families are free under the SIL Open Font License 1.1:

- Atkinson Hyperlegible — Braille Institute of America (available from Google Fonts)
- OpenDyslexic — Abbie Gonzalez (opendyslexic.org)

If you only have `.ttf`/`.otf` files, convert them to `.woff2` or install them
on your device instead; installed fonts are picked up automatically.

The `@font-face` rules that load these files are in `styles/fonts.css`
(content script) and `options/options.css` (settings preview).
