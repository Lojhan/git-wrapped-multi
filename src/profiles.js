import { parseGitlabCalendar } from './merge.js';

export const SITE = 'https://git-wrapped.com';
export const WRAPPED = '/api/github/wrapped';

function login(value, provider) {
  const name = value.trim().replace(/^@/, '');
  const valid = provider === 'GitHub'
    ? name.length <= 39 && /^[a-z\d]+(?:-[a-z\d]+)*$/i.test(name)
    : /^(?=.*[a-z\d])[a-z\d._-]{1,255}$/i.test(name);
  if (!valid) throw Error(`Enter a ${provider} username, not a URL${name ? `: ${name}` : '.'}`);
  return name.toLowerCase();
}

export function calendarURL(value) {
  return `https://gitlab.com/users/${login(value, 'GitLab')}/calendar.json`;
}

export function readProfiles(githubText, rows) {
  const github = [...new Set(githubText.trim().split(/[\s,;]+/).filter(Boolean).map(s => login(s, 'GitHub')))];
  if (!github.length) throw Error('Enter at least one GitHub username. The first one goes on the card.');
  const gitlab = [];
  for (const { username, text } of rows) {
    const name = login(username, 'GitLab');
    if (gitlab.some(p => p.username === name)) throw Error(`GitLab @${name} is already listed. Remove the duplicate row.`);
    if (!text.trim()) throw Error(`GitLab @${name}: open the calendar and paste its JSON first.`);
    gitlab.push({ username: name, counts: parseGitlabCalendar(text, name) });
  }
  return { github, gitlab };
}
