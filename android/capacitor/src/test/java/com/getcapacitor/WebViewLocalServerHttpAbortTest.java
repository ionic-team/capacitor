package com.getcapacitor;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockConstruction;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.when;

import android.content.Context;
import android.net.Uri;
import android.os.LocaleList;
import android.text.TextUtils;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.IOException;
import java.io.OutputStream;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.mockito.MockedConstruction;
import org.mockito.MockedStatic;

/**
 * Verifies that {@link WebViewLocalServer#abortHttpRequest} disconnects a CapacitorHttp proxy request that is still
 * waiting for response headers, using a local socket that accepts a connection and never answers.
 */
public class WebViewLocalServerHttpAbortTest {

    private static final String HTTP_PATH = Bridge.CAPACITOR_HTTP_INTERCEPTOR_START;

    private Uri appOrigin;
    private WebViewLocalServer server;
    private ServerSocket target;
    private final List<Socket> accepted = Collections.synchronizedList(new ArrayList<>());
    private final CountDownLatch connected = new CountDownLatch(1);

    @Before
    public void setUp() throws IOException {
        appOrigin = uri("https", "localhost", -1, "");

        CapConfig config = mock(CapConfig.class);
        when(config.getPluginConfiguration("CapacitorHttp")).thenReturn(new PluginConfig(new JSONObject(Map.of("enabled", true))));
        Bridge bridge = mock(Bridge.class);
        when(bridge.getLocalUrl()).thenReturn("https://localhost");
        when(bridge.getConfig()).thenReturn(config);

        Context context = mock(Context.class);
        when(context.getApplicationContext()).thenReturn(context);
        server = new WebViewLocalServer(context, bridge, mock(JSInjector.class), new ArrayList<>(), true);

        target = new ServerSocket(0);
        Thread acceptor = new Thread(() -> {
            try {
                accepted.add(target.accept());
                connected.countDown();
            } catch (IOException ignored) {}
        });
        acceptor.setDaemon(true);
        acceptor.start();
    }

    @After
    public void tearDown() throws IOException {
        for (Socket socket : accepted) socket.close();
        target.close();
    }

    private static Uri uri(String scheme, String host, int port, String path) {
        Uri uri = mock(Uri.class);
        when(uri.getScheme()).thenReturn(scheme);
        when(uri.getHost()).thenReturn(host);
        when(uri.getPort()).thenReturn(port);
        when(uri.getPath()).thenReturn(path);
        return uri;
    }

    private WebResourceRequest proxyRequest(String requestId) {
        Uri uri = uri("https", "localhost", -1, HTTP_PATH);
        when(uri.getQueryParameter(Bridge.CAPACITOR_HTTP_INTERCEPTOR_URL_PARAM)).thenReturn(
            "http://127.0.0.1:" + target.getLocalPort() + "/slow"
        );
        when(uri.getQueryParameter("id")).thenReturn(requestId);
        WebResourceRequest request = mock(WebResourceRequest.class);
        when(request.getUrl()).thenReturn(uri);
        when(request.getMethod()).thenReturn("GET");
        when(request.getRequestHeaders()).thenReturn(Collections.emptyMap());
        return request;
    }

    /**
     * Runs the intercept on its own thread, as WebView does, and keeps the arguments of the response it builds.
     * Static and constructor mocks only apply to the thread that created them, so they are made on that thread.
     */
    private CompletableFuture<List<Object>> intercept(WebResourceRequest request) {
        CompletableFuture<List<Object>> result = new CompletableFuture<>();
        Thread thread = new Thread(() -> {
            try (
                MockedStatic<Uri> uriStatic = mockStatic(Uri.class);
                MockedStatic<Logger> loggerStatic = mockStatic(Logger.class);
                MockedStatic<LocaleList> localeStatic = mockStatic(LocaleList.class);
                MockedStatic<TextUtils> textStatic = mockStatic(TextUtils.class);
                MockedConstruction<WebResourceResponse> ignored = mockConstruction(WebResourceResponse.class, (mock, context) ->
                    result.complete(new ArrayList<>(context.arguments()))
                )
            ) {
                uriStatic.when(() -> Uri.parse("https://localhost")).thenReturn(appOrigin);
                // the connection builder reads the default locale for the Accept-Language header
                LocaleList locales = mock(LocaleList.class);
                when(locales.get(0)).thenReturn(Locale.US);
                localeStatic.when(LocaleList::getDefault).thenReturn(locales);
                textStatic
                    .when(() -> TextUtils.isEmpty(any()))
                    .thenAnswer((i) -> i.getArgument(0) == null || ((CharSequence) i.getArgument(0)).length() == 0);
                if (server.shouldInterceptRequest(request) == null) {
                    result.complete(null);
                }
            } catch (Throwable t) {
                result.completeExceptionally(t);
            }
        });
        thread.setDaemon(true);
        thread.start();
        return result;
    }

    @Test
    public void abortingWhileWaitingForHeadersDisconnectsAndReturnsABlockedResponse() throws Exception {
        CompletableFuture<List<Object>> result = intercept(proxyRequest("req-1"));
        assertTrue("the proxy never connected", connected.await(5, TimeUnit.SECONDS));

        server.abortHttpRequest("req-1");

        List<Object> response = result.get(5, TimeUnit.SECONDS);
        assertNotNull("an aborted request must not fall back to the WebView loading the proxy url", response);
        assertEquals(403, response.get(2));
    }

    @Test
    public void anAbortThatOvertakesTheRequestStillStopsIt() throws Exception {
        // a page that aborts right after fetch() can have the abort reach native before the request does
        server.abortHttpRequest("req-early");

        List<Object> response = intercept(proxyRequest("req-early")).get(5, TimeUnit.SECONDS);

        assertNotNull(response);
        assertEquals(403, response.get(2));
        assertEquals("the aborted request must not reach the network", 1, connected.getCount());
    }

    @Test
    public void aRequestThatIsNotAbortedStillCompletes() throws Exception {
        CompletableFuture<List<Object>> result = intercept(proxyRequest("req-2"));
        assertTrue("the proxy never connected", connected.await(5, TimeUnit.SECONDS));

        server.abortHttpRequest("another-request");
        server.abortHttpRequest(null);
        OutputStream out = accepted.get(0).getOutputStream();
        out.write("HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nContent-Length: 2\r\n\r\nok".getBytes(StandardCharsets.US_ASCII));
        out.flush();

        List<Object> response = result.get(5, TimeUnit.SECONDS);
        assertNotNull(response);
        assertEquals(200, response.get(2));
    }
}
