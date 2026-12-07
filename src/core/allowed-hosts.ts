import type { BrowserName } from './target-config.ts';

const NON_NETWORK_PROTOCOLS = new Set(['data:', 'blob:', 'about:']);

export interface RouteLike {
  request(): { url(): string };
  continue(): Promise<void> | void;
  abort(errorCode?: string): Promise<void> | void;
}

/**
 * Decides whether a request may go out. An empty list turns the guard off.
 * Hosts include the port when the URL has one, so "shop.example.com:8443" is
 * different from "shop.example.com".
 */
export function isHostAllowed(url: string, allowedHosts: string[]): boolean {
  if (allowedHosts.length === 0) {
    return true;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (NON_NETWORK_PROTOCOLS.has(parsed.protocol)) {
    return true;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }
  return allowedHosts.includes(parsed.host.toLowerCase());
}

/**
 * Builds a Playwright route handler that aborts requests to hosts outside the list.
 * WebKit treats `blockedbyclient` as a cancelled request and tells the page nothing,
 * so it gets `accessdenied`, which it reports as a failure.
 */
export function createRouteHandler(allowedHosts: string[], browserName: BrowserName) {
  const errorCode = browserName === 'webkit' ? 'accessdenied' : 'blockedbyclient';
  return (route: RouteLike): Promise<void> | void => {
    if (isHostAllowed(route.request().url(), allowedHosts)) {
      return route.continue();
    }
    return route.abort(errorCode);
  };
}
