/**
 * @jest-environment jsdom
 */

import { initBridge } from '../../native-bridge';
import type { WindowCapacitor } from '../definitions-internal';
import { createCapacitor } from '../runtime';

const xhrMethods = ['abort', 'open', 'send', 'setRequestHeader', 'getAllResponseHeaders', 'getResponseHeader'] as const;

describe('CapacitorHttp proxied request abort', () => {
  const originals: Record<string, any> = {};
  const originalXhrMethods: Record<string, any> = {};
  const globals = ['Headers', 'Request', 'Response'];
  let win: WindowCapacitor;
  let abortRequest: jest.Mock;
  let proxiedUrls: string[];
  let resolveFetch: (() => void)[];

  const idOf = (proxyUrl: string): string | null => new URL(proxyUrl).searchParams.get('id');

  const setUp = (platform: 'android' | 'ios', hasAbortInterface = true) => {
    abortRequest = jest.fn();
    proxiedUrls = [];
    resolveFetch = [];
    // the web view's own fetch: records the proxy url and stays pending until the test settles it
    (window as any).fetch = (resource: any) => {
      proxiedUrls.push(typeof resource === 'string' ? resource : (resource.url ?? resource.toString()));
      return new Promise((resolve) => resolveFetch.push(() => resolve({ ok: true })));
    };
    win = {
      WEBVIEW_SERVER_URL: 'https://localhost',
      CapacitorHttpAndroidInterface: {
        isEnabled: () => true,
        ...(hasAbortInterface ? { abortRequest } : {}),
      },
      ...(platform === 'android'
        ? { androidBridge: { postMessage: (): void => {} } }
        : {
            CapacitorNativeConfig: { httpEnabled: true },
            webkit: { messageHandlers: { bridge: { postMessage: (): void => {} } } },
          }),
    } as any;
    window.XMLHttpRequest.prototype.send = jest.fn();
    initBridge(win);
    createCapacitor(win);
  };

  beforeEach(() => {
    for (const name of globals) originals[name] = (globalThis as any)[name];
    originals.fetch = window.fetch;
    originals.XMLHttpRequest = window.XMLHttpRequest;
    // initBridge patches the shared prototype, so restore it between tests
    for (const name of xhrMethods) originalXhrMethods[name] = window.XMLHttpRequest.prototype[name];
    (globalThis as any).Headers = class {
      private map = new Map<string, string>();
      constructor(init?: Record<string, string>) {
        for (const [k, v] of Object.entries(init ?? {})) this.map.set(k.toLowerCase(), v);
      }
      get(name: string) {
        return this.map.get(name.toLowerCase()) ?? null;
      }
      entries() {
        return this.map.entries();
      }
    };
    (globalThis as any).Request = class {
      url: string;
      method: string;
      headers: any;
      signal?: AbortSignal;
      constructor(resource: any, init: any = {}) {
        this.url = typeof resource === 'string' ? resource : (resource.url ?? resource.toString());
        this.method = init.method ?? resource.method ?? 'GET';
        this.headers = new (globalThis as any).Headers(init.headers);
        this.signal = init.signal ?? resource.signal;
      }
    };
  });

  afterEach(() => {
    for (const name of globals) (globalThis as any)[name] = originals[name];
    window.fetch = originals.fetch;
    window.XMLHttpRequest = originals.XMLHttpRequest;
    for (const name of xhrMethods) (window.XMLHttpRequest.prototype as any)[name] = originalXhrMethods[name];
  });

  it('aborts the native connection when the fetch signal aborts', async () => {
    setUp('android');
    const controller = new AbortController();
    const pending = window.fetch('https://example.com/slow', { signal: controller.signal });
    await Promise.resolve();

    const id = idOf(proxiedUrls[0]);
    expect(id).toBeTruthy();
    expect(new URL(proxiedUrls[0]).searchParams.get('u')).toBe('https://example.com/slow');
    expect(abortRequest).not.toHaveBeenCalled();

    controller.abort();
    expect(abortRequest).toHaveBeenCalledTimes(1);
    expect(abortRequest).toHaveBeenCalledWith(id);

    resolveFetch[0]();
    await pending;
  });

  it('aborts for a URL resource and a Request resource, with a distinct id per request', async () => {
    setUp('android');
    const first = new AbortController();
    const second = new AbortController();
    const a = window.fetch(new URL('https://example.com/a'), { signal: first.signal });
    const b = window.fetch(new (globalThis as any).Request('https://example.com/b', { signal: second.signal }));
    await Promise.resolve();

    expect(idOf(proxiedUrls[0])).not.toBe(idOf(proxiedUrls[1]));
    second.abort();
    expect(abortRequest).toHaveBeenCalledTimes(1);
    expect(abortRequest).toHaveBeenCalledWith(idOf(proxiedUrls[1]));
    first.abort();
    expect(abortRequest).toHaveBeenLastCalledWith(idOf(proxiedUrls[0]));

    resolveFetch.forEach((resolve) => resolve());
    await Promise.all([a, b]);
  });

  it('does not call native when the request settled before the abort', async () => {
    setUp('android');
    const controller = new AbortController();
    const pending = window.fetch('https://example.com/fast', { signal: controller.signal });
    await Promise.resolve();
    resolveFetch[0]();
    await pending;

    controller.abort();
    expect(abortRequest).not.toHaveBeenCalled();
  });

  it('adds no request id and ignores aborts without the native interface method', async () => {
    setUp('android', false);
    const controller = new AbortController();
    const pending = window.fetch('https://example.com/slow', { signal: controller.signal });
    await Promise.resolve();
    expect(idOf(proxiedUrls[0])).toBeNull();
    controller.abort();
    resolveFetch[0]();
    await pending;
  });

  it('leaves the iOS proxy url unchanged', async () => {
    setUp('ios');
    const controller = new AbortController();
    const pending = window.fetch('https://example.com/slow', { signal: controller.signal });
    await Promise.resolve();
    expect(new URL(proxiedUrls[0]).searchParams.get('u')).toBe('https://example.com/slow');
    expect(idOf(proxiedUrls[0])).toBeNull();
    controller.abort();
    expect(abortRequest).not.toHaveBeenCalled();
    resolveFetch[0]();
    await pending;
  });

  const sentXhr = (url: string) => {
    const xhr: any = new window.XMLHttpRequest();
    xhr.open('GET', url);
    xhr.send();
    return xhr;
  };
  // the real readyState is a getter on the prototype, so shadow it to place the request in a state
  const setReadyState = (xhr: any, value: number) =>
    Object.defineProperty(xhr, 'readyState', { value, configurable: true });

  it('aborts the native connection on xhr.abort()', () => {
    setUp('android');
    const xhr = sentXhr('https://example.com/slow');
    const id = idOf(xhr._url);
    expect(id).toBeTruthy();

    xhr.abort();
    expect(abortRequest).toHaveBeenCalledTimes(1);
    expect(abortRequest).toHaveBeenCalledWith(id);
  });

  it('does not call native for an xhr that was not sent, or that already got its headers', () => {
    setUp('android');
    const unsent: any = new window.XMLHttpRequest();
    unsent.open('GET', 'https://example.com/slow');
    unsent.abort();
    unsent.send();
    expect(abortRequest).not.toHaveBeenCalled();

    const answered = sentXhr('https://example.com/fast');
    setReadyState(answered, 2);
    answered.dispatchEvent(new Event('readystatechange'));
    answered.abort();
    answered.open('GET', 'https://example.com/again');
    expect(abortRequest).not.toHaveBeenCalled();
  });

  it('does not call native when the xhr times out after it got its headers', () => {
    setUp('android');
    const xhr = sentXhr('https://example.com/slow-body');
    setReadyState(xhr, 2);
    xhr.dispatchEvent(new Event('readystatechange'));
    setReadyState(xhr, 4);
    xhr.dispatchEvent(new Event('timeout'));
    expect(abortRequest).not.toHaveBeenCalled();
  });

  it('aborts the native connection when the xhr times out, and when it is opened again in flight', () => {
    setUp('android');
    const xhr = sentXhr('https://example.com/slow');
    const first = idOf(xhr._url);
    setReadyState(xhr, 4);
    xhr.dispatchEvent(new Event('timeout'));
    expect(abortRequest).toHaveBeenCalledTimes(1);
    expect(abortRequest).toHaveBeenLastCalledWith(first);

    setReadyState(xhr, 1);
    xhr.open('GET', 'https://example.com/other');
    xhr.send();
    const second = idOf(xhr._url);
    expect(second).not.toBe(first);
    xhr.open('GET', 'https://example.com/third');
    expect(abortRequest).toHaveBeenCalledTimes(2);
    expect(abortRequest).toHaveBeenLastCalledWith(second);
  });

  it('creates no id for urls that are not proxied', async () => {
    setUp('android');
    const controller = new AbortController();
    const pending = window.fetch('data:text/plain,hi', { signal: controller.signal });
    await Promise.resolve();
    controller.abort();
    expect(abortRequest).not.toHaveBeenCalled();
    resolveFetch[0]();
    await pending;

    const xhr: any = new window.XMLHttpRequest();
    xhr.open('GET', 'blob:https://localhost/abc');
    xhr.abort();
    expect(abortRequest).not.toHaveBeenCalled();
  });

  it('leaves the iOS xhr proxy url unchanged', () => {
    setUp('ios');
    const xhr: any = new window.XMLHttpRequest();
    xhr.open('GET', 'https://example.com/slow');
    expect(new URL(xhr._url).searchParams.get('u')).toBe('https://example.com/slow');
    expect(idOf(xhr._url)).toBeNull();
    xhr.send();
    xhr.abort();
    xhr.dispatchEvent(new Event('timeout'));
    expect(abortRequest).not.toHaveBeenCalled();
  });
});
