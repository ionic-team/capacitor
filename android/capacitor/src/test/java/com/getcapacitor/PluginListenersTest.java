package com.getcapacitor;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.withSettings;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

public class PluginListenersTest {

    private static final String EVENT = "event";

    private ExecutorService executor;
    private CapConfig previousConfig;

    @Before
    public void setUp() {
        executor = Executors.newFixedThreadPool(2);

        // The concurrent tests would log hundreds of thousands of lines
        CapConfig quietConfig = mock(CapConfig.class, withSettings().stubOnly());
        when(quietConfig.isLoggingEnabled()).thenReturn(false);
        previousConfig = Logger.config;
        Logger.config = quietConfig;
    }

    @After
    public void tearDown() {
        executor.shutdownNow();
        Logger.config = previousConfig;
    }

    @Test
    public void notifyListeners_whileListenersChange_doesNotThrow() throws Exception {
        for (int round = 0; round < 100; round++) {
            RecordingCall listener = new RecordingCall("listener");
            Bridge bridge = mock(Bridge.class, withSettings().stubOnly());
            when(bridge.getSavedCall("listener")).thenReturn(listener);
            Plugin plugin = new TestPlugin();
            plugin.setBridge(bridge);
            // Keeps the list from becoming empty, so that the same list is used all the time
            plugin.addListener(new RecordingCall("permanent"));

            runConcurrently(
                () -> {
                    for (int i = 0; i < 200; i++) {
                        plugin.addListener(listener);
                        plugin.removeListener(new RecordingCall("listener"));
                    }
                    return null;
                },
                () -> {
                    for (int i = 0; i < 200; i++) {
                        plugin.notifyListeners(EVENT, new JSObject());
                    }
                    return null;
                }
            );
        }
    }

    @Test
    public void notifyListeners_retainedWhileFirstListenerIsAdded_deliversEveryEventOnce() throws Exception {
        int events = 20;
        for (int round = 0; round < 3000; round++) {
            Plugin plugin = new TestPlugin();
            RecordingCall listener = new RecordingCall("listener");

            runConcurrently(
                () -> {
                    plugin.addListener(listener);
                    return null;
                },
                () -> {
                    for (int i = 0; i < events; i++) {
                        plugin.notifyListeners(EVENT, new JSObject(), true);
                    }
                    return null;
                }
            );

            assertEquals("round " + round, events, listener.received.size());
        }
    }

    @Test
    public void addListener_deliversRetainedEventsInOrderToFirstListenerOnly() {
        Plugin plugin = new TestPlugin();
        JSObject first = new JSObject();
        JSObject second = new JSObject();
        plugin.notifyListeners(EVENT, first, true);
        plugin.notifyListeners(EVENT, second, true);
        plugin.notifyListeners(EVENT, new JSObject(), false);

        RecordingCall listener = new RecordingCall("first");
        RecordingCall laterListener = new RecordingCall("later");
        plugin.addListener(listener);
        plugin.addListener(laterListener);

        assertEquals(List.of(first, second), listener.received);
        assertTrue(laterListener.received.isEmpty());
    }

    @Test
    public void notifyListeners_listenerWaitsForAnotherThreadUsingThePlugin_doesNotDeadlock() throws Exception {
        Plugin plugin = new TestPlugin();
        List<Boolean> results = new ArrayList<>();
        plugin.addListener(
            new RecordingCall("listener") {
                @Override
                public void resolve(JSObject data) {
                    try {
                        results.add(executor.submit(() -> plugin.hasListeners(EVENT)).get(5, TimeUnit.SECONDS));
                    } catch (Exception e) {
                        throw new AssertionError("The listener table is locked while a listener is called", e);
                    }
                }
            }
        );

        plugin.notifyListeners(EVENT, new JSObject());

        assertEquals(List.of(true), results);
    }

    @Test
    public void removeAllListeners_removesListeners() {
        Plugin plugin = new TestPlugin();
        RecordingCall listener = new RecordingCall("listener");
        plugin.addListener(listener);

        plugin.removeAllListeners();
        plugin.notifyListeners(EVENT, new JSObject());

        assertFalse(plugin.hasListeners(EVENT));
        assertTrue(listener.received.isEmpty());
    }

    private void runConcurrently(Callable<Void> first, Callable<Void> second) throws Exception {
        CyclicBarrier start = new CyclicBarrier(2);
        List<Future<Void>> tasks = new ArrayList<>();
        for (Callable<Void> task : List.of(first, second)) {
            tasks.add(
                executor.submit(() -> {
                    start.await(10, TimeUnit.SECONDS);
                    return task.call();
                })
            );
        }
        for (Future<Void> task : tasks) {
            // Rethrows what the task threw
            task.get(30, TimeUnit.SECONDS);
        }
    }

    private static class TestPlugin extends Plugin {

        // The default tag needs TextUtils, which is a stub in unit tests
        @Override
        protected String getLogTag() {
            return "TestPlugin";
        }
    }

    private static class RecordingCall extends PluginCall {

        final List<JSObject> received = Collections.synchronizedList(new ArrayList<>());

        RecordingCall(String callbackId) {
            super(null, "Test", callbackId, "addListener", eventOptions(callbackId));
        }

        private static JSObject eventOptions(String callbackId) {
            JSObject options = new JSObject();
            options.put("eventName", EVENT);
            options.put("callbackId", callbackId);
            return options;
        }

        @Override
        public void resolve(JSObject data) {
            received.add(data);
        }
    }
}
