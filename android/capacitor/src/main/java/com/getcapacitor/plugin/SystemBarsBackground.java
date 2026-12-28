package com.getcapacitor.plugin;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.Drawable;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.graphics.Insets;

class SystemBarsBackground extends Drawable {

    private final Paint paint = new Paint();
    private int statusBarColor;
    private int navigationBarColor;
    private Insets navigationBarInsets = Insets.NONE;

    void setColors(int statusBarColor, int navigationBarColor) {
        if (this.statusBarColor == statusBarColor && this.navigationBarColor == navigationBarColor) {
            return;
        }

        this.statusBarColor = statusBarColor;
        this.navigationBarColor = navigationBarColor;
        invalidateSelf();
    }

    void setNavigationBarInsets(Insets navigationBarInsets) {
        if (this.navigationBarInsets.equals(navigationBarInsets)) {
            return;
        }

        this.navigationBarInsets = navigationBarInsets;
        invalidateSelf();
    }

    @Override
    public void draw(@NonNull Canvas canvas) {
        Rect bounds = getBounds();

        paint.setColor(statusBarColor);
        canvas.drawRect(bounds, paint);

        paint.setColor(navigationBarColor);
        if (navigationBarInsets.bottom > 0) {
            canvas.drawRect(bounds.left, bounds.bottom - navigationBarInsets.bottom, bounds.right, bounds.bottom, paint);
        }
        if (navigationBarInsets.left > 0) {
            canvas.drawRect(bounds.left, bounds.top, bounds.left + navigationBarInsets.left, bounds.bottom, paint);
        }
        if (navigationBarInsets.right > 0) {
            canvas.drawRect(bounds.right - navigationBarInsets.right, bounds.top, bounds.right, bounds.bottom, paint);
        }
    }

    @Override
    public void setAlpha(int alpha) {}

    @Override
    public void setColorFilter(@Nullable ColorFilter colorFilter) {}

    @Override
    public int getOpacity() {
        return PixelFormat.OPAQUE;
    }
}
