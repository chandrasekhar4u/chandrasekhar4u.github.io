/**
 * Live-site check for kakarla.in, run by .github/workflows/live-site.yml.
 *
 * Fails (exit 1) on problems the repository controls once a change is deployed:
 * page or discovery files not served, CSP <meta> missing, security.txt close to
 * expiry, 404 page not served. Reports response headers that must be set in
 * Cloudflare (docs/cloudflare-security-headers.md) as warnings only.
 *
 * If Cloudflare answers with a bot challenge instead of the page, the affected
 * URLs are listed as a warning and not checked further.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ORIGIN = (process.argv[2] || 'https://kakarla.in').replace(/\/$/, '');
const errors = [];
const warnings = [];
const rows = [];
const challenged = [];

const error = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

// Markdown table cell: escape backslashes first, then pipes.
const cell = (text) => String(text).replace(/\\/g, '\\\\').replace(/\|/g, '\\|');

// Cloudflare answers a bot challenge (Bot Fight Mode or a WAF challenge rule) with
// 403/503, `cf-mitigated: challenge` and a CSP that allows challenges.cloudflare.com.
function isChallenge(res) {
  return (
    [403, 503].includes(res.status) &&
    (res.headers.get('cf-mitigated') === 'challenge' ||
      /challenges\.cloudflare\.com/.test(res.headers.get('content-security-policy') || ''))
  );
}

async function get(url, redirect = 'follow') {
  const res = await fetch(url, { redirect, headers: { 'user-agent': 'kakarla.in live-site check' } });
  const body = redirect === 'follow' ? await res.text() : '';
  const challenge = isChallenge(res);
  if (challenge) challenged.push(new URL(url).href);
  return { res, body, challenge };
}

function cspFromHtml(html) {
  const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  return m ? m[1] : null;
}

async function checkHome() {
  const { res, body, challenge } = await get(`${ORIGIN}/`);
  if (challenge) return; // the response is Cloudflare's challenge page, not the site
  if (res.status !== 200) error(`GET / returned ${res.status}`);
  if (!res.url.startsWith('https://')) error(`GET / ended on a non-HTTPS URL: ${res.url}`);

  const liveCsp = cspFromHtml(body);
  const repoCsp = cspFromHtml(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'));
  if (!liveCsp) error('Live page has no Content-Security-Policy <meta> tag');
  else if (liveCsp !== repoCsp)
    warn('Live CSP <meta> differs from the repository (expected while a change is waiting to deploy)');

  for (const [name, needle] of [
    ['Cloudflare Web Analytics', 'cloudflareinsights.com'],
    ['Cloudflare Rocket Loader', 'rocket-loader'],
    ['Cloudflare challenge script', '/cdn-cgi/challenge-platform/'],
  ]) {
    if (body.includes(needle)) warn(`${name} is injected into the page; the strict CSP blocks it`);
  }

  // Response headers that only Cloudflare can add.
  const h = res.headers;
  const headerCsp = h.get('content-security-policy') || '';
  const checks = [
    ['strict-transport-security', (v) => /max-age=\d{7,}/.test(v || '')],
    ['x-content-type-options', (v) => (v || '').toLowerCase() === 'nosniff'],
    ['referrer-policy', (v) => !!v],
    ['permissions-policy', (v) => !!v],
    ['content-security-policy', () => /frame-ancestors/.test(headerCsp)],
    ['x-frame-options', (v) => !!v || /frame-ancestors/.test(headerCsp)],
  ];
  for (const [name, ok] of checks) {
    const value = h.get(name);
    const pass = ok(value);
    rows.push([name, value ? value.slice(0, 120) : '(not set)', pass ? 'ok' : 'missing']);
    if (!pass) warn(`Response header ${name} is missing or weak (set it in Cloudflare)`);
  }
  for (const name of ['server', 'cf-cache-status', 'cache-control', 'age']) {
    if (h.get(name)) rows.push([name, h.get(name), 'info']);
  }
}

async function checkRedirects() {
  const sources = [ORIGIN.replace('https://', 'http://') + '/', ORIGIN.replace('https://', 'https://www.') + '/'];
  for (const from of sources) {
    try {
      const r = await get(from, 'manual');
      if (r.challenge) continue;
      const loc = r.res.headers.get('location') || '';
      if (![301, 308].includes(r.res.status) || !loc.startsWith(`${ORIGIN}/`)) {
        warn(`${from} answers ${r.res.status}${loc ? ` -> ${loc}` : ''} (expected a permanent redirect to ${ORIGIN}/)`);
      }
    } catch (e) {
      warn(`${from} could not be fetched: ${e.message}`);
    }
  }
}

async function checkFiles() {
  for (const file of ['/robots.txt', '/sitemap.xml', '/llms.txt', '/humans.txt', '/manifest.webmanifest']) {
    const r = await get(`${ORIGIN}${file}`);
    if (r.challenge) continue;
    if (r.res.status !== 200) {
      error(`GET ${file} returned ${r.res.status}`);
      continue;
    }
    if (file === '/robots.txt' && !/^Sitemap:\s*https:\/\/kakarla\.in\/sitemap\.xml/m.test(r.body))
      error('robots.txt does not point at the sitemap');
    if (file === '/sitemap.xml' && !r.body.includes(`<loc>${ORIGIN}/</loc>`))
      error('sitemap.xml does not list the home page');
  }

  // security.txt (RFC 9116)
  const sec = await get(`${ORIGIN}/.well-known/security.txt`);
  if (!sec.challenge) {
    if (sec.res.status !== 200) error(`security.txt returned ${sec.res.status}`);
    const expires = sec.body.match(/^Expires:\s*(\S+)/m);
    if (!expires) error('security.txt has no Expires field');
    else {
      const days = (new Date(expires[1]) - Date.now()) / 86400000;
      if (!(days > 30)) error(`security.txt expires in ${Math.floor(days)} days; renew the Expires date`);
    }
    if (!/^Contact:\s*https:\/\//m.test(sec.body)) error('security.txt has no https Contact');
  }

  // 404 page
  const missing = await get(`${ORIGIN}/this-page-does-not-exist-${Date.now()}`);
  if (!missing.challenge) {
    if (missing.res.status !== 404) error(`Unknown URL returned ${missing.res.status}, expected 404`);
    if (!/Page not found/.test(missing.body)) warn('Unknown URL did not serve the custom 404 page');
  }
}

function report() {
  if (challenged.length) {
    warn(
      `Cloudflare served a bot challenge instead of: ${[...new Set(challenged)].join(', ')}. ` +
        'Those URLs (and, for the home page, its headers) could not be checked. Crawlers, SEO tools and ' +
        'link-preview bots that Cloudflare does not treat as verified get the same challenge; see ' +
        'docs/cloudflare-security-headers.md.',
    );
  }
  const summary = [
    `## Live site check: ${ORIGIN}`,
    '',
    rows.length ? '| Header | Value | Status |\n| --- | --- | --- |' : '_Home page headers not checked._',
    ...rows.map((r) => `| \`${r[0]}\` | ${cell(r[1])} | ${r[2]} |`),
    '',
    ...errors.map((e) => `- ❌ ${e}`),
    ...warnings.map((w) => `- ⚠️ ${w}`),
    errors.length + warnings.length === 0 ? '- ✅ No problems found' : '',
  ].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  console.log(summary);
  for (const w of warnings) console.log(`::warning::${w}`);
  for (const e of errors) console.log(`::error::${e}`);
  process.exitCode = errors.length ? 1 : 0;
}

(async () => {
  try {
    await checkHome();
    await checkRedirects();
    await checkFiles();
  } catch (e) {
    error(`Check crashed: ${e.message}`);
  }
  report();
})();
