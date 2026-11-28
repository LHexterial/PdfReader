package io.lexipdf.app;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.OpenableColumns;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "LexiPdfIntent")
public class LexiPdfIntentPlugin extends Plugin {
    private static final String TAG = "LexiPdfIntent";
    private static final String INCOMING_DIR = "incoming";
    private static final int COPY_BUFFER_BYTES = 64 * 1024;
    private static final long MAX_CACHE_AGE_MS = 24L * 60 * 60 * 1000;
    private static final int MAX_CACHE_ENTRIES = 5;

    private static final ExecutorService IO_EXECUTOR = Executors.newSingleThreadExecutor();
    private static final Object LOCK = new Object();
    private static final List<JSObject> PENDING_FILES = new ArrayList<>();
    private static volatile LexiPdfIntentPlugin activeInstance;
    private static boolean consumerAttached = false;

    @Override
    public void load() {
        synchronized (LOCK) {
            activeInstance = this;
        }
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (LOCK) {
            if (activeInstance == this) {
                activeInstance = null;
                consumerAttached = false;
            }
        }
    }

    static void handleIntent(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        List<Uri> uris = extractPdfUris(intent, action);
        if (uris.isEmpty()) return;

        Context appContext = context.getApplicationContext();
        IO_EXECUTOR.execute(() -> {
            pruneIncomingCache(appContext);
            for (Uri uri : uris) {
                try {
                    JSObject item = copyUriToCache(appContext, uri);
                    if (item != null) dispatchIncomingItem(item);
                } catch (Exception error) {
                    Log.w(TAG, "Failed to import incoming PDF intent.", error);
                }
            }
        });
    }

    @PluginMethod
    public void consumePendingFiles(PluginCall call) {
        IO_EXECUTOR.execute(() -> {
            JSArray files = new JSArray();
            synchronized (LOCK) {
                consumerAttached = true;
                for (JSObject item : PENDING_FILES) {
                    files.put(item);
                }
                PENDING_FILES.clear();
            }
            JSObject result = new JSObject();
            result.put("files", files);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void clearIncomingFile(PluginCall call) {
        String uriText = call.getString("uri", "");
        if (uriText == null || uriText.isEmpty()) {
            call.resolve();
            return;
        }
        Context appContext = getContext().getApplicationContext();
        IO_EXECUTOR.execute(() -> {
            try {
                Uri parsed = Uri.parse(uriText);
                if ("file".equals(parsed.getScheme()) && parsed.getPath() != null) {
                    File incomingRoot = new File(appContext.getCacheDir(), INCOMING_DIR).getCanonicalFile();
                    File target = new File(parsed.getPath()).getCanonicalFile();
                    File parent = target.getParentFile();
                    if (parent != null && incomingRoot.equals(parent.getParentFile())) {
                        deleteRecursively(parent);
                    }
                }
            } catch (Exception error) {
                Log.w(TAG, "Could not clean up incoming PDF cache file.", error);
            }
            call.resolve();
        });
    }

    private static void dispatchIncomingItem(JSObject item) {
        LexiPdfIntentPlugin plugin;
        synchronized (LOCK) {
            if (consumerAttached && activeInstance != null) {
                plugin = activeInstance;
            } else {
                PENDING_FILES.add(item);
                return;
            }
        }
        plugin.notifyListeners("pdfIntentReceived", item, false);
    }

    @SuppressWarnings("deprecation")
    private static List<Uri> extractPdfUris(Intent intent, String action) {
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_VIEW.equals(action)) {
            Uri data = intent.getData();
            if (data != null) uris.add(data);
            return uris;
        }
        if (Intent.ACTION_SEND.equals(action)) {
            Uri stream = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class)
                : intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if (stream != null) {
                uris.add(stream);
            } else {
                ClipData clipData = intent.getClipData();
                if (clipData != null && clipData.getItemCount() > 0) {
                    Uri clipUri = clipData.getItemAt(0).getUri();
                    if (clipUri != null) uris.add(clipUri);
                }
            }
        }
        return uris;
    }

    private static JSObject copyUriToCache(Context context, Uri uri) throws IOException {
        ContentResolver resolver = context.getContentResolver();
        String rawName = queryDisplayName(resolver, uri);
        String safeName = sanitizeFileName(rawName);

        File incomingRoot = new File(context.getCacheDir(), INCOMING_DIR);
        File entryDir = new File(incomingRoot, UUID.randomUUID().toString());
        if (!entryDir.mkdirs() && !entryDir.isDirectory()) {
            throw new IOException("Could not create incoming cache directory.");
        }

        File dest = new File(entryDir, safeName);
        long totalBytes = 0;
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) {
                deleteRecursively(entryDir);
                return null;
            }
            try (FileOutputStream out = new FileOutputStream(dest)) {
                byte[] buffer = new byte[COPY_BUFFER_BYTES];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    totalBytes += read;
                }
            }
        } catch (IOException | SecurityException error) {
            deleteRecursively(entryDir);
            throw error;
        }

        JSObject payload = new JSObject();
        payload.put("uri", Uri.fromFile(dest).toString());
        payload.put("fileName", safeName);
        payload.put("mimeType", "application/pdf");
        payload.put("sizeBytes", totalBytes);
        return payload;
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri) {
        if ("content".equals(uri.getScheme())) {
            try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (index >= 0) {
                        String name = cursor.getString(index);
                        if (name != null && !name.trim().isEmpty()) return name;
                    }
                }
            } catch (Exception ignored) {
                // Fall back to URI last path segment.
            }
        }
        String last = uri.getLastPathSegment();
        return last != null ? last : "document.pdf";
    }

    static String sanitizeFileName(String rawName) {
        String candidate = rawName == null ? "" : rawName.trim();
        int slash = Math.max(candidate.lastIndexOf('/'), candidate.lastIndexOf('\\'));
        if (slash >= 0) candidate = candidate.substring(slash + 1);
        candidate = candidate.replaceAll("[<>:\"/\\\\|?*\\u0000-\\u001f]", "-");
        candidate = candidate.replaceAll("^\\.+", "").trim();
        if (candidate.isEmpty()) candidate = "document.pdf";
        if (!candidate.toLowerCase(Locale.ROOT).endsWith(".pdf")) {
            candidate = candidate + ".pdf";
        }
        if (candidate.length() > 160) {
            candidate = candidate.substring(0, 156) + ".pdf";
        }
        return candidate;
    }

    private static void pruneIncomingCache(Context context) {
        File incomingRoot = new File(context.getCacheDir(), INCOMING_DIR);
        File[] children = incomingRoot.listFiles();
        if (children == null || children.length == 0) return;
        Arrays.sort(children, Comparator.comparingLong(File::lastModified).reversed());
        long cutoff = System.currentTimeMillis() - MAX_CACHE_AGE_MS;
        for (int i = 0; i < children.length; i++) {
            File child = children[i];
            if (i >= MAX_CACHE_ENTRIES || child.lastModified() < cutoff) {
                deleteRecursively(child);
            }
        }
    }

    private static void deleteRecursively(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] nested = file.listFiles();
            if (nested != null) {
                for (File child : nested) deleteRecursively(child);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
    }
}
