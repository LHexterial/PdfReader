package io.lexipdf.app;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "LexiPDFSystemBars")
public class SystemBarsPlugin extends Plugin {
    @PluginMethod
    public void setTheme(PluginCall call) {
        String color = call.getString("color", "");
        String style = call.getString("style", "");
        if (!color.matches("#[0-9a-fA-F]{6}") || !("LIGHT".equals(style) || "DARK".equals(style))) {
            call.reject("Expected a #RRGGBB color and a LIGHT or DARK style.");
            return;
        }

        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(() -> {
            activity.setSystemBarTheme(Color.parseColor(color), "LIGHT".equals(style));
            call.resolve();
        });
    }

    @PluginMethod
    public void setImmersive(PluginCall call) {
        boolean immersive = Boolean.TRUE.equals(call.getBoolean("immersive", false));
        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(() -> {
            activity.setImmersiveMode(immersive);
            call.resolve();
        });
    }

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(() -> {
            activity.setKeepScreenOn(enabled);
            call.resolve();
        });
    }

    @PluginMethod
    public void openExternalUrl(PluginCall call) {
        String url = call.getString("url", "");
        String colorText = call.getString("toolbarColor", "");
        Integer toolbarColor = colorText != null && colorText.matches("#[0-9a-fA-F]{6}")
            ? Color.parseColor(colorText)
            : null;
        MainActivity activity = (MainActivity) getActivity();
        activity.runOnUiThread(() -> {
            if (activity.openExternalUrl(url, toolbarColor)) {
                call.resolve();
            } else {
                call.reject("Could not open external URL.");
            }
        });
    }
}
