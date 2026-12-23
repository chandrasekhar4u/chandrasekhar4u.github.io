# Security headers via Cloudflare

GitHub Pages cannot set custom response headers (a `_headers` file is ignored).
The page therefore ships its Content Security Policy in a
`<meta http-equiv="Content-Security-Policy">` tag, which browsers enforce.
A `<meta>` policy cannot carry everything, so the headers below should be added
in Cloudflare (kakarla.in is proxied by Cloudflare):
**Rules → Transform Rules → Modify Response Header**, hostname `kakarla.in`.
Verify afterwards at <https://securityheaders.com>.

## What the `<meta>` CSP already enforces

Hash-based strict CSP (CSP Level 3), as recommended by web.dev and by Google's
Tag Manager CSP guide (updated 2026-11-10):

- Scripts run only if they are one of the three hashed inline scripts (theme
  bootstrap, GTM loader, `main.js` loader) or are inserted by one of them
  (`'strict-dynamic'`). No `'unsafe-eval'`, no host allowlist for scripts.
  `'unsafe-inline' https:` are fallbacks for very old browsers only; browsers
  that understand hashes or `'strict-dynamic'` ignore them.
- Styles, fonts, manifest, service worker: same origin only. No inline styles.
- Images and beacons: same origin plus the Google Tag Manager / Google
  Analytics 4 endpoints from Google's guide, and `*.clarity.ms` (plus
  `c.bing.com`, which Clarity's `c.gif` redirects to) for the Microsoft Clarity tag that the GTM container (GTM-N7SV3CF) loads. If a tag is
  added to the container that sends data to another host, add that host to
  `img-src` / `connect-src` here and in `index.html`; the CI test
  `tests/csp.spec.js` loads the real container and fails on any violation.
- `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`.

`tests/csp.spec.js` fails if an inline script changes without its hash being
updated (the failure message prints the new hash), or if any violation fires.

## Headers to add in Cloudflare

| Header                       | Value                                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`    | the policy below (same as the `<meta>`, plus `frame-ancestors`)                                          |
| `X-Frame-Options`            | `DENY` (legacy browsers; `frame-ancestors` supersedes it)                                                |
| `Strict-Transport-Security`  | `max-age=31536000; includeSubDomains` (add `; preload` only after checking every subdomain serves HTTPS) |
| `X-Content-Type-Options`     | `nosniff`                                                                                                |
| `Referrer-Policy`            | `strict-origin-when-cross-origin`                                                                        |
| `Permissions-Policy`         | `camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()`                       |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                                            |

Header-only directives the `<meta>` cannot use: `frame-ancestors` (stops other
sites framing the page), `report-to` / `report-uri`, `sandbox`, and the
`Content-Security-Policy-Report-Only` header.

```
default-src 'self';
script-src 'sha256-IL7ZFoYSQj1gDWQ9FaUnZD88IhTrPCnIfN4C3G/H3Zg=' 'sha256-dhT/tAtX6Pcb5ZfSwtz8RRqmPtBPMKS2v4nLHMd3Yo4=' 'sha256-1OemphecNqRA+y9f4R6750xH/Pi1JKuEbncorSpIe6k=' 'strict-dynamic' 'unsafe-inline' https:;
style-src 'self';
img-src 'self' data: https://www.googletagmanager.com https://*.google-analytics.com https://*.g.doubleclick.net https://*.clarity.ms https://c.bing.com;
connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.google.com https://*.g.doubleclick.net https://*.clarity.ms;
font-src 'self';
manifest-src 'self';
worker-src 'self';
frame-src https://www.googletagmanager.com;
object-src 'none';
base-uri 'none';
form-action 'none';
frame-ancestors 'none'
```

When both the header and the `<meta>` are present, the browser enforces both,
so keep the two `script-src` lists identical. If an inline script in
`index.html` changes, update the hash in both places.

## Cloudflare features that inject scripts

These insert scripts into the HTML at the edge, which the strict policy blocks
(the page still works; only that feature stops):

- **Rocket Loader**: keep it off; it rewrites script tags.
- **Web Analytics** automatic setup (`static.cloudflareinsights.com`): disabled
  or replaced by GA4.
- **Bot Fight Mode / JavaScript detections** (`/cdn-cgi/challenge-platform/`).

After deploying, open kakarla.in with DevTools → Console and check for
"Refused to …" messages; none are expected.

## Cloudflare bot challenge

On 2026-12-23 the live-site check, run from GitHub's servers, received a
Cloudflare challenge page (HTTP 403, `cf-mitigated: challenge`) instead of
`/`, `/sitemap.xml`, `/manifest.webmanifest` and unknown URLs, while
`/robots.txt`, `/llms.txt`, `/humans.txt` and `/.well-known/security.txt`
were served normally. This comes from **Bot Fight Mode** or a WAF rule with a
Challenge action (Security → Bots / Security → WAF).

Cloudflare lets its verified bots through (Googlebot, Bingbot and similar), so
search indexing is not blocked by this. Anything Cloudflare does not verify
gets the challenge instead of the page: SEO audit tools, some link-preview
fetchers, uptime monitors, and the AI agents that `robots.txt` and `llms.txt`
invite. If you want those to reach the site, turn off Bot Fight Mode or narrow
the challenge rule (for example, skip it for `/sitemap.xml`). With the
challenge in place, the live-site check reports the challenged URLs as a
warning and cannot read the site's own response headers.

## Checking the live site

`.github/workflows/live-site.yml` runs `scripts/check-live-site.js` against
https://kakarla.in after every deploy of `master`, weekly, and on demand
(Actions → Live site check → Run workflow). It fails if the page, discovery
files, CSP `<meta>`, `security.txt` or 404 page are not served correctly, and
lists each header from the table above in the run summary, warning about any
that are missing.

## Not adopted

- `require-trusted-types-for 'script'`: Google Tag Manager is not compatible
  with Trusted Types enforcement.
- `upgrade-insecure-requests`: the page has no `http://` URLs.
