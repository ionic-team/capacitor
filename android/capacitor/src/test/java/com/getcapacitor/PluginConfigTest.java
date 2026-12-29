package com.getcapacitor;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

public class PluginConfigTest {

    @Test
    public void isPatchEnabledRequiresEnabledAndNotDisabled() throws JSONException {
        assertTrue(new PluginConfig(new JSONObject().put("enabled", true)).isPatchEnabled());
        assertFalse(new PluginConfig(new JSONObject().put("enabled", true).put("disabled", true)).isPatchEnabled());
        assertFalse(new PluginConfig(new JSONObject().put("disabled", true)).isPatchEnabled());
        assertFalse(new PluginConfig(new JSONObject()).isPatchEnabled());
    }
}
