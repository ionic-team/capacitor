/**
 * @jest-environment jsdom
 */

import type { HttpParams } from '../core-plugins';
import { CapacitorHttpPluginWeb } from '../core-plugins';

describe('CapacitorHttp web: url params', () => {
  const url = 'https://example.com/api';
  let requestedUrls: string[];
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    requestedUrls = [];
    originalFetch = globalThis.fetch;
    (globalThis as any).fetch = jest.fn(async (requestUrl: string) => {
      requestedUrls.push(requestUrl);

      return {
        ok: true,
        status: 200,
        url: requestUrl,
        headers: {
          get: () => '',
          forEach: () => undefined,
        },
        text: async () => '',
      };
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const request = (params?: HttpParams, shouldEncodeUrlParams?: boolean) =>
    new CapacitorHttpPluginWeb().request({ url, params, shouldEncodeUrlParams });

  it('separates repeated array keys with a single ampersand', async () => {
    await request({ tags: ['javascript', 'typescript'], key: 'value' });

    expect(requestedUrls).toEqual(['https://example.com/api?tags=javascript&tags=typescript&key=value']);
  });

  it('keeps an array of one value as a single pair', async () => {
    await request({ tags: ['javascript'] });

    expect(requestedUrls).toEqual(['https://example.com/api?tags=javascript']);
  });

  it('leaves no separator behind for an empty array', async () => {
    await request({ empty: [], key: 'value' });

    expect(requestedUrls).toEqual(['https://example.com/api?key=value']);
  });

  it('encodes values unless shouldEncodeUrlParams is false', async () => {
    await request({ q: 'a b&c' });
    await request({ q: 'a b&c' }, false);

    expect(requestedUrls).toEqual(['https://example.com/api?q=a%20b%26c', 'https://example.com/api?q=a b&c']);
  });

  it('leaves the url untouched when there are no params', async () => {
    await request({});

    expect(requestedUrls).toEqual([url]);
  });
});
