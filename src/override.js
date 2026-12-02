import { mergeWrapped } from './merge.js';
import { SITE, WRAPPED } from './profiles.js';

// The real client requests its current edition first, then the previous year
// for an optional comparison. Do not touch cards, avatars or other users.
function requestedYear(input, init, base, primary) {
  if ((init?.method ?? input?.method ?? 'GET').toUpperCase() !== 'GET') return null;
  let url;
  try { url = new URL(input?.url ?? input, base); } catch { return null; }
  const year = url.searchParams.get('year');
  return url.origin === SITE && url.pathname === WRAPPED &&
    url.searchParams.get('username')?.toLowerCase() === primary && /^[1-9]\d{3}$/.test(year)
    ? Number(year) : null;
}

function shiftDay(iso, days) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

async function readGithub(fetchOriginal, username, year, signal) {
  const url = new URL(WRAPPED, SITE);
  url.search = new URLSearchParams({ username, year });
  try {
    const res = await fetchOriginal(url.href, {
      credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    });
    if (!res.ok) throw Error(`HTTP ${res.status}${res.status === 429 ? ' (rate limit; try later)' : ''}`);
    // Parse in our realm, not the iframe's. The merger consumes plain JSON.
    const data = JSON.parse(await res.text());
    if (data?.username?.toLowerCase() !== username) throw Error('unexpected account in response');
    return data;
  } catch (e) {
    throw Error(`GitHub @${username} (${year}): ${e.message}`);
  }
}

export function installOverride(win, profiles, { signal, progress, ready, failed, today = () => new Date().toISOString().slice(0, 10) }) {
  const original = win.fetch;
  const raw = original.bind(win);
  const Reply = win.Response;
  const json = (body, status = 200) => new Reply(JSON.stringify(body), {
    status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
  const results = new Map();
  let edition;

  async function combine(year) {
    const now = today();
    const current = Number(now.slice(0, 4));
    if (year > current) throw Error(`The requested ${year} recap is in the future. Check your device date.`);
    if (profiles.gitlab.length && year !== current) {
      throw Error(`GitLab’s rolling year can't supply the full ${year} recap. Remove GitLab accounts to view that edition.`);
    }
    const tomorrow = shiftDay(now, 1);
    const oldest = shiftDay(now, -375); // allow timezone and calendar-week margins
    for (const { username, counts } of profiles.gitlab) {
      if (Object.keys(counts).some(d => d < oldest || d > tomorrow)) {
        throw Error(`GitLab @${username}: dates outside a fresh rolling calendar. Open the calendar again or check your device date.`);
      }
    }
    const all = [];
    // Sequential public reads are deliberate: no burst against Wrapped's API.
    for (const username of profiles.github) {
      signal.throwIfAborted();
      if (year === edition) progress(`Loading GitHub @${username} (${all.length + 1}/${profiles.github.length})…`);
      all.push(await readGithub(raw, username, year, signal));
    }
    // A provider's local date can be one day ahead of UTC. Keep actual
    // contributions on that date without adding empty future days to streaks.
    let through = year === current ? now : `${year}-12-31`;
    if (tomorrow.startsWith(`${year}-`) && (
      profiles.gitlab.some(p => p.counts[tomorrow] > 0) ||
      all.some(p => Array.isArray(p.calendar) && p.calendar.some(d => d?.date === tomorrow && d.count > 0))
    )) through = tomorrow;
    const data = mergeWrapped(all, profiles.gitlab, year, through);
    if (!signal.aborted && year === edition) ready(data);
    return data;
  }

  async function hook(input, init) {
    const year = requestedYear(input, init, win.location.href, profiles.github[0]);
    if (year === null || (edition !== undefined && year !== edition && year !== edition - 1)) {
      return original.apply(this, arguments);
    }
    edition ??= year;
    if (year === edition - 1 && profiles.gitlab.length) {
      return json({ error: 'No full previous-year GitLab calendar for comparison.' }, 404);
    }
    // Share data, never a Response body: each caller can read/clone it normally.
    if (!results.has(year)) results.set(year, combine(year));
    try {
      return json(await results.get(year));
    } catch (e) {
      if (!signal.aborted && year === edition) failed(e);
      return json({ error: e.message }, 502);
    }
  }

  win.fetch = hook;
  return () => {
    // A WindowProxy may already point at a different, cross-origin document.
    // Its old hook is gone; closing the viewer must still work.
    try {
      if (win.fetch === hook) win.fetch = original;
    } catch (e) { if (e.name !== 'SecurityError') throw e; }
  };
}
