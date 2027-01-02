import type { Page } from '@playwright/test';

export interface NetworkFailure {
  method: string;
  url: string;
  status: number | null;
  failureText: string | null;
}

export interface NetworkMonitor {
  failures: NetworkFailure[];
  getUnexpectedFailures: () => NetworkFailure[];
  clear: () => void;
}

const IGNORED_HOST_PATTERNS = [
  /googletagmanager\.com/i,
  /google-analytics\.com/i,
  /analytics\.google\.com/i,
  /doubleclick\.net/i,
  /connect\.facebook\.net/i,
  /facebook\.com/i,
  /fbcdn\.net/i,
  /fonts\.googleapis\.com/i,
  /fonts\.gstatic\.com/i,
];

export function attachNetworkMonitor(page: Page): NetworkMonitor {
  const failures: NetworkFailure[] = [];

  page.on('response', (res) => {
    if (res.status() >= 400) {
      failures.push({
        method: res.request().method(),
        url: res.url(),
        status: res.status(),
        failureText: res.statusText() || null,
      });
    }
  });

  page.on('requestfailed', (req) => {
    const errText = req.failure()?.errorText || null;
    if (errText && errText.startsWith('net::ERR_BLOCKED_BY_CLIENT')) return;
    if (errText === 'net::ERR_ABORTED') return;
    failures.push({
      method: req.method(),
      url: req.url(),
      status: null,
      failureText: errText,
    });
  });

  return {
    failures,
    getUnexpectedFailures() {
      return failures.filter(
        (f) => !IGNORED_HOST_PATTERNS.some((pat) => pat.test(f.url)),
      );
    },
    clear() {
      failures.length = 0;
    },
  };
}
