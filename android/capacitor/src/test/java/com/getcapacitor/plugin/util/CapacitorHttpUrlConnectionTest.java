package com.getcapacitor.plugin.util;

import static org.junit.Assert.assertArrayEquals;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import android.os.LocaleList;
import android.text.TextUtils;
import com.getcapacitor.JSValue;
import com.getcapacitor.PluginCall;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Locale;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.mockito.MockedStatic;

public class CapacitorHttpUrlConnectionTest {

    // gzip-like and not valid UTF-8, so any text round trip would corrupt it
    private static final byte[] BINARY_BODY = new byte[] { 0x1f, (byte) 0x8b, 0x08, 0x00, (byte) 0xff, 0x00, (byte) 0x80, 0x7f };

    private MockedStatic<android.util.Base64> base64Static;
    private MockedStatic<LocaleList> localeListStatic;
    private MockedStatic<TextUtils> textUtilsStatic;
    private HttpURLConnection httpConnection;
    private ByteArrayOutputStream written;

    @Before
    public void setUp() throws Exception {
        // android.util.Base64 is a stub in plain JVM unit tests, so delegate it to java.util.Base64.
        base64Static = mockStatic(android.util.Base64.class);
        base64Static
            .when(() -> android.util.Base64.decode(anyString(), anyInt()))
            .thenAnswer((invocation) -> Base64.getDecoder().decode((String) invocation.getArgument(0)));

        // The CapacitorHttpUrlConnection constructor reads the device locale through these android classes.
        localeListStatic = mockStatic(LocaleList.class);
        LocaleList localeList = mock(LocaleList.class);
        when(localeList.get(0)).thenReturn(Locale.US);
        localeListStatic.when(LocaleList::getDefault).thenReturn(localeList);
        textUtilsStatic = mockStatic(TextUtils.class);

        written = new ByteArrayOutputStream();
        httpConnection = mock(HttpURLConnection.class);
        when(httpConnection.getOutputStream()).thenReturn(written);
    }

    @After
    public void tearDown() {
        base64Static.close();
        textUtilsStatic.close();
        localeListStatic.close();
    }

    @Test
    public void fileBodyWithJsonContentTypeIsWrittenAsDecodedBytes() throws Exception {
        setRequestBody("application/json", base64(BINARY_BODY), "file");

        assertArrayEquals(BINARY_BODY, written.toByteArray());
    }

    @Test
    public void fileBodyWithOctetStreamContentTypeIsWrittenAsDecodedBytes() throws Exception {
        setRequestBody("application/octet-stream", base64(BINARY_BODY), "file");

        assertArrayEquals(BINARY_BODY, written.toByteArray());
    }

    @Test
    public void jsonBodyWithoutFileDataTypeIsStillWrittenAsText() throws Exception {
        String json = "{\"key\":\"value\"}";

        setRequestBody("application/json", json, null);

        assertArrayEquals(json.getBytes(StandardCharsets.UTF_8), written.toByteArray());
    }

    private void setRequestBody(String contentType, String data, String bodyType) throws Exception {
        when(httpConnection.getRequestProperty("Content-Type")).thenReturn(contentType);
        PluginCall call = mock(PluginCall.class);
        when(call.getString("data", null)).thenReturn(data);

        new CapacitorHttpUrlConnection(httpConnection).setRequestBody(call, new JSValue(call, "data"), bodyType);
    }

    private static String base64(byte[] bytes) {
        return Base64.getEncoder().encodeToString(bytes);
    }
}
