/**
 * @jest-environment jsdom
 */

import { CapacitorCookiesPluginWeb } from '../core-plugins';

describe('CapacitorCookiesPluginWeb.getCookies', () => {
  const plugin = new CapacitorCookiesPluginWeb();

  const setDocumentCookie = (value: string) => {
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => value,
    });
  };

  it('parses regular cookies', async () => {
    setDocumentCookie('session=abc; theme=dark');
    await expect(plugin.getCookies()).resolves.toEqual({ session: 'abc', theme: 'dark' });
  });

  it('keeps "=" and other strings inside values', async () => {
    setDocumentCookie('token=a=b=c; note=CAP_COOKIEb');
    await expect(plugin.getCookies()).resolves.toEqual({ token: 'a=b=c', note: 'CAP_COOKIEb' });
  });

  it('does not throw on a cookie without a value', async () => {
    setDocumentCookie('flag; session=abc');
    await expect(plugin.getCookies()).resolves.toEqual({ flag: '', session: 'abc' });
  });

  it('does not throw on malformed percent-encoding', async () => {
    setDocumentCookie('broken=%E0%A4%A; session=abc');
    await expect(plugin.getCookies()).resolves.toEqual({ broken: '%E0%A4%A', session: 'abc' });
  });

  it('still decodes percent-encoded keys and values', async () => {
    setDocumentCookie('user%20name=hello%20world');
    await expect(plugin.getCookies()).resolves.toEqual({ 'user name': 'hello world' });
  });
});
