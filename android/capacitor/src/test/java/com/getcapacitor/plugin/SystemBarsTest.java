package com.getcapacitor.plugin;

import static org.junit.Assert.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.mockStatic;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import android.view.View;
import android.view.Window;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Bridge;
import java.lang.reflect.Method;
import org.junit.Test;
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
