package com.getcapacitor;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/**
 * server.url is reduced to an origin before it is passed to WebView as an origin rule (#8819).
 */
public class BridgeOriginRuleTest {

    @Test
    public void dropsPathQueryAndFragment() {
        assertEquals("https://a.example.com", Bridge.toOriginRule("https://a.example.com/demo/"));
        assertEquals("https://a.example.com", Bridge.toOriginRule("https://a.example.com/demo/index.html?x=1#top"));
    }

    @Test
    public void keepsPort() {
        assertEquals("http://192.168.1.10:5173", Bridge.toOriginRule("http://192.168.1.10:5173/app"));
    }

    @Test
    public void keepsOriginWithoutPathUnchanged() {
        assertEquals("https://a.example.com", Bridge.toOriginRule("https://a.example.com"));
    }

    @Test
    public void leavesUnparsableUrlUnchanged() {
        assertEquals("not a url", Bridge.toOriginRule("not a url"));
    }
}
