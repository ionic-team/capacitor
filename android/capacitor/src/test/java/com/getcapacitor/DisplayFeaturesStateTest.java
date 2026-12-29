package com.getcapacitor;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

public class DisplayFeaturesStateTest {

    private static final double DELTA = 0.0001;

    private static void assertSegment(DisplayFeaturesState.Segment segment, double left, double top, double width, double height) {
        assertEquals(left, segment.left, DELTA);
        assertEquals(top, segment.top, DELTA);
        assertEquals(width, segment.width, DELTA);
        assertEquals(height, segment.height, DELTA);
    }

    @Test
    public void singleSegmentSizeIsNotPartOfTheLayout() {
        DisplayFeaturesState before = DisplayFeaturesState.compute(null, 0, 0, 1080, 2400, 2f);
        DisplayFeaturesState after = DisplayFeaturesState.compute(null, 0, 0, 1080, 1400, 2f);
        assertTrue(before.hasSameLayout(after));
    }

    @Test
    public void splitAndPostureArePartOfTheLayout() {
        DisplayFeaturesState.Fold fold = new DisplayFeaturesState.Fold(1000, 0, 1040, 2000, true, true, false);
        DisplayFeaturesState.Fold halfOpened = new DisplayFeaturesState.Fold(1000, 0, 1040, 2000, true, true, true);
        DisplayFeaturesState.Fold moved = new DisplayFeaturesState.Fold(900, 0, 940, 2000, true, true, false);
        DisplayFeaturesState split = DisplayFeaturesState.compute(fold, 0, 0, 2040, 2000, 1f);
        assertTrue(split.hasSameLayout(DisplayFeaturesState.compute(fold, 0, 0, 2040, 2000, 1f)));
        assertFalse(split.hasSameLayout(DisplayFeaturesState.compute(null, 0, 0, 2040, 2000, 1f)));
        assertFalse(split.hasSameLayout(DisplayFeaturesState.compute(moved, 0, 0, 2040, 2000, 1f)));
        assertFalse(split.hasSameLayout(DisplayFeaturesState.compute(halfOpened, 0, 0, 2040, 2000, 1f)));
    }

    @Test
    public void noFoldIsContinuousWithOneSegment() {
        DisplayFeaturesState state = DisplayFeaturesState.compute(null, 0, 0, 1080, 2400, 2f);
        assertEquals(DisplayFeaturesState.CONTINUOUS, state.posture);
        assertEquals(1, state.segments.size());
        assertSegment(state.segments.get(0), 0, 0, 540, 1200);
    }

    @Test
    public void halfOpenedVerticalFoldSplitsLeftAndRight() {
        DisplayFeaturesState.Fold fold = new DisplayFeaturesState.Fold(1000, 0, 1040, 2000, true, true, true);
        DisplayFeaturesState state = DisplayFeaturesState.compute(fold, 0, 0, 2040, 2000, 2f);
        assertEquals(DisplayFeaturesState.FOLDED, state.posture);
        assertEquals(2, state.segments.size());
        assertSegment(state.segments.get(0), 0, 0, 500, 1000);
        assertSegment(state.segments.get(1), 520, 0, 500, 1000);
    }

    @Test
    public void halfOpenedHorizontalFoldSplitsTopAndBottom() {
        DisplayFeaturesState.Fold fold = new DisplayFeaturesState.Fold(0, 1000, 2000, 1000, false, true, true);
        DisplayFeaturesState state = DisplayFeaturesState.compute(fold, 0, 0, 2000, 2000, 1f);
        assertEquals(DisplayFeaturesState.FOLDED, state.posture);
        assertSegment(state.segments.get(0), 0, 0, 2000, 1000);
        assertSegment(state.segments.get(1), 0, 1000, 2000, 1000);
    }

    @Test
    public void flatNonSeparatingFoldIsOneSegment() {
        DisplayFeaturesState.Fold fold = new DisplayFeaturesState.Fold(1000, 0, 1000, 2000, true, false, false);
        DisplayFeaturesState state = DisplayFeaturesState.compute(fold, 0, 0, 2000, 2000, 1f);
        assertEquals(DisplayFeaturesState.CONTINUOUS, state.posture);
        assertEquals(1, state.segments.size());
    }

    @Test
    public void flatSeparatingFoldIsContinuousWithTwoSegments() {
        DisplayFeaturesState.Fold fold = new DisplayFeaturesState.Fold(1000, 0, 1040, 2000, true, true, false);
        DisplayFeaturesState state = DisplayFeaturesState.compute(fold, 0, 0, 2040, 2000, 1f);
        assertEquals(DisplayFeaturesState.CONTINUOUS, state.posture);
        assertEquals(2, state.segments.size());
    }

    @Test
    public void foldOutsideWebViewIsOneSegment() {
        DisplayFeaturesState.Fold fold = new DisplayFeaturesState.Fold(1000, 0, 1040, 2000, true, true, true);
        DisplayFeaturesState state = DisplayFeaturesState.compute(fold, 1040, 0, 1000, 2000, 1f);
        assertEquals(1, state.segments.size());
        assertSegment(state.segments.get(0), 0, 0, 1000, 2000);
    }

    @Test
    public void segmentsAreRelativeToWebViewOrigin() {
        DisplayFeaturesState.Fold fold = new DisplayFeaturesState.Fold(1000, 0, 1040, 2000, true, true, true);
        DisplayFeaturesState state = DisplayFeaturesState.compute(fold, 200, 100, 1640, 1900, 2f);
        assertSegment(state.segments.get(0), 0, 0, 400, 950);
        assertSegment(state.segments.get(1), 420, 0, 400, 950);
    }

    @Test
    public void toJsonMatchesPolyfillShape() throws JSONException {
        DisplayFeaturesState state = DisplayFeaturesState.compute(null, 0, 0, 100, 200, 1f);
        JSONObject json = new JSONObject(state.toJson());
        assertEquals("continuous", json.getString("posture"));
        assertFalse(json.getBoolean("foldable"));
        JSONArray segments = json.getJSONArray("segments");
        assertEquals(1, segments.length());
        assertEquals(100, segments.getJSONObject(0).getDouble("width"), DELTA);
        assertEquals(200, segments.getJSONObject(0).getDouble("height"), DELTA);
    }

    @Test
    public void foldableIsPartOfTheLayoutAndJson() throws JSONException {
        DisplayFeaturesState flat = DisplayFeaturesState.compute(null, 0, 0, 1000, 2000, 1f);
        DisplayFeaturesState foldable = DisplayFeaturesState.compute(null, true, 0, 0, 1000, 2000, 1f);
        assertFalse(flat.hasSameLayout(foldable));
        assertTrue(new JSONObject(foldable.toJson()).getBoolean("foldable"));
        assertEquals("continuous", new JSONObject(foldable.toJson()).getString("posture"));
    }
}
