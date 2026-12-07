package io.lexipdf.app;

import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.webkit.WebView;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(name = "LexiPDFReaderControls")
public class ReaderControlsPlugin extends Plugin {
    private static final int MAX_EXCLUSION_RECTS = 4;

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        MainActivity activity = getMainActivity();
        if (activity == null) {
            call.reject("Activity is unavailable.");
            return;
        }
        activity.runOnUiThread(() -> {
            activity.setKeepScreenOn(enabled);
            call.resolve();
        });
    }

    @PluginMethod
    public void haptic(PluginCall call) {
        String kind = call.getString("kind", "light");
        int feedbackConstant = mapHapticKind(kind);
        MainActivity activity = getMainActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                // Respect the system touch-feedback setting (never pass FLAG_IGNORE_GLOBAL_SETTING).
                webView.performHapticFeedback(feedbackConstant);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setGestureExclusionRects(PluginCall call) {
        JSArray rectsArray = call.getArray("rects");
        List<float[]> cssRects = new ArrayList<>();
        if (rectsArray != null) {
            int count = Math.min(rectsArray.length(), MAX_EXCLUSION_RECTS);
            for (int i = 0; i < count; i++) {
                try {
                    JSONObject item = rectsArray.getJSONObject(i);
                    double left = item.optDouble("left", Double.NaN);
                    double top = item.optDouble("top", Double.NaN);
                    double right = item.optDouble("right", Double.NaN);
                    double bottom = item.optDouble("bottom", Double.NaN);
                    if (Double.isFinite(left) && Double.isFinite(top)
                        && Double.isFinite(right) && Double.isFinite(bottom)
                        && right > left && bottom > top) {
                        cssRects.add(new float[] { (float) left, (float) top, (float) right, (float) bottom });
                    }
                } catch (JSONException ignored) {
                    // Ignore malformed rect entries while preserving valid ones.
                }
            }
        }

        MainActivity activity = getMainActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            activity.setWebViewGestureExclusionRects(cssRects);
            call.resolve();
        });
    }

    private MainActivity getMainActivity() {
        return getActivity() instanceof MainActivity main ? main : null;
    }

    private static int mapHapticKind(String kind) {
        if ("selection".equals(kind)) {
            return HapticFeedbackConstants.KEYBOARD_TAP;
        }
        if ("success".equals(kind)) {
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? HapticFeedbackConstants.CONFIRM
                : HapticFeedbackConstants.LONG_PRESS;
        }
        return HapticFeedbackConstants.CLOCK_TICK;
    }
}
