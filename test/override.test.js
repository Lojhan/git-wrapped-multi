import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarURL, readProfiles, SITE, WRAPPED } from '../src/profiles.js';
import { installOverride } from '../src/override.js';

const url = (username, year) => `${SITE}${WRAPPED}?${new URLSearchParams({ username, year })}`;
const sample = (username, year) => ({
  username, year, name: username, avatarUrl: null, stars: 3,
  calendar: [{ date: `${year}-01-01`, count: 5, weekday: 4 }], languages: [],
});
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });

function harness(gl = [], responder = (name, year) => json(sample(name, year))) {
  const calls = [], successes = [], failures = [], controller = new AbortController();
  const original = async function (input, init) {
    calls.push([input, init, this]);
    if (!init?.signal) return new Response('untouched');
    assert.equal(init.credentials, 'omit');
    const params = new URL(input).searchParams;
    return responder(params.get('username'), Number(params.get('year')));
  };
  const win = { Response, location: new URL(SITE), fetch: original };
  const undo = installOverride(win, { github: ['one', 'two'], gitlab: gl }, {
    signal: controller.signal, today: () => '2026-01-03', progress: () => {},
    ready: data => successes.push(data), failed: e => failures.push(e.message),
  });
  return { win, calls, successes, failures, undo, original, controller };
}

test('normalizes GitHub handles; distinguishes services and rejects ambiguous GitLab rows', () => {
  assert.deepEqual(readProfiles(' @One,two one\nthree ;TWO ', [{ username: '@oNe', text: '{}' }]), {
    github: ['one', 'two', 'three'], gitlab: [{ username: 'one', counts: {} }],
  });
  assert.equal(calendarURL('@Work.Name'), 'https://gitlab.com/users/work.name/calendar.json');
  for (const name of ['', '..', '../name', 'a/b', 'https://bad.example']) assert.throws(() => calendarURL(name));
  for (const name of ['', 'a--b', 'https://github.com/abc']) assert.throws(() => readProfiles(name, []));
  assert.throws(() => readProfiles('a', [{ username: 'b', text: '' }]), /paste/i);
  assert.throws(() => readProfiles('a', ['b', 'B'].map(username => ({ username, text: '{}' }))), /duplicate/i);
});

test('uses original fetch once per source, returns independent readable native-shaped responses', async () => {
  const h = harness([{ username: 'one', counts: { '2026-01-02': 7 } }]);
  const responses = await Promise.all([h.win.fetch(new Request(url('ONE', 2026))), h.win.fetch(new URL(url('one', 2026)))]);
  const a = await responses[0].clone().json();
  assert.deepEqual(await responses[0].json(), await responses[1].json());
  assert.deepEqual(a.calendar.map(d => d.count), [10, 7, 0]);
  assert.equal(a.stars, 6);
  assert.equal(responses[0].headers.get('Content-Type'), 'application/json');
  assert.deepEqual(h.calls.map(c => c[0]), [url('one', 2026), url('two', 2026)]);
  assert.equal(h.successes.length, 1);
  const previous = await h.win.fetch(url('one', 2025));
  assert.equal(previous.status, 404);
  assert.equal(h.calls.length, 2); // No partial single-account year comparison.
});

test('other fetches keep their input/init, receiver and response; restoring removes only our hook', async () => {
  const h = harness();
  await h.win.fetch(url('one', 2026));
  const post = { method: 'POST' };
  for (const [input, init] of [
    [url('one', 2026), post], [url('else', 2026)], [url('one', 'bad')], [url('one', 2023)],
    [`https://elsewhere.example${WRAPPED}?username=one&year=2026`],
    [`${SITE}${WRAPPED}-card?username=one&year=2026`], ['/relative'],
  ]) {
    assert.equal(await (await h.win.fetch(input, init)).text(), 'untouched');
    assert.deepEqual(h.calls.at(-1), [input, init, h.win]);
  }
  h.undo();
  assert.equal(h.win.fetch, h.original);
  const h2 = harness(), replacement = () => {};
  h2.win.fetch = replacement;
  h2.undo();
  assert.equal(h2.win.fetch, replacement);
});

test('previous-year comparison with GitHub only uses all the same accounts', async () => {
  const h = harness();
  await h.win.fetch(url('one', 2026));
  const previous = await (await h.win.fetch(url('one', 2025))).json();
  assert.equal(previous.year, 2025);
  assert.equal(previous.calendar.length, 365);
  assert.equal(previous.calendar[0].count, 10);
  assert.equal(h.successes.length, 1);
});

test('upstream failures and impossible GitLab coverage never become partial successes', async () => {
  for (const response of [json({}, 429), json(sample('unexpected', 2026)), new Response('<html>')]) {
    const h = harness([], (name, year) => name === 'two' ? response : json(sample(name, year)));
    assert.equal((await h.win.fetch(url('one', 2026))).status, 502);
    assert.equal(h.successes.length, 0);
    assert.match(h.failures[0], /GitHub @two \(2026\)/);
  }
  const h = harness([{ username: 'x', counts: {} }]);
  assert.equal((await h.win.fetch(url('one', 2024))).status, 502);
  assert.match(h.failures[0], /rolling year/);
  assert.equal(h.calls.length, 0);
});

test('rejects detectably stale imports, but includes actual activity on the next local date', async () => {
  for (const date of ['2024-06-01', '2026-02-01']) {
    const h = harness([{ username: 'stale', counts: { [date]: 10 } }]);
    assert.equal((await h.win.fetch(url('one', 2026))).status, 502);
    assert.match(h.failures[0], /@stale.*fresh rolling calendar/);
    assert.equal(h.calls.length, 0);
  }
  const h = harness([{ username: 'ahead', counts: { '2026-01-04': 2 } }]);
  const d = await (await h.win.fetch(url('one', 2026))).json();
  assert.deepEqual(d.calendar.at(-1), { date: '2026-01-04', count: 2, weekday: 0 });
});
