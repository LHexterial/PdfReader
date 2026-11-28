package io.lexipdf.app;

import android.content.ActivityNotFoundException;
import android.content.ComponentCallbacks2;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup.MarginLayoutParams;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.appcompat.app.AlertDialog;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int MIN_WEBVIEW_MAJOR_VERSION = 110;
    private static final String EXTRA_CUSTOM_TABS_SESSION = "android.support.customtabs.extra.SESSION";
    private static final String EXTRA_CUSTOM_TABS_TOOLBAR_COLOR = "android.support.customtabs.extra.TOOLBAR_COLOR";

    private int systemBarColor;
    private boolean lightSystemBars = true;
    private boolean immersiveMode = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SystemBarsPlugin.class);
        registerPlugin(LexiPdfIntentPlugin.class);
        boolean nightMode = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
        systemBarColor = getColor(R.color.window_background);
        lightSystemBars = !nightMode;
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams params = getWindow().getAttributes();
            params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(params);
        }

        if (getBridge() != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            applyEdgeToEdgeInsets(getBridge().getWebView());
            getWindow().setNavigationBarContrastEnforced(false);
        }
        setSystemBarTheme(systemBarColor, lightSystemBars);
        warnAboutOldWebView();
        LexiPdfIntentPlugin.handleIntent(this, getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        LexiPdfIntentPlugin.handleIntent(this, intent);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        setSystemBarTheme(systemBarColor, lightSystemBars);
        if (immersiveMode) setImmersiveMode(true);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level < ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW) return;
        if (getBridge() == null || getBridge().getWebView() == null) return;
        WebView webView = getBridge().getWebView();
        runOnUiThread(() -> {
            if (isFinishing() || isDestroyed()) return;
            // Clear only in-memory HTTP cache (keep IndexedDB/localStorage intact) and notify JS listeners.
            webView.clearCache(false);
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('lexipdf:trim-memory',{detail:{level:" + level + "}}));",
                null
            );
        });
    }

    private void applyEdgeToEdgeInsets(WebView webView) {
        // Keep Capacitor's Android 15 system bar and cutout margins, and also account for the keyboard.
        ViewCompat.setOnApplyWindowInsetsListener(webView, (view, windowInsets) -> {
            int mask = immersiveMode
                ? WindowInsetsCompat.Type.ime()
                : WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime();
            Insets insets = windowInsets.getInsets(mask);
            MarginLayoutParams margins = (MarginLayoutParams) view.getLayoutParams();
            if (margins.leftMargin != insets.left || margins.topMargin != insets.top
                || margins.rightMargin != insets.right || margins.bottomMargin != insets.bottom) {
                margins.setMargins(insets.left, insets.top, insets.right, insets.bottom);
                view.setLayoutParams(margins);
            }
            return WindowInsetsCompat.CONSUMED;
        });
        ViewCompat.requestApplyInsets(webView);
    }

    @SuppressWarnings("deprecation")
    void setSystemBarTheme(int color, boolean lightBackground) {
        systemBarColor = color;
        lightSystemBars = lightBackground;

        Window window = getWindow();
        View decor = window.getDecorView();
        window.setBackgroundDrawable(new ColorDrawable(color));
        if (getBridge() != null && getBridge().getWebView().getParent() instanceof View container) {
            // Android 15 draws transparent system bars over the WebView's inset margins.
            container.setBackgroundColor(color);
        }

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                window.setNavigationBarDividerColor(Color.TRANSPARENT);
            }
        }
        WindowInsetsControllerCompat insetsController = WindowCompat.getInsetsController(window, decor);
        insetsController.setAppearanceLightStatusBars(lightBackground);
        insetsController.setAppearanceLightNavigationBars(lightBackground);
    }

    void setImmersiveMode(boolean immersive) {
        immersiveMode = immersive;
        Window window = getWindow();
        View decor = window.getDecorView();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        if (immersive) {
            controller.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
        if (getBridge() != null && getBridge().getWebView() != null) {
            ViewCompat.requestApplyInsets(getBridge().getWebView());
        }
    }

    void setKeepScreenOn(boolean enabled) {
        if (enabled) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    boolean openExternalUrl(String url, Integer toolbarColor) {
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme();
        if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) {
            return false;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        Bundle extras = new Bundle();
        extras.putBinder(EXTRA_CUSTOM_TABS_SESSION, null);
        intent.putExtras(extras);
        if (toolbarColor != null) {
            intent.putExtra(EXTRA_CUSTOM_TABS_TOOLBAR_COLOR, toolbarColor.intValue());
        }
        try {
            startActivity(intent);
            return true;
        } catch (ActivityNotFoundException ignored) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
                return true;
            } catch (ActivityNotFoundException noBrowser) {
                return false;
            }
        }
    }

    private void warnAboutOldWebView() {
        PackageInfo provider = WebViewCompat.getCurrentWebViewPackage(this);
        if (provider == null || provider.versionName == null) return;

        int major;
        try {
            major = Integer.parseInt(provider.versionName.split("\\.", 2)[0]);
        } catch (NumberFormatException ignored) {
            return;
        }
        if (major >= MIN_WEBVIEW_MAJOR_VERSION) return;

        getWindow().getDecorView().post(() -> {
            if (isFinishing() || isDestroyed()) return;
            new AlertDialog.Builder(this)
                .setTitle(R.string.webview_update_title)
                .setMessage(R.string.webview_update_message)
                .setNegativeButton(R.string.webview_update_later, null)
                .setPositiveButton(R.string.webview_update_action, (dialog, which) -> openWebViewUpdate(provider.packageName))
                .show();
        });
    }

    private void openWebViewUpdate(String packageName) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + packageName)));
        } catch (ActivityNotFoundException ignored) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + packageName)));
            } catch (ActivityNotFoundException noBrowser) {
                // The user may still update the provider through the device's own app store.
            }
        }
    }
}
