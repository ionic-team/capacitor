package com.getcapacitor;

import static org.junit.Assert.assertArrayEquals;
import static org.mockito.Mockito.CALLS_REAL_METHODS;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import android.webkit.MimeTypeMap;
import java.lang.reflect.Method;
import org.junit.Test;
import org.mockito.MockedStatic;

public class BridgeWebChromeClientAcceptTypesTest {

    @Test
    public void fallsBackToOctetStreamForUnknownExtensions() throws Exception {
        assertArrayEquals(
            new String[] { "application/octet-stream", "application/gpx+xml" },
            validTypes(".fit", ".tcx", "application/gpx+xml")
        );
    }

    @Test
    public void keepsOnlyTheResolvedTypeForKnownExtensions() throws Exception {
        assertArrayEquals(new String[] { "application/pdf" }, validTypes(".pdf"));
    }

    private String[] validTypes(String... acceptTypes) throws Exception {
        MimeTypeMap mimeTypeMap = mock(MimeTypeMap.class);
        when(mimeTypeMap.getMimeTypeFromExtension("pdf")).thenReturn("application/pdf");
        try (MockedStatic<MimeTypeMap> singleton = mockStatic(MimeTypeMap.class)) {
            singleton.when(MimeTypeMap::getSingleton).thenReturn(mimeTypeMap);
            Method method = BridgeWebChromeClient.class.getDeclaredMethod("getValidTypes", String[].class);
            method.setAccessible(true);
            BridgeWebChromeClient client = mock(BridgeWebChromeClient.class, CALLS_REAL_METHODS);
            return (String[]) method.invoke(client, (Object) acceptTypes);
        }
    }
}
