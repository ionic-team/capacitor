/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "capacitor://localhost/"}
 */

import { initBridge } from '../../native-bridge';

interface FakeRequest {
  method: string;
  url: string;
  async: boolean;
  headers: Record<string, string>;
  body: unknown;
}

type Responder = (req: FakeRequest) => { status: number; body?: string; headers?: Record<string, string> };

const requests: FakeRequest[] = [];
let respond: Responder;

class FakeXHR {
  status = 0;
  responseText = '';
  private req = { headers: {} } as FakeRequest;
  private responseHeaders: Record<string, string> = {};

  open(method: string, url: string, async: boolean) {
    this.req = { method, url, async, headers: {}, body: undefined };
  }
  setRequestHeader(name: string, value: string) {
    this.req.headers[name] = value;
  }
  send(body: unknown) {
    this.req.body = body;
    requests.push(this.req);
    const res = respond(this.req);
    this.status = res.status;
    this.responseText = res.body ?? '';
    this.responseHeaders = res.headers ?? {};
  }
  getResponseHeader(name: string) {
    return this.responseHeaders[name] ?? null;
  }
}

const routeOk: Responder = (req) => ({
  status: 200,
  body: req.method === 'GET' ? 'a=1; b=2' : '',
  headers: { 'X-Capacitor-Cookies': '1' },
});

describe('document.cookie on iOS served from the app scheme', () => {
  const promptMock = jest.fn(() => 'from=prompt');
  let warn: jest.SpyInstance;

  beforeAll(() => {
    window.XMLHttpRequest = FakeXHR as any;
    window.prompt = promptMock;
    initBridge({
      webkit: { messageHandlers: { bridge: { postMessage: jest.fn() } } },
      CapacitorNativeConfig: { cookiesEnabled: true },
    });
    // The route must keep using the XHR captured at init, not whatever replaces it later.
    window.XMLHttpRequest = function () {
      throw new Error('patched XMLHttpRequest used');
    } as any;
  });

  beforeEach(() => {
    requests.length = 0;
    promptMock.mockClear();
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    warn.mockRestore();
  });

  it('reads cookies with a synchronous GET to the cookie route instead of prompt()', () => {
    respond = routeOk;

    expect(document.cookie).toBe('a=1; b=2');
    expect(requests).toEqual([
      {
        method: 'GET',
        url: '/_capacitor_cookies_',
        async: false,
        headers: { 'X-Capacitor-Cookies': '1' },
        body: null,
      },
    ]);
    expect(promptMock).not.toHaveBeenCalled();
  });

  it('writes cookies with a synchronous POST carrying the action and domain', () => {
    respond = routeOk;

    document.cookie = 'c=3; domain=example.com';
    expect(requests).toHaveLength(1);
    expect(requests[0].method).toBe('POST');
    expect(requests[0].async).toBe(false);
    expect(JSON.parse(requests[0].body as string)).toEqual({
      action: 'c=3; domain=example.com',
      domain: 'example.com',
    });
    expect(promptMock).not.toHaveBeenCalled();
  });

  it('ignores a 200 response without the route marker header', () => {
    respond = () => ({ status: 200, body: '<!doctype html>' });

    expect(document.cookie).toBe('from=prompt');
    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('stays on prompt() after the route fails, warning once', () => {
    respond = () => {
      throw new Error('should not be called again');
    };

    expect(document.cookie).toBe('from=prompt');
    document.cookie = 'd=4';
    expect(requests).toHaveLength(0);
    expect(promptMock).toHaveBeenCalledTimes(2);
    expect(warn).not.toHaveBeenCalled();
  });
});
