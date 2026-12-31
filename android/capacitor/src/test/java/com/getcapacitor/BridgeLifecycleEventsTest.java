package com.getcapacitor;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.lang.reflect.Field;
import java.util.HashMap;
import java.util.Map;
import org.junit.Before;
import org.junit.Test;
import org.mockito.Mockito;

public class BridgeLifecycleEventsTest {

    private final Map<String, PluginHandle> plugins = new HashMap<>();
    private Bridge bridge;

    @Before
    public void setUp() throws Exception {
        bridge = mock(Bridge.class, Mockito.CALLS_REAL_METHODS);
        doNothing().when(bridge).eval(any(), any());
        Field field = Bridge.class.getDeclaredField("plugins");
        field.setAccessible(true);
        field.set(bridge, plugins);
    }

    @Test
    public void onPause_withoutCordova_sendsPauseToTheDocument() {
        bridge.onPause();

        verify(bridge).eval(contains("triggerEvent('pause', 'document')"), any());
    }

    @Test
    public void onResume_afterAPause_sendsResumeToTheDocument() {
        bridge.onPause();
        bridge.onResume();

        verify(bridge).eval(contains("triggerEvent('resume', 'document')"), any());
    }

    @Test
    public void onResume_onLaunch_sendsNothing() {
        bridge.onResume();

        verify(bridge, never()).eval(any(), any());
    }

    @Test
    public void onPauseAndOnResume_withCordova_leaveTheEventsToIt() {
        PluginHandle cordova = mock(PluginHandle.class);
        when(cordova.getInstance()).thenReturn(mock(Plugin.class));
        plugins.put("__CordovaPlugin", cordova);

        bridge.onPause();
        bridge.onResume();

        verify(bridge, never()).eval(any(), any());
    }
}
