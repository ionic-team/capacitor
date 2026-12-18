package com.getcapacitor;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import android.net.Uri;
import android.webkit.WebView;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import java.util.Collections;
import org.junit.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedStatic;

public class MessageHandlerTest {

    @Test
    public void modernBridge_pluginResolvesBeforeListenerReturns_repliesThroughReplyProxy() {
        Bridge bridge = mock(Bridge.class);
        CapConfig config = mock(CapConfig.class);
        WebView webView = mock(WebView.class);
        JavaScriptReplyProxy replyProxy = mock(JavaScriptReplyProxy.class);
        WebMessageCompat message = mock(WebMessageCompat.class);

        when(bridge.getConfig()).thenReturn(config);
        when(bridge.getAllowedOriginRules()).thenReturn(Collections.emptySet());
        when(config.isUsingLegacyBridge()).thenReturn(false);
        when(message.getData()).thenReturn("{\"callbackId\":\"91\",\"pluginId\":\"Test\",\"methodName\":\"echo\",\"options\":{}}");

        try (
            MockedStatic<Uri> uri = mockStatic(Uri.class);
            MockedStatic<WebViewFeature> webViewFeature = mockStatic(WebViewFeature.class);
            MockedStatic<WebViewCompat> webViewCompat = mockStatic(WebViewCompat.class)
        ) {
            webViewFeature.when(() -> WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)).thenReturn(true);

            MessageHandler handler = new MessageHandler(bridge, webView);

            ArgumentCaptor<WebViewCompat.WebMessageListener> listener = ArgumentCaptor.forClass(WebViewCompat.WebMessageListener.class);
            webViewCompat.verify(() -> WebViewCompat.addWebMessageListener(eq(webView), eq("androidBridge"), anySet(), listener.capture()));

            when(bridge.getCallInterceptor("message")).thenReturn((postData) -> {
                PluginCall call = new PluginCall(
                    handler,
                    postData.getString("pluginId"),
                    postData.getString("callbackId"),
                    postData.getString("methodName"),
                    new JSObject()
                );
                call.resolve();
            });

            listener.getValue().onPostMessage(webView, message, mock(Uri.class), true, replyProxy);

            verify(replyProxy).postMessage(contains("\"callbackId\":\"91\""));
            verify(webView, never()).post(any(Runnable.class));
        }
    }
}
