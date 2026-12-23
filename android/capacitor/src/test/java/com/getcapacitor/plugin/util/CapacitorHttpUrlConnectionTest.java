package com.getcapacitor.plugin.util;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import android.os.LocaleList;
import android.text.TextUtils;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSValue;
import com.getcapacitor.PluginCall;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Locale;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.mockito.MockedStatic;

public class CapacitorHttpUrlConnectionTest {

    // gzip-like and not valid UTF-8, so any text round trip would corrupt it
    private static final byte[] BINARY_BODY = new byte[] { 0x1f, (byte) 0x8b, 0x08, 0x00, (byte) 0xff, 0x00, (byte) 0x80, 0x7f };

    private MockedStatic<LocaleList> localeListStatic;
    private MockedStatic<TextUtils> textUtilsStatic;
    private HttpURLConnection httpConnection;
    private ByteArrayOutputStream written;

    @Before
    public void setUp() throws Exception {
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

    @Test
    public void formDataFileNameIsWrittenAsUtf8() throws Exception {
        JSONObject file = new JSONObject()
            .put("type", "base64File")
            .put("key", "file")
            .put("value", base64("hello".getBytes(StandardCharsets.UTF_8)))
            .put("fileName", "\u96fb\u5b50\u767c\u7968.txt")
            .put("contentType", "text/plain");

        setFormDataRequestBody(file);

        assertBodyContains("Content-Disposition: form-data; name=\"file\"; filename=\"\u96fb\u5b50\u767c\u7968.txt\"\r\n");
    }

    @Test
    public void formDataFieldNameIsWrittenAsUtf8() throws Exception {
        JSONObject field = new JSONObject().put("type", "string").put("key", "\u5099\u8a3b").put("value", "ok");

        setFormDataRequestBody(field);

        assertBodyContains("Content-Disposition: form-data; name=\"\u5099\u8a3b\"\r\n\r\nok\r\n");
    }

    private void setRequestBody(String contentType, String data, String bodyType) throws Exception {
        when(httpConnection.getRequestProperty("Content-Type")).thenReturn(contentType);
        PluginCall call = mock(PluginCall.class);
        when(call.getString("data", null)).thenReturn(data);

        new CapacitorHttpUrlConnection(httpConnection).setRequestBody(call, new JSValue(call, "data"), bodyType);
    }

    private void setFormDataRequestBody(JSONObject... entries) throws Exception {
        JSArray data = new JSArray();
        for (JSONObject entry : entries) {
            data.put(entry);
        }
        when(httpConnection.getRequestProperty("Content-Type")).thenReturn("multipart/form-data; boundary=test-boundary");
        PluginCall call = mock(PluginCall.class);
        when(call.getArray("data", null)).thenReturn(data);

        new CapacitorHttpUrlConnection(httpConnection).setRequestBody(call, new JSValue(call, "data"), "formData");
    }

    private void assertBodyContains(String expected) {
        byte[] body = written.toByteArray();
        byte[] needle = expected.getBytes(StandardCharsets.UTF_8);
        assertTrue("request body should contain the UTF-8 bytes of: " + expected, indexOf(body, needle) >= 0);
    }

    private static int indexOf(byte[] haystack, byte[] needle) {
        outer: for (int i = 0; i <= haystack.length - needle.length; i++) {
            for (int j = 0; j < needle.length; j++) {
                if (haystack[i + j] != needle[j]) continue outer;
            }
            return i;
        }
        return -1;
    }

    private static String base64(byte[] bytes) {
        return Base64.getEncoder().encodeToString(bytes);
    }
}
