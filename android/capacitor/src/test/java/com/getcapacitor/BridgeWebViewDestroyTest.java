package com.getcapacitor;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockConstruction;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import android.os.Handler;
import android.os.HandlerThread;
import android.view.View;
import android.webkit.WebView;
import androidx.appcompat.app.AppCompatActivity;
import java.lang.reflect.Field;
import java.util.HashMap;
import org.junit.Before;
import org.junit.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedConstruction;
import org.mockito.Mockito;

public class BridgeWebViewDestroyTest {

    private Bridge bridge;
    private WebView webView;

    @Before
    public void setUp() throws Exception {
        bridge = mock(Bridge.class, Mockito.CALLS_REAL_METHODS);
        webView = mock(WebView.class);
        setField("webView", webView);
        setField("plugins", new HashMap<String, PluginHandle>());
        setField("handlerThread", mock(HandlerThread.class));
    }

    @Test
    public void onDestroy_webViewInNoWindow_destroysItNow() {
        when(webView.isAttachedToWindow()).thenReturn(false);

        bridge.onDestroy();

        verify(webView).destroy();
        verify(webView, never()).addOnAttachStateChangeListener(any());
    }

    @Test
    public void onDestroy_webViewInWindow_destroysItOnceDetached() {
        when(webView.isAttachedToWindow()).thenReturn(true);

        bridge.onDestroy();

        ArgumentCaptor<View.OnAttachStateChangeListener> listener = ArgumentCaptor.forClass(View.OnAttachStateChangeListener.class);
        verify(webView).addOnAttachStateChangeListener(listener.capture());
        verify(webView, never()).destroy();

        listener.getValue().onViewDetachedFromWindow(webView);

        verify(webView).removeOnAttachStateChangeListener(listener.getValue());
        verify(webView).destroy();
    }

    @Test
    public void onDetachedFromWindow_afterWebViewWasDestroyed_doesNotDestroyItAgain() {
        when(webView.isAttachedToWindow()).thenReturn(true);
        bridge.onDestroy();
        ArgumentCaptor<View.OnAttachStateChangeListener> listener = ArgumentCaptor.forClass(View.OnAttachStateChangeListener.class);
        verify(webView).addOnAttachStateChangeListener(listener.capture());
        listener.getValue().onViewDetachedFromWindow(webView);

        bridge.onDetachedFromWindow();

        verify(webView, times(1)).destroy();
    }

    @Test
    public void onDetachedFromWindow_beforeOnDestroy_destroysWebViewOnce() {
        bridge.onDetachedFromWindow();
        when(webView.isAttachedToWindow()).thenReturn(false);
        bridge.onDestroy();

        verify(webView, times(1)).destroy();
    }

    @Test
    public void eval_beforeWebViewIsDestroyed_evaluatesJavascript() throws Exception {
        runEvalPostedRunnable();

        verify(webView).evaluateJavascript("js", null);
    }

    @Test
    public void eval_runsAfterWebViewWasDestroyed_skipsJavascript() throws Exception {
        when(webView.isAttachedToWindow()).thenReturn(false);
        bridge.onDestroy();

        runEvalPostedRunnable();

        verify(webView, never()).evaluateJavascript(any(), any());
    }

    private void runEvalPostedRunnable() throws Exception {
        setField("context", mock(AppCompatActivity.class));
        try (
            MockedConstruction<Handler> ignored = mockConstruction(Handler.class, (handler, context) ->
                when(handler.post(any())).thenAnswer((invocation) -> {
                    invocation.<Runnable>getArgument(0).run();
                    return true;
                })
            )
        ) {
            bridge.eval("js", null);
        }
    }

    private void setField(String name, Object value) throws Exception {
        Field field = Bridge.class.getDeclaredField(name);
        field.setAccessible(true);
        field.set(bridge, value);
    }
}
