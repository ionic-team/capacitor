/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://app.example.test/"}
 */

import { CapacitorCookiesPluginWeb } from '../core-plugins';

describe('CapacitorCookies web deleteCookie', () => {
  const cookies = new CapacitorCookiesPluginWeb();

  const openPage = (path: string) => window.history.pushState({}, '', path);

  beforeEach(() => openPage('/account/settings'));

  afterEach(async () => {
    await cookies.clearCookies();
    openPage('/');
  });

  it('deletes a cookie written by setCookie from a page below the root', async () => {
    await cookies.setCookie({ key: 'session', value: '1' });
    expect(await cookies.getCookies()).toEqual({ session: '1' });

    await cookies.deleteCookie({ key: 'session' });

    expect(await cookies.getCookies()).toEqual({});
  });

  it('deletes a cookie whose key setCookie encodes', async () => {
    await cookies.setCookie({ key: 'user name', value: '1' });
    expect(await cookies.getCookies()).toEqual({ 'user name': '1' });

    await cookies.deleteCookie({ key: 'user name' });

    expect(await cookies.getCookies()).toEqual({});
  });

  it('still deletes a cookie written to the current path with a plain key', async () => {
    document.cookie = 'user name=1';
    expect(await cookies.getCookies()).toEqual({ 'user name': '1' });

    await cookies.deleteCookie({ key: 'user name' });

    expect(await cookies.getCookies()).toEqual({});
  });

  it('leaves other cookies alone', async () => {
    await cookies.setCookie({ key: 'session', value: '1' });
    await cookies.setCookie({ key: 'language', value: 'en' });

    await cookies.deleteCookie({ key: 'session' });

    expect(await cookies.getCookies()).toEqual({ language: 'en' });
  });

  it('leaves a cookie alone whose name is the part of the key before "="', async () => {
    await cookies.setCookie({ key: 'a', value: '1' });
    await cookies.setCookie({ key: 'a=b', value: '2' });
    expect(await cookies.getCookies()).toEqual({ a: '1', 'a=b': '2' });

    await cookies.deleteCookie({ key: 'a=b' });

    expect(await cookies.getCookies()).toEqual({ a: '1' });
  });

  it.each([
    ['a%20b', 'a b'],
    [' session', 'session'],
    ['session;x', 'session'],
  ])('deleting %j leaves the cookie %j alone', async (key, other) => {
    await cookies.setCookie({ key: other, value: '1' });
    await cookies.setCookie({ key, value: '2' });

    await cookies.deleteCookie({ key });

    expect(await cookies.getCookies()).toEqual({ [other]: '1' });
  });

  it('does not fail for a key with a percent sequence that is not valid UTF-8', async () => {
    await expect(cookies.deleteCookie({ key: 'a%FF' })).resolves.toBeUndefined();
  });

  it('deletes a cookie written with a url when it gets the same url', async () => {
    const url = 'example.test';
    await cookies.setCookie({ key: 'session', value: '1', url });
    expect(await cookies.getCookies()).toEqual({ session: '1' });

    await cookies.deleteCookie({ key: 'session', url });

    expect(await cookies.getCookies()).toEqual({});
  });
});
