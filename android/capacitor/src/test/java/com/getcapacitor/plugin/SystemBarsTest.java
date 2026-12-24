package com.getcapacitor.plugin;

import static org.junit.Assert.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.intThat;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockConstruction;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import android.content.Context;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.graphics.Color;
import android.util.TypedValue;
import android.view.View;
import android.view.Window;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import java.lang.reflect.Method;
import org.junit.Test;
import org.mockito.ArgumentCaptor;
import org.mockito.MockedConstruction;
import org.mockito.MockedStatic;

public class SystemBarsTest {

    @Test
    public void showWithEmptyBarShowsSystemBars() throws Exception {
        WindowInsetsControllerCompat controller = invokeSetHidden("");

        verify(controller).show(WindowInsetsCompat.Type.systemBars());
        verify(controller, never()).show(WindowInsetsCompat.Type.statusBars());
        verify(controller, never()).show(WindowInsetsCompat.Type.navigationBars());
    }

    @Test
    public void showWithStatusBarShowsOnlyStatusBars() throws Exception {
        WindowInsetsControllerCompat controller = invokeSetHidden("StatusBar");

        verify(controller).show(WindowInsetsCompat.Type.statusBars());
        verify(controller, never()).show(WindowInsetsCompat.Type.systemBars());
        verify(controller, never()).show(WindowInsetsCompat.Type.navigationBars());
    }

    @Test
    public void showWithNavigationBarShowsOnlyNavigationBars() throws Exception {
        WindowInsetsControllerCompat controller = invokeSetHidden("NavigationBar");

        verify(controller).show(WindowInsetsCompat.Type.navigationBars());
        verify(controller, never()).show(WindowInsetsCompat.Type.systemBars());
        verify(controller, never()).show(WindowInsetsCompat.Type.statusBars());
    }

    @Test
    public void getStyleReturnsDefaultAfterSettingDefault() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DEFAULT", "");

            verify(fixture.controller).setAppearanceLightStatusBars(true);
            assertEquals("DEFAULT", fixture.getStyle("StatusBar"));
            assertEquals("DEFAULT", fixture.getStyle("NavigationBar"));
        }
    }

    @Test
    public void getStyleReturnsStyleOfRequestedBar() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("LIGHT", "");
            fixture.setStyle("DARK", "NavigationBar");

            assertEquals("LIGHT", fixture.getStyle("StatusBar"));
            assertEquals("DARK", fixture.getStyle("NavigationBar"));
        }
    }

    @Test
    public void getStyleDefaultsToStatusBar() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DARK", "StatusBar");

            assertEquals("DARK", fixture.getStyle(null));
        }
    }

    @Test
    public void configurationChangeReappliesDefaultStyleForNewTheme() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DEFAULT", "");
            verify(fixture.controller).setAppearanceLightStatusBars(true);
            verify(fixture.controller).setAppearanceLightNavigationBars(true);

            fixture.configuration.uiMode = Configuration.UI_MODE_NIGHT_YES;
            fixture.plugin.handleOnConfigurationChanged(fixture.configuration);

            verify(fixture.controller).setAppearanceLightStatusBars(false);
            verify(fixture.controller).setAppearanceLightNavigationBars(false);
        }
    }

    @Test
    public void getStyleReturnsDefaultBeforeAnyStyleIsSet() {
        try (StyleFixture fixture = new StyleFixture()) {
            assertEquals("DEFAULT", fixture.getStyle("StatusBar"));
            assertEquals("DEFAULT", fixture.getStyle("NavigationBar"));
        }
    }

    @Test
    public void settingStatusBarStyleLeavesNavigationBarUntouched() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DARK", "StatusBar");

            verify(fixture.controller, never()).setAppearanceLightNavigationBars(anyBoolean());
            assertEquals("DEFAULT", fixture.getStyle("NavigationBar"));
        }
    }

    @Test
    public void defaultStyleUsesDarkAppearanceInNightModeButReportsDefault() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.configuration.uiMode = Configuration.UI_MODE_NIGHT_YES;
            fixture.setStyle("DEFAULT", "");

            verify(fixture.controller).setAppearanceLightStatusBars(false);
            verify(fixture.controller).setAppearanceLightNavigationBars(false);
            assertEquals("DEFAULT", fixture.getStyle("StatusBar"));
            assertEquals("DEFAULT", fixture.getStyle("NavigationBar"));
        }
    }

    @Test
    public void unknownStyleIsTreatedAsDefault() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("PURPLE", "");

            verify(fixture.controller).setAppearanceLightStatusBars(true);
            verify(fixture.controller).setAppearanceLightNavigationBars(true);
            assertEquals("DEFAULT", fixture.getStyle("StatusBar"));
            assertEquals("DEFAULT", fixture.getStyle("NavigationBar"));
        }
    }

    @Test
    public void lowercaseStyleIsAccepted() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("dark", "");

            verify(fixture.controller).setAppearanceLightStatusBars(false);
            verify(fixture.controller).setAppearanceLightNavigationBars(false);
            assertEquals("DARK", fixture.getStyle("StatusBar"));
            assertEquals("DARK", fixture.getStyle("NavigationBar"));
        }
    }

    @Test
    public void configurationChangeKeepsExplicitDarkStyle() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.configuration.uiMode = Configuration.UI_MODE_NIGHT_YES;
            fixture.setStyle("DARK", "");

            fixture.configuration.uiMode = Configuration.UI_MODE_NIGHT_NO;
            fixture.plugin.handleOnConfigurationChanged(fixture.configuration);

            verify(fixture.controller, never()).setAppearanceLightStatusBars(true);
            verify(fixture.controller, never()).setAppearanceLightNavigationBars(true);
            assertEquals("DARK", fixture.getStyle("StatusBar"));
            assertEquals("DARK", fixture.getStyle("NavigationBar"));
        }
    }

    @Test
    public void darkStylePaintsDecorBlackOnLightSystem() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DARK", "");

            verify(fixture.background()).setColors(Color.BLACK, Color.BLACK);
        }
    }

    @Test
    public void lightStylePaintsDecorWhiteOnDarkSystem() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.configuration.uiMode = Configuration.UI_MODE_NIGHT_YES;
            fixture.setStyle("LIGHT", "");

            verify(fixture.background()).setColors(Color.WHITE, Color.WHITE);
        }
    }

    @Test
    public void defaultStylePaintsDecorWithThemeBackground() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.configuration.uiMode = Configuration.UI_MODE_NIGHT_YES;
            fixture.setStyle("DEFAULT", "");

            verify(fixture.background()).setColors(DARK_THEME_BACKGROUND, DARK_THEME_BACKGROUND);
        }
    }

    @Test
    public void configurationChangeRepaintsDecorForDefaultStyle() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DEFAULT", "");
            verify(fixture.background()).setColors(LIGHT_THEME_BACKGROUND, LIGHT_THEME_BACKGROUND);

            fixture.configuration.uiMode = Configuration.UI_MODE_NIGHT_YES;
            fixture.plugin.handleOnConfigurationChanged(fixture.configuration);

            verify(fixture.background(), atLeastOnce()).setColors(DARK_THEME_BACKGROUND, DARK_THEME_BACKGROUND);
        }
    }

    @Test
    public void configurationChangeKeepsDecorColorForExplicitStyle() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DARK", "");

            fixture.configuration.uiMode = Configuration.UI_MODE_NIGHT_YES;
            fixture.plugin.handleOnConfigurationChanged(fixture.configuration);

            verify(fixture.background(), atLeastOnce()).setColors(Color.BLACK, Color.BLACK);
            verify(fixture.background(), never()).setColors(anyInt(), intThat((color) -> color != Color.BLACK));
            verify(fixture.background(), never()).setColors(intThat((color) -> color != Color.BLACK), anyInt());
        }
    }

    @Test
    public void decorPaintsEachBarWithItsOwnStyle() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DARK", "StatusBar");
            fixture.setStyle("LIGHT", "NavigationBar");

            verify(fixture.background()).setColors(Color.BLACK, Color.WHITE);
        }
    }

    @Test
    public void decorPaintsGestureBarStyleWhenStatusBarIsDefault() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DARK", "NavigationBar");

            verify(fixture.background()).setColors(LIGHT_THEME_BACKGROUND, Color.BLACK);
        }
    }

    @Test
    public void decorBackgroundIsInstalledOnce() throws Exception {
        try (StyleFixture fixture = new StyleFixture()) {
            fixture.setStyle("DARK", "StatusBar");
            fixture.setStyle("LIGHT", "NavigationBar");

            assertEquals(1, fixture.backgrounds.constructed().size());
            verify(fixture.decorView).setBackground(fixture.background());
        }
    }

    private static final int LIGHT_THEME_BACKGROUND = 0xFFFAFAFA;
    private static final int DARK_THEME_BACKGROUND = 0xFF303030;

    private static class StyleFixture implements AutoCloseable {

        final SystemBars plugin = new SystemBars();
        final Configuration configuration = mock(Configuration.class);
        final WindowInsetsControllerCompat controller = mock(WindowInsetsControllerCompat.class);
        final View decorView = mock(View.class);
        private final MockedStatic<WindowCompat> windowCompat = mockStatic(WindowCompat.class);
        private final MockedConstruction<TypedValue> typedValues = mockConstruction(TypedValue.class);
        final MockedConstruction<SystemBarsBackground> backgrounds = mockConstruction(SystemBarsBackground.class);

        StyleFixture() {
            Bridge bridge = mock(Bridge.class);
            AppCompatActivity activity = mock(AppCompatActivity.class);
            Resources resources = mock(Resources.class);
            Context context = mock(Context.class);
            Window window = mock(Window.class);
            Resources.Theme theme = mock(Resources.Theme.class);

            configuration.uiMode = Configuration.UI_MODE_NIGHT_NO;
            when(bridge.getActivity()).thenReturn(activity);
            when(bridge.getContext()).thenReturn(context);
            when(context.getTheme()).thenReturn(theme);
            doAnswer((invocation) -> {
                TypedValue value = invocation.getArgument(1);
                boolean nightMode = configuration.uiMode == Configuration.UI_MODE_NIGHT_YES;
                value.data = nightMode ? DARK_THEME_BACKGROUND : LIGHT_THEME_BACKGROUND;
                return true;
            })
                .when(theme)
                .resolveAttribute(eq(android.R.attr.windowBackground), any(TypedValue.class), anyBoolean());
            when(activity.getResources()).thenReturn(resources);
            when(resources.getConfiguration()).thenReturn(configuration);
            when(activity.getWindow()).thenReturn(window);
            when(window.getDecorView()).thenReturn(decorView);
            doAnswer((invocation) -> {
                ((Runnable) invocation.getArgument(0)).run();
                return null;
            })
                .when(bridge)
                .executeOnMainThread(any(Runnable.class));
            doAnswer((invocation) -> {
                ((Runnable) invocation.getArgument(0)).run();
                return true;
            })
                .when(decorView)
                .post(any(Runnable.class));
            windowCompat.when(() -> WindowCompat.getInsetsController(window, decorView)).thenReturn(controller);

            plugin.setBridge(bridge);
        }

        void setStyle(String style, String bar) throws Exception {
            Method setStyle = SystemBars.class.getDeclaredMethod("setStyle", String.class, String.class);
            setStyle.setAccessible(true);
            setStyle.invoke(plugin, style, bar);
        }

        String getStyle(String bar) {
            PluginCall call = mock(PluginCall.class);
            when(call.getString("bar", "StatusBar")).thenReturn(bar == null ? "StatusBar" : bar);

            plugin.getStyle(call);

            ArgumentCaptor<JSObject> result = ArgumentCaptor.forClass(JSObject.class);
            verify(call).resolve(result.capture());
            return result.getValue().getString("style");
        }

        SystemBarsBackground background() {
            return backgrounds.constructed().get(0);
        }

        @Override
        public void close() {
            backgrounds.close();
            typedValues.close();
            windowCompat.close();
        }
    }

    @Test
    public void bottomInsetIsNavigationBarWhenKeyboardHidden() throws Exception {
        assertEquals(126, invokeGetBottomInset(126, 0, false));
    }

    @Test
    public void bottomInsetIsZeroWhenDockedKeyboardCoversNavigationBar() throws Exception {
        assertEquals(0, invokeGetBottomInset(126, 883, true));
    }

    @Test
    public void bottomInsetIsZeroWhenKeyboardInsetEqualsNavigationBar() throws Exception {
        assertEquals(0, invokeGetBottomInset(126, 126, true));
    }

    @Test
    public void bottomInsetIsUncoveredPartWhenKeyboardPartiallyCoversNavigationBar() throws Exception {
        assertEquals(76, invokeGetBottomInset(126, 50, true));
    }

    @Test
    public void bottomInsetIsNavigationBarWhenFloatingKeyboardCoversNothing() throws Exception {
        assertEquals(63, invokeGetBottomInset(63, 0, true));
    }

    @Test
    public void webViewMajorVersionIsParsedFromReleaseVersionName() {
        assertEquals(140, SystemBars.parseWebViewMajorVersion("140.0.7339.207"));
    }

    @Test
    public void webViewMajorVersionIsZeroForDeveloperBuild() {
        assertEquals(0, SystemBars.parseWebViewMajorVersion("Developer Build"));
    }

    @Test
    public void webViewMajorVersionIsZeroForEmptyVersionName() {
        assertEquals(0, SystemBars.parseWebViewMajorVersion(""));
    }

    @Test
    public void webViewMajorVersionIsZeroForDotOnlyVersionName() {
        assertEquals(0, SystemBars.parseWebViewMajorVersion("."));
    }

    @Test
    public void webViewMajorVersionIgnoresLeadingWhitespace() {
        assertEquals(140, SystemBars.parseWebViewMajorVersion(" 140.0.7339.207"));
    }

    @Test
    public void webViewMajorVersionIsZeroWhenNumberOverflows() {
        assertEquals(0, SystemBars.parseWebViewMajorVersion("99999999999.0"));
    }

    @Test
    public void webViewMajorVersionIsZeroForNullVersionName() {
        assertEquals(0, SystemBars.parseWebViewMajorVersion(null));
    }

    @Test
    public void cssPixelsRoundUpFractionalStatusBarInset() {
        // 97px / 2.8125 = 34.49dp; env(safe-area-inset-top) reports 35px
        assertEquals(35, SystemBars.toCssPixels(97, 2.8125f));
    }

    @Test
    public void cssPixelsRoundUpFractionalNavigationBarInset() {
        // 42px / 2.8125 = 14.93dp; env(safe-area-inset-bottom) reports 15px
        assertEquals(15, SystemBars.toCssPixels(42, 2.8125f));
    }

    @Test
    public void cssPixelsKeepWholeValues() {
        assertEquals(32, SystemBars.toCssPixels(96, 3f));
        assertEquals(24, SystemBars.toCssPixels(63, 2.625f));
    }

    @Test
    public void cssPixelsAreZeroForNoInset() {
        assertEquals(0, SystemBars.toCssPixels(0, 2.8125f));
    }

    private int invokeGetBottomInset(int navigationBarBottom, int imeBottom, boolean keyboardVisible) throws Exception {
        Method getBottomInset = SystemBars.class.getDeclaredMethod("getBottomInset", Insets.class, Insets.class, boolean.class);
        getBottomInset.setAccessible(true);
        return (int) getBottomInset.invoke(
            new SystemBars(),
            Insets.of(0, 0, 0, navigationBarBottom),
            Insets.of(0, 0, 0, imeBottom),
            keyboardVisible
        );
    }

    private WindowInsetsControllerCompat invokeSetHidden(String bar) throws Exception {
        SystemBars plugin = new SystemBars();
        Bridge bridge = mock(Bridge.class);
        AppCompatActivity activity = mock(AppCompatActivity.class);
        Window window = mock(Window.class);
        View decorView = mock(View.class);
        WindowInsetsControllerCompat controller = mock(WindowInsetsControllerCompat.class);

        when(bridge.getActivity()).thenReturn(activity);
        when(activity.getWindow()).thenReturn(window);
        when(window.getDecorView()).thenReturn(decorView);

        plugin.setBridge(bridge);

        try (MockedStatic<WindowCompat> windowCompat = mockStatic(WindowCompat.class)) {
            windowCompat.when(() -> WindowCompat.getInsetsController(window, decorView)).thenReturn(controller);

            Method setHidden = SystemBars.class.getDeclaredMethod("setHidden", boolean.class, String.class);
            setHidden.setAccessible(true);
            setHidden.invoke(plugin, false, bar);
        }

        return controller;
    }
}
