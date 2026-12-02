import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeWrapped, parseGitlabCalendar } from '../src/merge.js';

const day = (date, count) => ({ date, count, weekday: 0 });
const primary = {
  username: 'Jo', name: 'Jo A.', avatarUrl: null, year: 2024, stars: 9,
  languages: [{ name: 'JS', size: 98.5 }], extra: { native: true },
  calendar: [day('2023-12-31', 4), day('2024-02-29', 3), day('2024-03-01', 6)],
};
const merge = (gh, gl = []) => mergeWrapped(gh, gl, 2024, '2024-02-29');

test('dense inclusive UTC calendar, distinct accounts per service, primary metadata', () => {
  const second = { ...primary, username: 'other', languages: [], stars: 2 };
  const gl = { username: 'jo', counts: { '2024-01-01': 7, '2024-02-29': 1, '2024-03-01': 5 } };
  const inputs = [[primary, { ...primary, username: 'JO' }, second], [gl, { ...gl, username: 'Jo' }]];
  const before = structuredClone(inputs);
  const result = merge(...inputs);
  assert.deepEqual(inputs, before);
  assert.equal(result.calendar.length, 60);
  assert.deepEqual(result.calendar[0], { date: '2024-01-01', count: 7, weekday: 1 });
  assert.deepEqual(result.calendar[1], { date: '2024-01-02', count: 0, weekday: 2 });
  assert.deepEqual(result.calendar.at(-1), { date: '2024-02-29', count: 7, weekday: 4 });
  assert.deepEqual(result, { ...primary, stars: 11, calendar: result.calendar });
  assert.notEqual(result.languages, primary.languages);
  assert.notEqual(result.extra, primary.extra);
});

test('invalid GitHub entries are attributed, even outside range or in duplicates', () => {
  for (const patch of [
    { stars: undefined }, { languages: null }, { languages: [{ name: 'JS', size: NaN }] },
    { year: 2023 }, { calendar: {} }, { calendar: [day('2023-02-29', 1)] },
    { calendar: [day('2024-01-01', 2), day('2024-01-01', 3)] },
    ...[-1, 1.1, Infinity, '0'].map(n => ({ calendar: [day('2024-03-02', n)] })),
  ]) assert.throws(() => merge([primary, { ...primary, ...patch }]), /GitHub.*Jo/);
  assert.throws(() => merge([]), /GitHub/);
});

test('rejects an unrepresentable annual total even if every day is a safe integer', () => {
  assert.throws(() => merge([primary], [{ username: 'large', counts: { '2024-01-01': Number.MAX_SAFE_INTEGER } }]),
    /GitLab.*large.*annual/);
});

test('GitLab JSON accepts sparse maps only; direct callers receive the same validation', () => {
  assert.deepEqual(parseGitlabCalendar('{}', 'sam'), {});
  assert.deepEqual(parseGitlabCalendar('{"2024-02-29":2}', 'sam'), { '2024-02-29': 2 });
  for (const text of ['not JSON', '[]', 'null', '{"message":"server error"}',
    '{"2024-2-01":1}', '{"2024-04-31":1}', '{"2024-01-01":-1}', '{"2024-01-01":"2"}']) {
    assert.throws(() => parseGitlabCalendar(text, 'sam'), /GitLab.*sam/);
  }
  for (const counts of [undefined, [], { '2024-01-01': NaN }, { '2024-04-01': 0.5 }]) {
    assert.throws(() => merge([primary], [{ username: 'sam', counts }]), /GitLab.*sam/);
  }
});
