package com.getcapacitor.plugin;

import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.getcapacitor.Bridge;
import com.getcapacitor.CapConfig;
import com.getcapacitor.PluginConfig;
import org.junit.Test;

/**
 * Any frame can reach CapacitorCookiesAndroidInterface, so setCookie must do nothing while the plugin is off.
 */
public class CapacitorCookiesTest {

    @Test
    public void setCookieDoesNothingWhenDisabled() {
        CapacitorCookies plugin = pluginWithCookiesEnabled(false);

        plugin.setCookie("https://example.com", "session=planted");

        verify(plugin.cookieManager, never()).setCookie(anyString(), anyString());
    }

    @Test
    public void setCookieWritesWhenEnabled() {
        CapacitorCookies plugin = pluginWithCookiesEnabled(true);

        plugin.setCookie("https://example.com", "session=ok");

        verify(plugin.cookieManager).setCookie("https://example.com", "session=ok");
    }

    private CapacitorCookies pluginWithCookiesEnabled(boolean enabled) {
        Bridge bridge = mock(Bridge.class);
        CapConfig config = mock(CapConfig.class);
        PluginConfig pluginConfig = mock(PluginConfig.class);
        when(bridge.getConfig()).thenReturn(config);
        when(config.getPluginConfiguration("CapacitorCookies")).thenReturn(pluginConfig);
        when(pluginConfig.getBoolean("enabled", false)).thenReturn(enabled);

        CapacitorCookies plugin = new CapacitorCookies();
        plugin.setBridge(bridge);
        plugin.cookieManager = mock(CapacitorCookieManager.class);
        return plugin;
    }
}
