/**
 * @jest-environment jsdom
 * @jest-environment-options {"url": "https://example.com/"}
 */

import { initBridge } from '../../native-bridge';

describe('document.cookie on iOS served over http(s)', () => {
  it('uses prompt() because the scheme handler cannot serve the cookie route', () => {
    const xhr = jest.fn();
    const promptMock = jest.fn(() => 'from=prompt');
    window.XMLHttpRequest = xhr as any;
    window.prompt = promptMock;
    initBridge({
      webkit: { messageHandlers: { bridge: { postMessage: jest.fn() } } },
      CapacitorNativeConfig: { cookiesEnabled: true },
    });

    expect(document.cookie).toBe('from=prompt');
    document.cookie = 'a=1';
    expect(promptMock).toHaveBeenCalledTimes(2);
    expect(xhr).not.toHaveBeenCalled();
  });
});
