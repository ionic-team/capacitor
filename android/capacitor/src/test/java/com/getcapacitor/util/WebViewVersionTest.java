package com.getcapacitor.util;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class WebViewVersionTest {

    private static final String CROMITE_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 16; FP4 Build/BP2A.250605.031.A3; wv) AppleWebKit/537.36 " +
        "(KHTML, like Gecko) Version/4.0 Chrome/159.0.0.0 Mobile Safari/537.36";

    @Test
    public void fallsBackToUserAgentWhenVersionNameIsNotChromiumVersion() {
        assertEquals(159, WebViewVersion.parseMajorVersion("1.0.0", CROMITE_USER_AGENT));
    }

    @Test
    public void usesVersionNameWhenItIsTheChromiumVersion() {
        assertEquals(140, WebViewVersion.parseMajorVersion("140.0.7339.207", null));
    }

    @Test
    public void usesHigherOfVersionNameAndUserAgent() {
        assertEquals(140, WebViewVersion.parseMajorVersion("140.0.7339.207", "Chrome/139.0.0.0"));
    }

    @Test
    public void fallsBackToUserAgentWhenVersionNameHasNoNumber() {
        assertEquals(159, WebViewVersion.parseMajorVersion("Developer Build", CROMITE_USER_AGENT));
    }

    @Test
    public void isZeroWhenNeitherSourceHasAVersion() {
        assertEquals(0, WebViewVersion.parseMajorVersion(null, null));
        assertEquals(0, WebViewVersion.parseMajorVersion("", "Mozilla/5.0"));
    }

    @Test
    public void ignoresOverflowingNumbers() {
        assertEquals(0, WebViewVersion.parseMajorVersion("99999999999.0", "Chrome/99999999999.0.0.0"));
    }
}
