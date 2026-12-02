import { SITE } from './profiles.js';

// A fresh home page has no cached recap. An SSR form alone is NOT proof of
// hydration: submitting it too early would hard-navigate and lose the hook.
export function waitForHome(frame, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearInterval(poll);
      clearTimeout(timer);
      signal.removeEventListener('abort', aborted);
    };
    const aborted = () => { stop(); reject(signal.reason); };
    const poll = setInterval(() => {
      try {
        const w = frame.contentWindow;
        if (w?.location.origin !== SITE) return;
        const router = w.next?.router;
        if (router?.isReady && typeof router.replace === 'function' &&
            w.document.querySelector('form input[aria-label="GitHub username"]')) {
          stop(); resolve({ w, router, document: w.document });
        }
      } catch { /* A blocked/cross-origin frame is not a usable recap. */ }
    }, 80);
    const timer = setTimeout(() => {
      stop(); reject(Error('Git Wrapped’s start page did not become ready. Check your connection or frame blocker and try again.'));
    }, 30000);
    signal.addEventListener('abort', aborted, { once: true });
    if (signal.aborted) aborted();
  });
}

export function showNativeSummary({ router }, username) {
  return router.replace(`/?u=${encodeURIComponent(username)}&s=summary`, undefined, { shallow: true, scroll: false });
}
