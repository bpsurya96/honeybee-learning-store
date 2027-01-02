import type { Page } from '@playwright/test';

export interface ConsoleIssue {
  type: 'pageerror' | 'console.error';
  text: string;
  url: string;
}

export interface ConsoleMonitor {
  issues: ConsoleIssue[];
  getUnexpected: () => ConsoleIssue[];
  clear: () => void;
}

/** Patterns caused purely by the safety guard aborting blocked analytics/trackers. */
const IGNORED_ERROR_PATTERNS = [
  /ERR_BLOCKED_BY_CLIENT/i,
  /Failed to load resource: net::ERR_FAILED/i,
  /googletagmanager\.com/i,
  /google-analytics\.com/i,
  /connect\.facebook\.net/i,
  /facebook\.com/i,
];

export function attachConsoleMonitor(page: Page): ConsoleMonitor {
  const issues: ConsoleIssue[] = [];

  page.on('pageerror', (err) => {
    issues.push({
      type: 'pageerror',
      text: err.message || String(err),
      url: page.url(),
    });
  });

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      issues.push({
        type: 'console.error',
        text: msg.text(),
        url: page.url(),
      });
    }
  });

  return {
    issues,
    getUnexpected() {
      return issues.filter(
        (issue) => !IGNORED_ERROR_PATTERNS.some((pat) => pat.test(issue.text)),
      );
    },
    clear() {
      issues.length = 0;
    },
  };
}
