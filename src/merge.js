function requireValue(ok, source, message) {
  if (!ok) throw new TypeError(`${source}: ${message}`);
}

function record(value) {
  return value !== null && typeof value === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function dateStamp(date, source) {
  requireValue(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date), source, `invalid date ${date}`);
  const stamp = Date.parse(`${date}T00:00:00Z`);
  requireValue(Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === date, source, `invalid date ${date}`);
  return stamp;
}

function count(value, source, field) {
  requireValue(Number.isSafeInteger(value) && value >= 0, source, `invalid ${field}`);
  return value;
}

function validateCounts(counts, source) {
  requireValue(record(counts), source, 'expected a counts object');
  for (const [date, value] of Object.entries(counts)) {
    dateStamp(date, source);
    count(value, source, `count on ${date}`);
  }
  return counts;
}

export function parseGitlabCalendar(text, username) {
  const source = `GitLab ${username}`;
  requireValue(typeof text === 'string', source, 'expected JSON text');
  let counts;
  try {
    counts = JSON.parse(text);
  } catch {
    throw new TypeError(`${source}: invalid JSON`);
  }
  return validateCounts(counts, source);
}

export function mergeWrapped(github, gitlab, year, through) {
  requireValue(Number.isInteger(year) && year >= 1000 && year <= 9999, 'year', 'expected four-digit year');
  const start = `${year}-01-01`;
  const end = dateStamp(through, 'through');
  requireValue(through.startsWith(`${year}-`), 'through', 'wrong year');
  requireValue(Array.isArray(github) && github.length, 'GitHub', 'expected nonempty array');
  requireValue(Array.isArray(gitlab), 'GitLab', 'expected array');

  const totals = new Map();
  let stars = 0;
  let annual = 0;
  for (const [provider, payloads] of [['GitHub', github], ['GitLab', gitlab]]) {
    const seen = new Set();
    for (const [i, payload] of payloads.entries()) {
      const label = `${provider}[${i}]`;
      requireValue(record(payload) && typeof payload.username === 'string' && payload.username.trim(), label, 'expected username');
      const source = `${label} ${payload.username}`;
      const key = payload.username.trim().toLowerCase();
      const distinct = !seen.has(key);
      seen.add(key);
      function add(date, value) {
        if (distinct && date >= start && date <= through) {
          annual = count(annual + value, source, 'annual contribution total');
          totals.set(date, (totals.get(date) ?? 0) + value);
        }
      }

      if (provider === 'GitLab') {
        for (const [date, value] of Object.entries(validateCounts(payload.counts, source))) add(date, value);
        continue;
      }
      requireValue(payload.year === year, source, 'wrong year');
      for (const field of ['name', 'avatarUrl']) {
        requireValue(payload[field] === null || typeof payload[field] === 'string', source, `invalid ${field}`);
      }
      count(payload.stars, source, 'stars');
      if (distinct) stars = count(stars + payload.stars, source, 'star total');
      requireValue(Array.isArray(payload.languages), source, 'expected languages');
      for (const lang of payload.languages) {
        requireValue(record(lang) && typeof lang.name === 'string' && lang.name.trim() &&
          Number.isFinite(lang.size) && lang.size >= 0, source, 'invalid language');
      }
      requireValue(Array.isArray(payload.calendar), source, 'expected calendar');
      const days = new Set();
      for (const day of payload.calendar) {
        requireValue(record(day), source, 'invalid calendar entry');
        dateStamp(day.date, source);
        requireValue(!days.has(day.date), source, `duplicate date ${day.date}`);
        days.add(day.date);
        requireValue(Number.isInteger(day.weekday) && day.weekday >= 0 && day.weekday <= 6, source, 'invalid weekday');
        add(day.date, count(day.count, source, `count on ${day.date}`));
      }
    }
  }

  const calendar = [];
  for (let t = dateStamp(start, 'year'); t <= end; t += 86400000) {
    const instant = new Date(t);
    const date = instant.toISOString().slice(0, 10);
    calendar.push({ date, count: totals.get(date) ?? 0, weekday: instant.getUTCDay() });
  }
  return { ...structuredClone(github[0]), calendar, stars };
}
