package com.getcapacitor;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockConstruction;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import org.junit.Test;
import org.mockito.MockedConstruction;
import org.mockito.MockedStatic;

public class WebViewLocalServerRangeTest {

    private static final byte[] FILE = "0123456789".getBytes();

    @Test
    public void closedRangeStopsAtTheRequestedEnd() throws IOException {
        assertRange("bytes=2-5", 2, 5);
    }

    @Test
    public void openRangeReturnsTheRemainder() throws IOException {
        assertRange("bytes=4-", 4, 9);
    }

    @Test
    public void suffixRangeReturnsTheLastBytes() throws IOException {
        assertRange("bytes=-3", 7, 9);
    }

    @Test
    public void rangePastTheEndIsLimitedToTheFile() throws IOException {
        assertRange("bytes=6-100", 6, 9);
    }

    @SuppressWarnings("unchecked")
    private void assertRange(String range, int start, int end) throws IOException {
        List<?> response = serve(range);
        assertEquals(206, response.get(2));
        assertEquals("bytes " + start + "-" + end + "/10", ((Map<String, String>) response.get(4)).get("Content-Range"));

        // The WebView skips to the start of the range itself.
        InputStream body = (InputStream) response.get(5);
        body.skip(start);
        assertArrayEquals(Arrays.copyOfRange(FILE, start, end + 1), body.readAllBytes());
    }

    private List<?> serve(String range) {
        List<List<?>> responses = new ArrayList<>();
        try (
            MockedStatic<Uri> uriStatic = mockStatic(Uri.class);
            MockedStatic<Logger> ignoredLogger = mockStatic(Logger.class);
            MockedConstruction<WebResourceResponse> ignoredResponse = mockConstruction(WebResourceResponse.class, (mock, context) ->
                responses.add(new ArrayList<>(context.arguments()))
            )
        ) {
            Uri appOrigin = uri("", List.of());
            uriStatic.when(() -> Uri.parse("https://localhost")).thenReturn(appOrigin);
            Bridge bridge = mock(Bridge.class);
            when(bridge.getLocalUrl()).thenReturn("https://localhost");

            Context context = mock(Context.class);
            when(context.getApplicationContext()).thenReturn(context);
            WebViewLocalServer server = new WebViewLocalServer(context, bridge, mock(JSInjector.class), new ArrayList<>(), true);
            server.register(
                uri("/**", List.of("**")),
                new WebViewLocalServer.PathHandler() {
                    @Override
                    public InputStream handle(Uri url) {
                        return new ByteArrayInputStream(FILE);
                    }
                }
            );

            Uri file = uri(Bridge.CAPACITOR_FILE_START + "/map.zip", List.of("_capacitor_file_", "map.zip"));
            WebResourceRequest request = mock(WebResourceRequest.class);
            when(request.getUrl()).thenReturn(file);
            when(request.getRequestHeaders()).thenReturn(Map.of("Range", range));
            server.shouldInterceptRequest(request);
        }
        return responses.get(0);
    }

    private static Uri uri(String path, List<String> segments) {
        Uri uri = mock(Uri.class);
        when(uri.getScheme()).thenReturn("https");
        when(uri.getHost()).thenReturn("localhost");
        when(uri.getAuthority()).thenReturn("localhost");
        when(uri.getPort()).thenReturn(-1);
        when(uri.getPath()).thenReturn(path);
        when(uri.getPathSegments()).thenReturn(segments);
        return uri;
    }
}
