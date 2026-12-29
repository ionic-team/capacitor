package com.getcapacitor;

import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.mockito.Mockito.mock;

import androidx.window.layout.DisplayFeature;
import androidx.window.layout.FoldingFeature;
import java.util.Arrays;
import java.util.Collections;
import org.junit.Test;

public class DisplayFeaturesTest {

    @Test
    public void noFeaturesIsNoFold() {
        assertNull(DisplayFeatures.findFold(Collections.emptyList()));
    }

    @Test
    public void otherFeaturesAreNotAFold() {
        DisplayFeature other = mock(DisplayFeature.class);
        assertNull(DisplayFeatures.findFold(Collections.singletonList(other)));
    }

    @Test
    public void returnsTheFoldAmongOtherFeatures() {
        DisplayFeature other = mock(DisplayFeature.class);
        FoldingFeature fold = mock(FoldingFeature.class);
        assertSame(fold, DisplayFeatures.findFold(Arrays.asList(other, fold)));
    }
}
