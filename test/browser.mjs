// Offline app contract test. Playwright serves this fixture at the production
// origin inside an isolated browser context; no requests reach either service.
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const base = 'https://git-wrapped.com';
const year = new Date().getUTCFullYear();
const install = new URL('../docs/index.html', import.meta.url);
const fixture = `<!doctype html><html lang="en"><title>Wrapped fixture</title>
<body><h1>Git Wrapped</h1><form><label>GitHub username<input name="username" aria-label="GitHub username"></label><button>Unwrap</button></form><output></output><a href="https://away.example/">Leave recap</a>
<script>
  const year = ${year}, form = document.querySelector('form'), input = document.querySelector('input');
  async function render(name) {
    const api = y => '/api/github/wrapped?username=' + encodeURIComponent(name) + '&year=' + y;
    const r = await fetch(api(year)), d = await r.json();
    if (!r.ok) return;
    document.querySelector('output').textContent = d.username + ': ' + d.calendar.reduce((a,b)=>a+b.count,0) + ' contributions; ' + d.stars + ' stars';
    document.body.dataset.previous = (await fetch(api(year - 1))).status;
  }
  if (location.search) render(new URLSearchParams(location.search).get('u'));
  window.addEventListener('keydown', e => {
    if (e.key === ' ' && !['INPUT','TEXTAREA'].includes(e.target.tagName)) e.preventDefault();
  });
  function hydrate() {
    form.onsubmit = e => { e.preventDefault(); render(input.value); };
    window.next = {router:{isReady:true,replace(u) {
      document.body.dataset.entry = 'router';
      history.replaceState(null,'',u); return render(new URL(u,location.origin).searchParams.get('u'));
    }}};
  }
  if (sessionStorage.getItem('cold-home')) setTimeout(hydrate, 400); else hydrate();
</script></body></html>`;

const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
try {
  const context = await browser.newContext({ viewport: { width: 960, height: 720 }, locale: 'en-US' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(install.href);
  const href = await page.getByRole('link', { name: 'Multi Wrapped' }).getAttribute('href');
  assert.match(href, /^javascript:/);
  assert.equal(href, (await readFile(new URL('../bookmarklet.txt', import.meta.url), 'utf8')).trim());
  const artifact = new URL('../.scratch/', import.meta.url);
  await mkdir(artifact, { recursive: true });

  const requests = [];
  let releaseSlowRequest;
  await context.route('https://**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin === 'https://gitlab.com' && u.pathname === '/users/mirror/calendar.json')
      return route.fulfill({ json: { [`${year}-01-01`]: 4 } });
    if (u.origin === 'https://away.example') return route.fulfill({ contentType: 'text/html', body: 'Left recap' });
    if (u.origin !== base) return route.abort();
    if (u.pathname === '/') return route.fulfill({ contentType: 'text/html', body: fixture });
    if (u.pathname !== '/api/github/wrapped') return route.fulfill({ status: 404, body: 'not found' });
    const username = u.searchParams.get('username'), y = Number(u.searchParams.get('year'));
    requests.push([username, y]);
    if (username === 'slow') {
      releaseSlowRequest = () => route.abort().catch(() => {});
      return;
    }
    if (!['base', 'work'].includes(username)) return route.fulfill({ status: 404, json: { error: 'unknown user' } });
    return route.fulfill({ json: {
      username, year: y, name: username, avatarUrl: null, stars: 5, languages: [],
      calendar: [{ date: `${y}-01-01`, count: username === 'base' ? 2 : 8, weekday: 4 }],
    } });
  });
  await page.goto(`${base}/?u=base&s=summary`);
  await page.getByText('base: 2 contributions; 5 stars').waitFor();
  await page.locator('body[data-previous="200"]').waitFor();
  const activate = () => page.evaluate(url => { location.href = url; }, href);
  await activate();
  const dialog = page.getByRole('dialog', { name: 'Combine your profiles' });
  const github = dialog.getByLabel('GitHub usernames');
  const apply = dialog.getByRole('button', { name: 'Open combined Wrapped' });
  await dialog.waitFor();
  assert.equal(await github.inputValue(), 'base');
  await activate();
  assert.equal(await page.locator('#git-wrapped-multi-local').count(), 1);

  await github.fill('@base,');
  await github.press('Space');
  assert.equal(await github.inputValue(), '@base, ');
  await github.pressSequentially('work BASE');
  await dialog.getByRole('button', { name: 'Add GitLab account' }).click();
  await dialog.getByLabel('GitLab username').fill('mirror');
  await apply.click();
  await dialog.getByText(/paste its JSON first/).waitFor();
  const popupPromise = context.waitForEvent('page');
  await dialog.getByRole('button', { name: 'Open calendar' }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState();
  assert.equal(popup.url(), 'https://gitlab.com/users/mirror/calendar.json');
  const calendar = await popup.locator('pre').textContent();
  await popup.close();
  await dialog.getByLabel('Calendar JSON').fill(calendar);

  // Test a short mobile viewport as well as a desktop summary.
  await page.setViewportSize({ width: 360, height: 540 });
  assert.equal(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth && d.clientHeight < innerHeight), true);
  await dialog.getByRole('button', { name: 'Add GitLab account' }).click();
  assert.equal(await dialog.getByLabel('GitLab username').count(), 2);
  await dialog.getByRole('button', { name: 'Remove account' }).last().click();
  await page.screenshot({ path: fileURLToPath(new URL('mobile-editor.png', artifact)) });
  await page.setViewportSize({ width: 960, height: 720 });
  const before = requests.length;
  await apply.click();
  const frame = page.frameLocator('iframe[title="Combined Git Wrapped"]');
  await frame.getByText('base: 14 contributions; 10 stars').waitFor();
  await frame.locator('body[data-previous="404"]').waitFor();
  await page.getByText('14 contributions · 3 profiles', { exact: true }).waitFor();
  assert.deepEqual(requests.slice(before), [['base', year], ['work', year]]);
  assert.match(await page.locator('body > output').innerText(), /base: 2 contributions/);

  // Reconfigure the live mix. A load failure must not quietly show the base.
  await page.getByRole('button', { name: 'Edit accounts' }).click();
  await github.fill('base, missing');
  await apply.click();
  await dialog.getByText(/GitHub @missing.*HTTP 404/).waitFor();
  assert.equal(await page.locator('iframe[title="Combined Git Wrapped"]').count(), 0);
  await github.fill('base');
  await dialog.getByRole('button', { name: 'Remove account' }).click();
  await page.evaluate(() => sessionStorage.setItem('cold-home', '1'));
  await apply.click();
  await frame.getByText('base: 2 contributions; 5 stars').waitFor();
  await frame.locator('body[data-previous="200"][data-entry="router"]').waitFor();
  await frame.getByRole('link', { name: 'Leave recap' }).click();
  await dialog.getByText(/You left the combined recap/).waitFor();
  assert.equal(await github.inputValue(), 'base');
  await dialog.getByRole('button', { name: 'Close editor' }).click();
  assert.equal(await page.locator('#git-wrapped-multi-local').count(), 0);
  assert.equal(page.url(), `${base}/?u=base&s=summary`);
  // Parent document and future requests still see the unmodified site.
  const count = await page.evaluate(async y =>
    (await (await fetch(`/api/github/wrapped?username=base&year=${y}`)).json()).calendar[0].count, year);
  assert.equal(count, 2);
  // Starting on home and cancelling while the source is still in flight.
  await page.goto(`${base}/`);
  await activate();
  assert.equal(await github.inputValue(), '');
  await github.fill('slow');
  const pending = page.waitForRequest(r => r.url().includes('username=slow'));
  await apply.click();
  await pending;
  await dialog.getByRole('button', { name: 'Cancel loading' }).click();
  await releaseSlowRequest();
  assert.equal(await github.inputValue(), 'slow');
  await dialog.getByText(/Load cancelled/).waitFor();
  assert.equal(await apply.isEnabled(), true);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#git-wrapped-multi-local').count(), 0);
  console.log('Browser OK: Pages installer, home/cached summary, GitLab import, mobile layout, native merge, slow hydration, retry, navigation, cancellation and cleanup.');
} finally {
  await browser.close();
}
