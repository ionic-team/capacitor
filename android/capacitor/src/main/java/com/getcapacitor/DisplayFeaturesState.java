package com.getcapacitor;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class DisplayFeaturesState {

    static final String CONTINUOUS = "continuous";
    static final String FOLDED = "folded";

    static final class Fold {

        final int left;
        final int top;
        final int right;
        final int bottom;
        final boolean vertical;
        final boolean separating;
        final boolean halfOpened;

        Fold(int left, int top, int right, int bottom, boolean vertical, boolean separating, boolean halfOpened) {
            this.left = left;
            this.top = top;
            this.right = right;
            this.bottom = bottom;
            this.vertical = vertical;
            this.separating = separating;
            this.halfOpened = halfOpened;
        }
    }

    static final class Segment {

        final double left;
        final double top;
        final double width;
        final double height;

        Segment(double left, double top, double width, double height) {
            this.left = left;
            this.top = top;
            this.width = width;
            this.height = height;
        }
    }

    // Device-level, unlike posture: true once a fold has been reported on this device.
    final boolean foldable;
    final String posture;
    final List<Segment> segments;

    private DisplayFeaturesState(boolean foldable, String posture, List<Segment> segments) {
        this.foldable = foldable;
        this.posture = posture;
        this.segments = Collections.unmodifiableList(segments);
    }

    /**
     * Computes the posture and the WebView's viewport segments.
     *
     * @param fold the window's folding feature in window px, or null if there is none
     * @param webLeft the WebView's left edge in window px
     * @param webTop the WebView's top edge in window px
     * @param webWidth the WebView's width in px
     * @param webHeight the WebView's height in px
     * @param density the display density used to convert px to CSS px
     */
    static DisplayFeaturesState compute(Fold fold, int webLeft, int webTop, int webWidth, int webHeight, float density) {
        return compute(fold, false, webLeft, webTop, webWidth, webHeight, density);
    }

    /**
     * Computes the posture and the WebView's viewport segments, given whether the device is foldable.
     *
     * @param foldable whether the device has reported a fold, regardless of the current posture
     */
    static DisplayFeaturesState compute(Fold fold, boolean foldable, int webLeft, int webTop, int webWidth, int webHeight, float density) {
        String posture = fold != null && fold.halfOpened ? FOLDED : CONTINUOUS;
        int webRight = webLeft + webWidth;
        int webBottom = webTop + webHeight;
        List<Segment> segments = new ArrayList<>();

        if (fold != null && fold.separating && fold.vertical && fold.left > webLeft && fold.right < webRight) {
            segments.add(toCss(webLeft, webTop, fold.left, webBottom, webLeft, webTop, density));
            segments.add(toCss(fold.right, webTop, webRight, webBottom, webLeft, webTop, density));
        } else if (fold != null && fold.separating && !fold.vertical && fold.top > webTop && fold.bottom < webBottom) {
            segments.add(toCss(webLeft, webTop, webRight, fold.top, webLeft, webTop, density));
            segments.add(toCss(webLeft, fold.bottom, webRight, webBottom, webLeft, webTop, density));
        } else {
            segments.add(toCss(webLeft, webTop, webRight, webBottom, webLeft, webTop, density));
        }

        return new DisplayFeaturesState(foldable, posture, segments);
    }

    private static Segment toCss(int left, int top, int right, int bottom, int originLeft, int originTop, float density) {
        return new Segment((left - originLeft) / density, (top - originTop) / density, (right - left) / density, (bottom - top) / density);
    }

    /** The polyfill reads a single segment from the live viewport, so its size is not part of the layout. */
    boolean hasSameLayout(DisplayFeaturesState other) {
        if (foldable != other.foldable || !posture.equals(other.posture) || segments.size() != other.segments.size()) {
            return false;
        }
        if (segments.size() == 1) {
            return true;
        }
        for (int i = 0; i < segments.size(); i++) {
            Segment a = segments.get(i);
            Segment b = other.segments.get(i);
            if (a.left != b.left || a.top != b.top || a.width != b.width || a.height != b.height) {
                return false;
            }
        }
        return true;
    }

    String toJson() {
        try {
            JSONArray segmentsJson = new JSONArray();
            for (Segment segment : segments) {
                segmentsJson.put(
                    new JSONObject()
                        .put("left", segment.left)
                        .put("top", segment.top)
                        .put("width", segment.width)
                        .put("height", segment.height)
                );
            }
            return new JSONObject().put("foldable", foldable).put("posture", posture).put("segments", segmentsJson).toString();
        } catch (JSONException e) {
            throw new IllegalStateException("Unable to serialize display features state", e);
        }
    }
}
