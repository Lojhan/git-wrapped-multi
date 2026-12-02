import { calendarURL, readProfiles, SITE } from './profiles.js';
import { installOverride } from './override.js';
import { waitForHome, showNativeSummary } from './preview.js';
import { createView } from './view.js';

function openMixer() {
  if (location.origin !== SITE) {
    alert(`Open ${SITE} in this tab, then click “Multi Wrapped” again.`);
    return;
  }
  const id = 'git-wrapped-multi-local';
  const existing = document.getElementById(id);
  if (existing) { existing.dispatchEvent(new Event('edit-profiles')); return; }

  const previousFocus = document.activeElement;
  const host = document.createElement('div');
  host.id = id;
  document.body.append(host);
  const primary = new URLSearchParams(location.search).get('u') || location.pathname.match(/^\/profiles\/([\w-]+)/)?.[1] || '';
  const ui = createView(host.attachShadow({ mode: 'open' }), primary);
  let run = null;

  function stopPreview() {
    if (run) {
      run.controller.abort();
      run.restore?.();
      clearTimeout(run.timer);
      run = null;
    }
    ui.frameSlot.replaceChildren();
    ui.viewer.hidden = true;
  }
  function close() {
    stopPreview();
    ui.dialog.close();
    host.remove();
    if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  }
  function edit() {
    if (!ui.dialog.open) ui.dialog.showModal();
  }
  function unlock() { ui.fields.disabled = ui.apply.disabled = false; }
  function cancel() {
    if (run && !run.shown) {
      stopPreview();
      unlock();
      ui.cancel.textContent = 'Close editor';
      ui.status.textContent = 'Load cancelled. Your account inputs are still here.';
    } else if (run?.shown) ui.dialog.close();
    else close();
  }
  ui.cancel.onclick = cancel;
  ui.close.onclick = close;
  ui.edit.onclick = edit;
  host.addEventListener('edit-profiles', edit);
  // Outside the shadow root, a textarea keypress looks like it came from the
  // host div. Don't let the underlying story consume spaces or arrow keys.
  host.addEventListener('keydown', e => e.stopPropagation());
  ui.form.addEventListener('input', () => { ui.status.textContent = ''; });
  ui.dialog.addEventListener('cancel', e => { e.preventDefault(); cancel(); });
  ui.rows.addEventListener('click', e => {
    const button = e.target.closest('[data-open]');
    if (!button) return;
    try {
      const row = [...ui.rows.children].find(el => el.contains(button));
      window.open(calendarURL(row.querySelector('[data-login]').value), '_blank', 'noopener,noreferrer');
    } catch (err) { ui.status.textContent = err.message; }
  });

  ui.form.addEventListener('submit', async e => {
    e.preventDefault();
    if (ui.apply.disabled) return;
    let profiles;
    try {
      profiles = readProfiles(ui.github.value, [...ui.rows.children].map(el => ({
        username: el.querySelector('[data-login]').value, text: el.querySelector('[data-counts]').value,
      })));
    } catch (err) { ui.status.textContent = err.message; return; }

    stopPreview();
    const current = run = { controller: new AbortController(), shown: false };
    const { signal } = current.controller;
    const fail = err => {
      if (run !== current) return;
      stopPreview();
      unlock();
      ui.cancel.textContent = 'Close editor';
      ui.status.textContent = err.message;
      edit();
    };
    ui.fields.disabled = ui.apply.disabled = true;
    ui.cancel.textContent = 'Cancel loading';
    ui.status.textContent = 'Opening the native recap…';
    ui.caption.textContent = 'Opening…';
    ui.viewer.hidden = false;
    const frame = document.createElement('iframe');
    frame.title = 'Combined Git Wrapped';
    frame.src = `${SITE}/`;
    ui.frameSlot.append(frame);
    try {
      const home = await waitForHome(frame, signal);
      signal.throwIfAborted();
      const left = () => fail(Error('You left the combined recap. Your inputs are here if you want to open it again.'));
      frame.addEventListener('load', () => {
        if (frame.contentDocument !== home.document) left();
      });
      home.router.events?.on('routeChangeComplete', () => {
        if (current.shown && new URLSearchParams(home.w.location.search).get('u')?.toLowerCase() !== profiles.github[0]) left();
      });
      current.timer = setTimeout(() => fail(Error('Git Wrapped did not request its recap. Its entry flow may have changed.')), 15000);
      current.restore = installOverride(home.w, profiles, {
        signal,
        progress: s => { clearTimeout(current.timer); ui.status.textContent = s; },
        failed: fail,
        ready: data => {
          current.shown = true;
          unlock();
          ui.cancel.textContent = 'Back to recap';
          const n = profiles.github.length + profiles.gitlab.length;
          const total = data.calendar.reduce((sum, d) => sum + d.count, 0);
          const quiet = profiles.gitlab.filter(p => !Object.entries(p.counts).some(([date, count]) =>
            date.startsWith(`${data.year}-`) && date <= data.calendar.at(-1).date && count > 0));
          const note = quiet.length ? ` · ${quiet.length} GitLab with 0 in ${data.year}` : '';
          ui.caption.textContent = `${total.toLocaleString()} contributions · ${n} profile${n === 1 ? '' : 's'}${note}`;
          ui.status.textContent = `Showing ${data.year} for @${data.username}. Public links still show one account.`;
          ui.dialog.close();
          ui.edit.focus({ preventScroll: true });
        },
      });
      await showNativeSummary(home, profiles.github[0]);
    } catch (err) { fail(err); }
  });
  edit();
}

openMixer();
