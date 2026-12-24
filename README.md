# Coffee-Tech — custom JS & CSS (Netlify CDN)

Static assets for Coffee-Tech custom code. Source of truth: this GitHub repo. See `cdn-manifest.json` for jsDelivr URLs (`cdn.jsdelivr.net/gh/MAKETHECUT/coffeetech@main/...`) used to preview before updating production CDN links in Webflow.

## Layout

| Path | Role |
|------|------|
| `style.css` | Main site styles (loaded in Webflow head) |
| `head-init.js` | Early boot: loader, audit path, Webflow script preloads |
| `footer-bootstrap.js` | Loaded from global symbol — chains GSAP + `script.js` |
| `script.js` | App logic (animations, components, etc.) |
| `gsap.min.js`, `scrolltrigger.min.js`, `splittext.min.js` | GSAP bundle (loaded by footer-bootstrap) |
| `product-in-action.*` | Product “in action” section (prototype / product pages) |
| `webflow-custom-code/` | Copy-paste sources for Webflow (not served as URLs) |

## Webflow wiring

1. **Site Settings → Custom code → Head** — paste from `webflow-custom-code/site-settings-head.html` (or sync via Webflow MCP).
2. **Global symbol** — styles/scripts embeds in `symbol-global-*.html`.
3. After deploy, bump cache-bust query params in Webflow (`?v=…` on `style.css`; `ASSET_V` in `footer-bootstrap.js` for JS).

## Deploy

Netlify: publish directory = repository root. Push to `main` should trigger a deploy if the site is connected to this repo.

## Local preview

Open `ctech-product-section` prototypes with `file://` or a static server; `footer-bootstrap.js` loads local copies when the hostname is not production.