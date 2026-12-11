package com.getcapacitor;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import android.net.Uri;
import com.getcapacitor.util.HostMask;
import org.junit.Before;
import org.junit.Test;

/**
 * Camera and microphone trust: the app origin with its port, or an allowNavigation host over https.
 */
public class BridgeTrustedOriginTest {

    private final Uri appUri = uri("https", "localhost", -1);
    private final HostMask allowNavigation = mock(HostMask.class);

    @Before
    public void setUp() {
        when(allowNavigation.matches("example.com")).thenReturn(true);
    }

    @Test
    public void trustsAppOriginWithItsPort() {
        assertTrue(Bridge.isTrustedOrigin(appUri, allowNavigation, uri("https", "localhost", -1)));
        assertTrue(Bridge.isTrustedOrigin(appUri, allowNavigation, uri("https", "localhost", 443)));
        assertFalse(Bridge.isTrustedOrigin(appUri, allowNavigation, uri("https", "localhost", 8080)));
        assertFalse(Bridge.isTrustedOrigin(appUri, allowNavigation, uri("http", "localhost", -1)));
    }

    @Test
    public void trustsAllowNavigationHostOnlyOverHttps() {
        assertTrue(Bridge.isTrustedOrigin(appUri, allowNavigation, uri("https", "example.com", -1)));
        assertFalse(Bridge.isTrustedOrigin(appUri, allowNavigation, uri("http", "example.com", -1)));
        assertFalse(Bridge.isTrustedOrigin(appUri, allowNavigation, uri("https", "evil.example", -1)));
    }

    private static Uri uri(String scheme, String host, int port) {
        Uri uri = mock(Uri.class);
        when(uri.getScheme()).thenReturn(scheme);
        when(uri.getHost()).thenReturn(host);
        when(uri.getPort()).thenReturn(port);
        return uri;
    }
}
