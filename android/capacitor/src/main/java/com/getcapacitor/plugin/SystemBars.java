package com.getcapacitor.plugin;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Color;
import android.util.TypedValue;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.WebViewListener;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@CapacitorPlugin
public class SystemBars extends Plugin {

    static final String STYLE_LIGHT = "LIGHT";
    static final String STYLE_DARK = "DARK";
    static final String STYLE_DEFAULT = "DEFAULT";
    static final String BAR_STATUS_BAR = "StatusBar";
    static final String BAR_GESTURE_BAR = "NavigationBar";

    static final String INSETS_HANDLING_CSS = "css";
    static final String INSETS_HANDLING_DISABLE = "disable";
    static final String INSETS_HANDLING_NATIVE = "native";

    // https://issues.chromium.org/issues/40699457
    private static final int WEBVIEW_VERSION_WITH_SAFE_AREA_FIX = 140;
    private static final Pattern WEBVIEW_MAJOR_VERSION_PATTERN = Pattern.compile("\\d+");

    static final String viewportMetaJSFunction = """
    function capacitorSystemBarsCheckMetaViewport() {
        const meta = document.querySelectorAll("meta[name=viewport]");
        if (meta.length == 0) {
            return false;
        }
        // get the last found meta viewport tag
        const metaContent = meta[meta.length - 1].content;
        return metaContent.includes("viewport-fit=cover");
    }
    capacitorSystemBarsCheckMetaViewport();
    """;

    private String insetsHandling = INSETS_HANDLING_NATIVE;
    private boolean hasViewportCover = false;

    private String currentStatusBarStyle = STYLE_DEFAULT;
    private String currentGestureBarStyle = STYLE_DEFAULT;
    private SystemBarsBackground decorBackground;

    // Declare variable at this scope to help prevent adding multiple listeners.
    private WebViewListener webViewListener;

    private void warnAboutUnsupportedConfigurationValues() {
        boolean keyboardResizeOnFullScreen = bridge.getConfig().getPluginConfiguration("Keyboard").getBoolean("resizeOnFullScreen", false);

        if (!INSETS_HANDLING_DISABLE.equals(insetsHandling) && keyboardResizeOnFullScreen) {
            Logger.warn(
                "SystemBars",
                "You should omit `Keyboard.resizeOnFullScreen` in your `capacitor.config.json`. Other values can lead to unexpected behavior."
            );
        }
    }

    @Override
    public void load() {
        super.load();

        initSystemBars();
    }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();

        if (INSETS_HANDLING_DISABLE.equals(insetsHandling)) {
            return;
        }

        if (webViewListener == null) {
            webViewListener = new WebViewListener() {
                @Override
                public void onPageCommitVisible(WebView view, String url) {
                    super.onPageCommitVisible(view, url);
                    bridge.getWebView().evaluateJavascript(viewportMetaJSFunction, (res) -> {
                        hasViewportCover = res.equals("true");

                        // Request new execution tree of `setOnApplyWindowInsetsListener`
                        bridge.getWebView().requestApplyInsets();
                    });
                }
            };
            this.getBridge().addWebViewListener(webViewListener);
        }
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);

        getActivity()
            .getWindow()
            .getDecorView()
            .post(() -> {
                setStyle(currentGestureBarStyle, BAR_GESTURE_BAR);
                setStyle(currentStatusBarStyle, BAR_STATUS_BAR);
            });
    }

    private void initSystemBars() {
        // If you already know what the value of the `viewport-fit=` meta tag is going to be,
        // passing it here through `initialViewportFitValueHint` can help prevent layout shifting.
        String configuredInitialViewportFitValueHint = getConfig().getString("initialViewportFitValueHint", "");
        hasViewportCover = "cover".equals(configuredInitialViewportFitValueHint);

        String style = getConfig().getString("style", STYLE_DEFAULT).toUpperCase(Locale.US);
        boolean hidden = getConfig().getBoolean("hidden", false);

        String configuredInsetsHandling = getConfig().getString("insetsHandling", INSETS_HANDLING_NATIVE);
        if (
            INSETS_HANDLING_CSS.equals(configuredInsetsHandling) ||
            INSETS_HANDLING_DISABLE.equals(configuredInsetsHandling) ||
            INSETS_HANDLING_NATIVE.equals(configuredInsetsHandling)
        ) {
            insetsHandling = configuredInsetsHandling;
        } else {
            Logger.warn(
                "SystemBars",
                "Unknown insetsHandling value '" + configuredInsetsHandling + "'. Falling back to '" + INSETS_HANDLING_NATIVE + "'."
            );
            insetsHandling = INSETS_HANDLING_NATIVE;
        }

        warnAboutUnsupportedConfigurationValues();

        initWindowInsetsListener();

        getBridge().executeOnMainThread(() -> {
            setStyle(style, "");
            setHidden(hidden, "");
        });
    }

    @PluginMethod
    public void setStyle(final PluginCall call) {
        String bar = call.getString("bar", "");
        String style = call.getString("style", STYLE_DEFAULT);

        getBridge().executeOnMainThread(() -> {
            setStyle(style, bar);
            call.resolve();
        });
    }

    @PluginMethod
    public void getStyle(final PluginCall call) {
        String bar = call.getString("bar", BAR_STATUS_BAR);

        getBridge().executeOnMainThread(() -> {
            JSObject ret = new JSObject();
            ret.put("style", bar.equals(BAR_GESTURE_BAR) ? currentGestureBarStyle : currentStatusBarStyle);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void show(final PluginCall call) {
        String bar = call.getString("bar", "");

        getBridge().executeOnMainThread(() -> {
            setHidden(false, bar);
            call.resolve();
        });
    }

    @PluginMethod
    public void hide(final PluginCall call) {
        String bar = call.getString("bar", "");

        getBridge().executeOnMainThread(() -> {
            setHidden(true, bar);
            call.resolve();
        });
    }

    @PluginMethod
    public void setAnimation(final PluginCall call) {
        call.resolve();
    }

    private void initWindowInsetsListener() {
        if (INSETS_HANDLING_DISABLE.equals(insetsHandling)) {
            return;
        }

        View view = getActivity().getWindow().getDecorView();

        ViewCompat.setOnApplyWindowInsetsListener(view, (v, windowInsets) -> {
            // A listener replaces the DecorView's own onApplyWindowInsets, which is what draws the system bar
            // backgrounds and the 3-button navigation bar scrim. Let it run, and continue with the insets it
            // leaves, so the space it already reserves for the system bars is not padded a second time.
            WindowInsetsCompat insets = WindowInsetsCompat.toWindowInsetsCompat(v.onApplyWindowInsets(windowInsets.toWindowInsets()), v);
            // Pad the WebView's parent rather than the DecorView: the DecorView also holds the system bar
            // background views, and padding it would move them away from the screen edges into the content.
            View content = (View) getBridge().getWebView().getParent();
            if (content == null) {
                // The WebView is not attached (e.g. a Fragment-hosted bridge whose view was destroyed),
                // so there is nothing to pad.
                return insets;
            }

            boolean shouldPassthroughInsets = getWebViewMajorVersion() >= WEBVIEW_VERSION_WITH_SAFE_AREA_FIX && hasViewportCover;

            Insets systemBarsInsets = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets imeInsets = insets.getInsets(WindowInsetsCompat.Type.ime());
            getDecorBackground().setNavigationBarInsets(insets.getInsets(WindowInsetsCompat.Type.navigationBars()));
            // With `adjustNothing` the keyboard overlays the WebView, so it is handled as if it is not there
            boolean keyboardOverlaysWebView =
                (getActivity().getWindow().getAttributes().softInputMode & WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST) ==
                WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
            boolean keyboardVisible = !keyboardOverlaysWebView && insets.isVisible(WindowInsetsCompat.Type.ime());

            if (shouldPassthroughInsets) {
                // We need to correct for a possible shown IME
                content.setPadding(0, 0, 0, keyboardVisible ? imeInsets.bottom : 0);

                WindowInsetsCompat newInsets = withoutOverlayingKeyboard(
                    new WindowInsetsCompat.Builder(insets).setInsets(
                        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                        Insets.of(
                            systemBarsInsets.left,
                            systemBarsInsets.top,
                            systemBarsInsets.right,
                            getBottomInset(systemBarsInsets, imeInsets, keyboardVisible)
                        )
                    ),
                    keyboardOverlaysWebView
                ).build();

                injectSafeAreaCSS(newInsets);

                return newInsets;
            }

            // We need to correct for a possible shown IME
            content.setPadding(
                systemBarsInsets.left,
                systemBarsInsets.top,
                systemBarsInsets.right,
                keyboardVisible ? imeInsets.bottom : systemBarsInsets.bottom
            );

            // Returning `WindowInsetsCompat.CONSUMED` breaks recalculation of safe area insets
            // So we have to explicitly set insets to `0`
            // See: https://issues.chromium.org/issues/461332423
            WindowInsetsCompat newInsets = withoutOverlayingKeyboard(
                new WindowInsetsCompat.Builder(insets).setInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout(),
                    Insets.of(0, 0, 0, 0)
                ),
                keyboardOverlaysWebView
            ).build();

            injectSafeAreaCSS(newInsets);

            return newInsets;
        });
    }

    private WindowInsetsCompat.Builder withoutOverlayingKeyboard(WindowInsetsCompat.Builder builder, boolean keyboardOverlaysWebView) {
        if (!keyboardOverlaysWebView) {
            return builder;
        }

        // WebView >= 139 shrinks its visual viewport for the IME insets it receives, which makes the page pannable above the keyboard.
        // Unlike Chrome it ignores `VirtualKeyboard.overlaysContent` and `interactive-widget=overlays-content`,
        // so not handing it the IME insets is the only way to opt out.
        // Setting them to `0` rather than consuming them keeps the WebView's inset state up to date.
        // See: https://developer.android.com/develop/ui/views/layout/webapps/understand-window-insets
        return builder.setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE).setVisible(WindowInsetsCompat.Type.ime(), false);
    }

    private void injectSafeAreaCSS(WindowInsetsCompat insets) {
        if (!INSETS_HANDLING_CSS.equals(insetsHandling)) {
            return;
        }

        Insets systemBarsInsets = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());

        // Convert pixels to density-independent (CSS) pixels
        float density = getActivity().getResources().getDisplayMetrics().density;
        int top = toCssPixels(systemBarsInsets.top, density);
        int right = toCssPixels(systemBarsInsets.right, density);
        int bottom = toCssPixels(systemBarsInsets.bottom, density);
        int left = toCssPixels(systemBarsInsets.left, density);

        // Execute JavaScript to inject the CSS
        getBridge().executeOnMainThread(() -> {
            if (bridge != null && bridge.getWebView() != null) {
                String script = String.format(
                    Locale.US,
                    """
                    try {
                      document.documentElement.style.setProperty("--safe-area-inset-top", "%dpx");
                      document.documentElement.style.setProperty("--safe-area-inset-right", "%dpx");
                      document.documentElement.style.setProperty("--safe-area-inset-bottom", "%dpx");
                      document.documentElement.style.setProperty("--safe-area-inset-left", "%dpx");
                    } catch(e) { console.error('Error injecting safe area CSS:', e); }
                    """,
                    top,
                    right,
                    bottom,
                    left
                );

                bridge.getWebView().evaluateJavascript(script, null);
            }
        });
    }

    /**
     * Converts an inset in physical pixels to whole CSS pixels, rounding up like Chromium does for
     * `env(safe-area-inset-*)`. Truncating would leave the CSS variables up to 1px smaller than the
     * real inset (for example 34px instead of 35px for a 97px status bar at density 2.8125), so
     * content padded with them slips under the system bars.
     */
    static int toCssPixels(int insetPx, float density) {
        return (int) Math.ceil(insetPx / density);
    }

    private void setStyle(String requestedStyle, String bar) {
        String upperCaseStyle = requestedStyle.toUpperCase(Locale.US);
        String style = upperCaseStyle.equals(STYLE_DARK) || upperCaseStyle.equals(STYLE_LIGHT) ? upperCaseStyle : STYLE_DEFAULT;
        String resolvedStyle = style.equals(STYLE_DEFAULT) ? getStyleForTheme() : style;

        Window window = getActivity().getWindow();
        WindowInsetsControllerCompat windowInsetsControllerCompat = WindowCompat.getInsetsController(window, window.getDecorView());
        if (bar.isEmpty() || bar.equals(BAR_STATUS_BAR)) {
            currentStatusBarStyle = style;
            windowInsetsControllerCompat.setAppearanceLightStatusBars(!resolvedStyle.equals(STYLE_DARK));
        }

        if (bar.isEmpty() || bar.equals(BAR_GESTURE_BAR)) {
            currentGestureBarStyle = style;
            windowInsetsControllerCompat.setAppearanceLightNavigationBars(!resolvedStyle.equals(STYLE_DARK));
        }

        getDecorBackground().setColors(getDecorBackgroundColor(currentStatusBarStyle), getDecorBackgroundColor(currentGestureBarStyle));
    }

    private SystemBarsBackground getDecorBackground() {
        if (decorBackground == null) {
            decorBackground = new SystemBarsBackground();
            getActivity().getWindow().getDecorView().setBackground(decorBackground);
        }
        return decorBackground;
    }

    private int getDecorBackgroundColor(String style) {
        if (style.equals(STYLE_DARK)) {
            return Color.BLACK;
        }

        if (style.equals(STYLE_LIGHT)) {
            return Color.WHITE;
        }

        return getThemeColor(getContext(), android.R.attr.windowBackground);
    }

    private void setHidden(boolean hide, String bar) {
        Window window = getActivity().getWindow();
        WindowInsetsControllerCompat windowInsetsControllerCompat = WindowCompat.getInsetsController(window, window.getDecorView());

        if (hide) {
            if (bar.isEmpty()) {
                windowInsetsControllerCompat.hide(WindowInsetsCompat.Type.systemBars());
            } else if (bar.equals(BAR_STATUS_BAR)) {
                windowInsetsControllerCompat.hide(WindowInsetsCompat.Type.statusBars());
            } else if (bar.equals(BAR_GESTURE_BAR)) {
                windowInsetsControllerCompat.hide(WindowInsetsCompat.Type.navigationBars());
            }
            return;
        }

        if (bar.isEmpty()) {
            windowInsetsControllerCompat.show(WindowInsetsCompat.Type.systemBars());
        } else if (bar.equals(BAR_STATUS_BAR)) {
            windowInsetsControllerCompat.show(WindowInsetsCompat.Type.statusBars());
        } else if (bar.equals(BAR_GESTURE_BAR)) {
            windowInsetsControllerCompat.show(WindowInsetsCompat.Type.navigationBars());
        }
    }

    private String getStyleForTheme() {
        int currentNightMode = getActivity().getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        if (currentNightMode != Configuration.UI_MODE_NIGHT_YES) {
            return STYLE_LIGHT;
        }
        return STYLE_DARK;
    }

    public int getThemeColor(Context context, int attrRes) {
        TypedValue typedValue = new TypedValue();

        Resources.Theme theme = context.getTheme();
        theme.resolveAttribute(attrRes, typedValue, true);
        return typedValue.data;
    }

    private Integer getWebViewMajorVersion() {
        PackageInfo info = WebViewCompat.getCurrentWebViewPackage(getContext());
        return info != null ? parseWebViewMajorVersion(info.versionName) : 0;
    }

    static int parseWebViewMajorVersion(String versionName) {
        if (versionName == null) {
            return 0;
        }

        Matcher matcher = WEBVIEW_MAJOR_VERSION_PATTERN.matcher(versionName);
        if (!matcher.find()) {
            return 0;
        }

        try {
            return Integer.parseInt(matcher.group());
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private int getBottomInset(Insets systemBarsInsets, Insets imeInsets, boolean keyboardVisible) {
        // Only the part of the navigation bar the IME doesn't cover is left for the page to clear:
        // none for a docked IME, all of it for a floating one.
        // Deliberately not gated on the WebView version: measured on 148-156, Chromium corrects
        // this itself on API 35+ but not on API 29-34.
        if (keyboardVisible) {
            return Math.max(0, systemBarsInsets.bottom - imeInsets.bottom);
        }

        return systemBarsInsets.bottom;
    }
}
