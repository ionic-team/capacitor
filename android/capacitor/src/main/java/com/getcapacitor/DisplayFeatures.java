package com.getcapacitor;

import android.app.Activity;
import android.graphics.Rect;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import androidx.core.util.Consumer;
import androidx.window.java.layout.WindowInfoTrackerCallbackAdapter;
import androidx.window.layout.DisplayFeature;
import androidx.window.layout.FoldingFeature;
import androidx.window.layout.WindowInfoTracker;
import androidx.window.layout.WindowLayoutInfo;

class DisplayFeatures {

    static final String NATIVE_INTERFACE_NAME = "__osDisplayFeaturesNative";

    private final Activity activity;
    private final WebView webView;
    private final WindowInfoTrackerCallbackAdapter windowInfoTracker;
    private final Consumer<WindowLayoutInfo> layoutInfoListener = this::onWindowLayoutInfo;
    private final View.OnLayoutChangeListener webViewLayoutListener = (v, l, t, r, b, oldL, oldT, oldR, oldB) -> refresh();

    private FoldingFeature foldingFeature;
    private boolean foldable;
    private DisplayFeaturesState current;
    private volatile String state;

    DisplayFeatures(Activity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
        this.windowInfoTracker = new WindowInfoTrackerCallbackAdapter(WindowInfoTracker.getOrCreate(activity));
        // Static hardware property, so it is known before the first layout. The string is PackageManager.FEATURE_SENSOR_HINGE_ANGLE
        // (API 30), inlined to keep minSdk 26 lint-clean.
        this.foldable = activity.getPackageManager().hasSystemFeature("android.hardware.sensor.hinge_angle");
        this.current = compute();
        this.state = current.toJson();
        webView.addJavascriptInterface(this, NATIVE_INTERFACE_NAME);
        webView.addOnLayoutChangeListener(webViewLayoutListener);
    }

    @JavascriptInterface
    public String getState() {
        return state;
    }

    void start() {
        windowInfoTracker.addWindowLayoutInfoListener(activity, ContextCompat.getMainExecutor(activity), layoutInfoListener);
    }

    void stop() {
        windowInfoTracker.removeWindowLayoutInfoListener(layoutInfoListener);
    }

    private void onWindowLayoutInfo(WindowLayoutInfo layoutInfo) {
        foldingFeature = null;
        for (DisplayFeature feature : layoutInfo.getDisplayFeatures()) {
            if (feature instanceof FoldingFeature) {
                foldingFeature = (FoldingFeature) feature;
                // Fallback for devices without the hinge sensor feature. Sticky for the activity's lifetime.
                foldable = true;
                break;
            }
        }
        refresh();
    }

    private void refresh() {
        DisplayFeaturesState next = compute();
        if (next.hasSameLayout(current)) {
            return;
        }
        current = next;
        state = next.toJson();
        webView.evaluateJavascript("window.__osDisplayFeatures && window.__osDisplayFeatures.update(" + state + ")", null);
    }

    private DisplayFeaturesState compute() {
        int[] location = new int[2];
        webView.getLocationInWindow(location);
        float density = activity.getResources().getDisplayMetrics().density;
        return DisplayFeaturesState.compute(
            toFold(foldingFeature),
            foldable,
            location[0],
            location[1],
            webView.getWidth(),
            webView.getHeight(),
            density
        );
    }

    private static DisplayFeaturesState.Fold toFold(FoldingFeature feature) {
        if (feature == null) {
            return null;
        }
        Rect bounds = feature.getBounds();
        return new DisplayFeaturesState.Fold(
            bounds.left,
            bounds.top,
            bounds.right,
            bounds.bottom,
            feature.getOrientation() == FoldingFeature.Orientation.VERTICAL,
            feature.isSeparating(),
            feature.getState() == FoldingFeature.State.HALF_OPENED
        );
    }
}
