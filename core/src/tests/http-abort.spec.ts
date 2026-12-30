/**
 * @jest-environment jsdom
 */

import { initBridge } from '../../native-bridge';
import type { WindowCapacitor } from '../definitions-internal';
import { createCapacitor } from '../runtime';

const xhrMethods = ['abort', 'open', 'send', 'setRequestHeader', 'getAllResponseHeaders', 'getResponseHeader'] as const;

describe('CapacitorHttp proxied request abort', () => {
  const originals: Record<string, any> = {};
  let abortRequest: jest.Mock;
  let proxiedUrls: string[];
  let resolveFetch: (() => void)[];

  const idOf = (proxyUrl: string): string | null => new URL(proxyUrl).searchParams.get('id');

  const setUp = (platform: 'android' | 'ios', hasAbortInterface = true) => {
    abortRequest = jest.fn();
    proxiedUrls = [];
    resolveFetch = [];
    // the WebView's own fetch: records the proxy url and stays pending until the test resolves it
    (window as any).fetch = (resource: any) => {
      proxiedUrls.push(typeof resource === 'string' ? resource : (resource.url ?? resource.toString()));
      return new Promise((resolve) => resolveFetch.push(() => resolve({ ok: true })));
    };
    const win = {
      WEBVIEW_SERVER_URL: 'https://localhost',
      CapacitorHttpAndroidInterface: { isEnabled: () => true, ...(hasAbortInterface ? { abortRequest } : {}) },
      ...(platform === 'android'
        ? { androidBridge: { postMessage: (): void => {} } }
        : {
            CapacitorNativeConfig: { httpEnabled: true },
            webkit: { messageHandlers: { bridge: { postMessage: (): void => {} } } },
          }),
    } as unknown as WindowCapacitor;
    window.XMLHttpRequest.prototype.send = jest.fn();
    initBridge(win);
    createCapacitor(win);
  };

  const startFetch = async (url: string) => {
    const controller = new AbortController();
    const pending = window.fetch(url, { signal: controller.signal });
    await Promise.resolve();
    return { controller, pending };
  };

  beforeEach(() => {
    originals.fetch = window.fetch;
    originals.XMLHttpRequest = window.XMLHttpRequest;
    originals.Headers = globalThis.Headers;
    originals.Request = globalThis.Request;
    // initBridge patches the shared XHR prototype
    for (const name of xhrMethods) originals[name] = window.XMLHttpRequest.prototype[name];
    (globalThis as any).Headers = class {
      private map = new Map<string, string>();
      get(name: string) {
        return this.map.get(name.toLowerCase()) ?? null;
      }
    };
    (globalThis as any).Request = class {
      url: string;
      method: string;
      constructor(resource: string, init: any = {}) {
        this.url = resource;
        this.method = init.method ?? 'GET';
      }
    };
  });

  afterEach(() => {
    window.fetch = originals.fetch;
    window.XMLHttpRequest = originals.XMLHttpRequest;
    (globalThis as any).Headers = originals.Headers;
    (globalThis as any).Request = originals.Request;
    for (const name of xhrMethods) (window.XMLHttpRequest.prototype as any)[name] = originals[name];
  });

  it('aborts the native request when the fetch signal aborts', async () => {
    setUp('android');
    const { controller, pending } = await startFetch('https://example.com/slow');
    const id = idOf(proxiedUrls[0]);
    expect(id).toBeTruthy();

    controller.abort();
    expect(abortRequest).toHaveBeenCalledWith(id);

    resolveFetch[0]();
    await pending;
  });

  it('does not call native when the fetch settled before the abort', async () => {
    setUp('android');
    const { controller, pending } = await startFetch('https://example.com/fast');
    resolveFetch[0]();
    await pending;

    controller.abort();
    expect(abortRequest).not.toHaveBeenCalled();
  });

  it('adds no id when native has no abortRequest', async () => {
    setUp('android', false);
    const { pending } = await startFetch('https://example.com/slow');
    expect(idOf(proxiedUrls[0])).toBeNull();

    resolveFetch[0]();
    await pending;
  });

  it('aborts the native request on xhr.abort(), only once the xhr was sent', () => {
    setUp('android');
    const xhr: any = new window.XMLHttpRequest();
    xhr.open('GET', 'https://example.com/slow');
    xhr.abort();
    expect(abortRequest).not.toHaveBeenCalled();

    xhr.send();
    xhr.abort();
    expect(abortRequest).toHaveBeenCalledWith(idOf(xhr._url));
  });

  it('leaves iOS unchanged', async () => {
    setUp('ios');
    const { controller, pending } = await startFetch('https://example.com/slow');
    const xhr: any = new window.XMLHttpRequest();
    xhr.open('GET', 'https://example.com/slow');
    xhr.send();
    expect(idOf(proxiedUrls[0])).toBeNull();
    expect(idOf(xhr._url)).toBeNull();

    controller.abort();
    xhr.abort();
    expect(abortRequest).not.toHaveBeenCalled();

    resolveFetch[0]();
    await pending;
  });
});
