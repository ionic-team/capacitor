package com.getcapacitor;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import android.net.Uri;
import android.webkit.PermissionRequest;
import androidx.activity.result.ActivityResultLauncher;
import java.lang.reflect.Field;
import org.junit.Before;
import org.junit.Test;

/**
 * Camera and microphone requests from an origin the app can't load are denied before Android is asked.
 */
public class BridgeWebChromeClientPermissionTest {

    private Bridge bridge;
    private ActivityResultLauncher<Object> launcher;
    private BridgeWebChromeClient client;
    private PermissionRequest request;
    private final Uri origin = mock(Uri.class);

    @Before
    @SuppressWarnings("unchecked")
    public void setUp() throws Exception {
        bridge = mock(Bridge.class);
        launcher = mock(ActivityResultLauncher.class);
        // WebChromeClient's constructor is a stub in unit tests, so build the client without it.
        client = mock(BridgeWebChromeClient.class, CALLS_REAL_METHODS);
        setField("bridge", bridge);
        setField("permissionLauncher", launcher);
        request = mock(PermissionRequest.class);
        when(request.getOrigin()).thenReturn(origin);
        when(request.getResources()).thenReturn(new String[] { PermissionRequest.RESOURCE_VIDEO_CAPTURE });
    }

    @Test
    public void deniesCameraForOriginTheAppCannotLoad() {
        when(bridge.isTrustedOrigin(origin)).thenReturn(false);

        client.onPermissionRequest(request);

        verify(request).deny();
        verify(request, never()).grant(any());
        verify(launcher, never()).launch(any());
    }

    @Test
    public void asksAndroidForCameraForAllowedOrigin() {
        when(bridge.isTrustedOrigin(origin)).thenReturn(true);

        client.onPermissionRequest(request);

        verify(launcher).launch(any());
        verify(request, never()).deny();
    }

    private void setField(String name, Object value) throws Exception {
        Field field = BridgeWebChromeClient.class.getDeclaredField(name);
        field.setAccessible(true);
        field.set(client, value);
    }
}
