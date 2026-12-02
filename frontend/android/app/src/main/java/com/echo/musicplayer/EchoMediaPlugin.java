package com.echo.musicplayer;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import android.view.View;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "EchoMedia",
    permissions = {
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
    }
)
public class EchoMediaPlugin extends Plugin {
    private static final Pattern URL_PATTERN = Pattern.compile("(https?://[^\\s]+)");

    private static volatile EchoMediaPlugin activePlugin;
    private static volatile JSObject pendingSharePayload;

    private final ExecutorService uploadExecutor = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        activePlugin = this;
        EchoPlaybackService.setEventListener(new EchoPlaybackService.ServiceEventListener() {
            @Override
            public void onAction(String action, long seekMs) {
                JSObject payload = new JSObject();
                payload.put("action", action);
                if (seekMs >= 0L) {
                    payload.put("positionMs", seekMs);
                }
                notifyListeners("mediaAction", payload, true);
            }

            @Override
            public void onPlaybackStatus(JSObject status) {
                notifyListeners("playbackStatus", status, false);
            }

            @Override
            public void onNativeTrackChanged(JSObject track) {
                notifyListeners("nativeTrackChanged", track, true);
            }
        });
        EchoDownloaderService.setEventListener(payload ->
            notifyListeners("youtubeDownloadProgress", payload, true)
        );
    }

    @Override
    protected void handleOnDestroy() {
        if (activePlugin == this) {
            activePlugin = null;
        }
        EchoPlaybackService.setEventListener(null);
        EchoDownloaderService.setEventListener(null);
        uploadExecutor.shutdownNow();
        super.handleOnDestroy();
    }

    @PluginMethod
    public void ensureNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            JSObject out = new JSObject();
            out.put("granted", true);
            call.resolve(out);
            return;
        }
        boolean granted =
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED;
        if (granted) {
            JSObject out = new JSObject();
            out.put("granted", true);
            call.resolve(out);
            return;
        }
        requestPermissionForAlias("notifications", call, "handleNotificationPermResult");
    }

    @PermissionCallback
    private void handleNotificationPermResult(PluginCall call) {
        boolean granted = getPermissionState("notifications") == PermissionState.GRANTED;
        if (granted) {
            EchoPlaybackService.dispatchRefreshNotification();
        }
        JSObject out = new JSObject();
        out.put("granted", granted);
        call.resolve(out);
    }

    @PluginMethod
    public void isBatteryOptimizationIgnored(PluginCall call) {
        JSObject out = new JSObject();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            out.put("supported", false);
            out.put("ignoring", true);
            call.resolve(out);
            return;
        }
        PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        boolean ignoring =
            pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
        Intent settingsIntent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        boolean supported = settingsIntent.resolveActivity(getContext().getPackageManager()) != null;
        out.put("supported", supported);
        out.put("ignoring", ignoring);
        call.resolve(out);
    }

    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            intent = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + getContext().getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        }
        try {
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Unable to open battery optimization settings.");
        }
    }

    @PluginMethod
    public void setSystemBarBackground(PluginCall call) {
        String colorHex = call.getString("color", "#09090B");
        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                View content = activity.findViewById(android.R.id.content);
                if (content != null) {
                    try {
                        content.setBackgroundColor(Color.parseColor(colorHex));
                    } catch (Exception ignored) {
                    }
                }
            });
        }
        call.resolve();
    }

    @PluginMethod
    public void playAudioTrack(PluginCall call) {
        String trackId = call.getString("trackId", "");
        String streamUrl = call.getString("streamUrl", "");
        String authToken = call.getString("authToken", "");
        String title = call.getString("title", "Echo");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        String artworkUrl = call.getString("artworkUrl", "");
        long durationMs = optLong(call, "durationMs", 0L);
        long positionMs = optLong(call, "positionMs", 0L);
        float volume = optFloat(call, "volume", 0.85f);
        String repeatMode = call.getString("repeatMode", "off");
        boolean autoplay = Boolean.TRUE.equals(call.getBoolean("autoplay", true));
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", true));

        EchoPlaybackService.dispatchPlayAudio(
            getContext(),
            trackId,
            streamUrl,
            authToken,
            title,
            artist,
            album,
            artworkUrl,
            durationMs,
            positionMs,
            volume,
            repeatMode,
            autoplay,
            isPlaying
        );
        call.resolve();
    }

    @PluginMethod
    public void setNativePlaybackState(PluginCall call) {
        Boolean isPlaying = call.hasOption("isPlaying") ? call.getBoolean("isPlaying") : null;
        Long seekMs = call.hasOption("seekMs") ? optLong(call, "seekMs", -1L) : null;
        Float volume = call.hasOption("volume") ? optFloat(call, "volume", 0.85f) : null;
        String repeatMode = call.hasOption("repeatMode") ? call.getString("repeatMode") : null;
        Boolean autoplay = call.hasOption("autoplay") ? call.getBoolean("autoplay") : null;

        EchoPlaybackService.dispatchSetPlayback(
            getContext(),
            isPlaying,
            seekMs,
            volume,
            repeatMode,
            autoplay
        );
        call.resolve();
    }

    @PluginMethod
    public void syncQueue(PluginCall call) {
        String queueJson = call.getString("queueJson", "[]");
        String authToken = call.getString("authToken", "");
        String repeatMode = call.getString("repeatMode", "off");
        boolean autoplay = Boolean.TRUE.equals(call.getBoolean("autoplay", true));

        EchoPlaybackService.dispatchSyncQueue(
            getContext(),
            queueJson,
            authToken,
            repeatMode,
            autoplay
        );
        call.resolve();
    }

    @PluginMethod
    public void getPlaybackSnapshot(PluginCall call) {
        call.resolve(EchoPlaybackService.getSnapshot(getContext()));
    }

    @PluginMethod
    public void updateState(PluginCall call) {
        boolean hasTrack = Boolean.TRUE.equals(call.getBoolean("hasTrack", false));
        String trackId = call.getString("trackId", "");
        String trackType = call.getString("trackType", "youtube");
        String title = call.getString("title", "Echo");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        String artworkUrl = call.getString("artworkUrl", "");
        long durationMs = optLong(call, "durationMs", 0L);
        long positionMs = optLong(call, "positionMs", 0L);
        boolean isPlaying = Boolean.TRUE.equals(call.getBoolean("isPlaying", false));

        EchoPlaybackService.dispatchUpdate(
            getContext(),
            trackId,
            trackType,
            title,
            artist,
            album,
            artworkUrl,
            durationMs,
            positionMs,
            isPlaying,
            hasTrack
        );
        call.resolve();
    }

    @PluginMethod
    public void stopService(PluginCall call) {
        EchoPlaybackService.dispatchStop(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getPendingShareIntent(PluginCall call) {
        JSObject payload = pendingSharePayload;
        pendingSharePayload = null;
        JSObject result = new JSObject();
        if (payload != null) {
            result.put("share", payload);
        }
        call.resolve(result);
    }

    @PluginMethod
    public void startYoutubeDownload(PluginCall call) {
        String url = call.getString("url", "");
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String youtubeId = EchoDownloaderService.extractYoutubeId(url);
        if (youtubeId == null) {
            call.reject("Invalid YouTube URL.");
            return;
        }
        EchoDownloaderService.dispatchStartDownload(getContext(), url, title, artist);
        JSObject out = new JSObject();
        out.put("youtubeId", youtubeId);
        out.put("state", EchoDownloaderService.STATE_PROCESSING);
        call.resolve(out);
    }

    @PluginMethod
    public void pauseYoutubeDownload(PluginCall call) {
        EchoDownloaderService.dispatchPauseDownload(getContext(), call.getString("youtubeId", ""));
        call.resolve();
    }

    @PluginMethod
    public void resumeYoutubeDownload(PluginCall call) {
        EchoDownloaderService.dispatchResumeDownload(getContext(), call.getString("youtubeId", ""));
        call.resolve();
    }

    @PluginMethod
    public void getLocalSongs(PluginCall call) {
        JSObject out = new JSObject();
        out.put("songs", LocalSongStore.getInstance(getContext()).listSongs());
        call.resolve(out);
    }

    @PluginMethod
    public void linkLocalSongRemoteId(PluginCall call) {
        String youtubeId = call.getString("youtubeId", "");
        String remoteSongId = call.getString("remoteSongId", "");
        LocalSongStore.getInstance(getContext()).linkRemoteSongId(youtubeId, remoteSongId);
        call.resolve();
    }

    @PluginMethod
    public void deleteLocalSong(PluginCall call) {
        String id = call.getString("id", "");
        String youtubeId = call.getString("youtubeId", "");
        LocalSongStore.getInstance(getContext()).deleteSongByAnyId(id, youtubeId);
        call.resolve();
    }

    @PluginMethod
    public void pickAudioFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        intent.putExtra(
            Intent.EXTRA_MIME_TYPES,
            new String[] {
                "audio/mpeg",
                "audio/mp3",
                "audio/wav",
                "audio/x-wav",
                "audio/flac",
                "audio/x-flac",
                "audio/mp4",
                "audio/m4a",
                "audio/aac",
                "audio/*",
            }
        );
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        startActivityForResult(call, intent, "handlePickAudioResult");
    }

    @ActivityCallback
    private void handlePickAudioResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        Uri uri = result.getData().getData();
        if (uri == null) {
            call.reject("No audio file selected.");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        try {
            resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {
        }

        FileMeta meta = queryFileMeta(resolver, uri);
        JSObject out = new JSObject();
        out.put("cancelled", false);
        out.put("fileUri", uri.toString());
        out.put("fileName", meta.name);
        out.put("size", meta.size);
        out.put("mimeType", meta.mimeType);
        call.resolve(out);
    }

    @PluginMethod
    public void uploadAudioNative(PluginCall call) {
        final String fileUriStr = call.getString("fileUri");
        final String uploadUrl = call.getString("uploadUrl");
        final String authToken = call.getString("authToken", "");
        final String fileName = call.getString("fileName", "track.mp3");
        final String mimeType = call.getString("mimeType", "audio/mpeg");
        final long totalFileSize = optLong(call, "fileSize", 0L);
        final String title = call.getString("title", "");
        final String artist = call.getString("artist", "");
        final String album = call.getString("album", "");
        final String coverBase64 = call.getString("coverBase64", "");
        final String coverFileName = call.getString("coverFileName", "cover.jpg");
        final String coverMimeType = call.getString("coverMimeType", "image/jpeg");

        if (fileUriStr == null || uploadUrl == null) {
            call.reject("Missing upload URL or file URI.");
            return;
        }

        uploadExecutor.execute(() -> {
            HttpURLConnection conn = null;
            String boundary = "----EchoBoundary" + System.currentTimeMillis();
            String lineEnd = "\r\n";
            try {
                Uri fileUri = Uri.parse(fileUriStr);
                ContentResolver resolver = getContext().getContentResolver();

                conn = (HttpURLConnection) new URL(uploadUrl).openConnection();
                conn.setDoInput(true);
                conn.setDoOutput(true);
                conn.setUseCaches(false);
                conn.setConnectTimeout(45000);
                conn.setReadTimeout(180000);
                conn.setChunkedStreamingMode(65536);
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
                if (!authToken.isEmpty()) {
                    conn.setRequestProperty("Authorization", "Bearer " + authToken);
                }

                try (
                    DataOutputStream out = new DataOutputStream(conn.getOutputStream());
                    InputStream fileIn = resolver.openInputStream(fileUri)
                ) {
                    if (fileIn == null) {
                        call.reject("Unable to read selected audio file.");
                        return;
                    }

                    writeFormField(out, boundary, "title", title);
                    writeFormField(out, boundary, "artist", artist);
                    writeFormField(out, boundary, "album", album);

                    if (coverBase64 != null && !coverBase64.isEmpty()) {
                        byte[] coverBytes = Base64.decode(coverBase64, Base64.DEFAULT);
                        writeFileHeader(out, boundary, "coverImage", coverFileName, coverMimeType);
                        out.write(coverBytes);
                        out.writeBytes(lineEnd);
                    }

                    writeFileHeader(out, boundary, "audio", fileName, mimeType);
                    byte[] buffer = new byte[65536];
                    long uploaded = 0L;
                    int lastPercent = -1;
                    int read;
                    while ((read = fileIn.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        uploaded += read;
                        if (totalFileSize > 0L) {
                            int pct = (int) Math.min(99L, (uploaded * 100L) / totalFileSize);
                            if (pct != lastPercent) {
                                lastPercent = pct;
                                JSObject prog = new JSObject();
                                prog.put("percent", pct);
                                notifyListeners("nativeUploadProgress", prog, false);
                            }
                        }
                    }
                    out.writeBytes(lineEnd);
                    out.writeBytes("--" + boundary + "--" + lineEnd);
                    out.flush();
                }

                int status = conn.getResponseCode();
                InputStream respStream =
                    status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream();
                String body = readStream(respStream);

                if (status >= 200 && status < 300) {
                    JSObject doneProg = new JSObject();
                    doneProg.put("percent", 100);
                    notifyListeners("nativeUploadProgress", doneProg, false);
                    JSObject parsed = new JSObject(body);
                    call.resolve(parsed);
                } else {
                    String errMsg = "Upload failed (" + status + ")";
                    try {
                        JSONObject errJson = new JSONObject(body);
                        if (errJson.has("message")) {
                            errMsg = errJson.getString("message");
                        }
                    } catch (Exception ignored) {
                    }
                    call.reject(errMsg);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Upload failed.");
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    public static void handleExternalIntent(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        JSObject payload = null;

        if (Intent.ACTION_SEND.equals(action)) {
            String type = intent.getType();
            if ("text/plain".equals(type)) {
                String sharedText = intent.getStringExtra(Intent.EXTRA_TEXT);
                String extracted = extractYoutubeUrl(sharedText);
                if (extracted != null) {
                    payload = new JSObject();
                    payload.put("type", "youtube");
                    payload.put("url", extracted);
                }
            } else if (type != null && type.startsWith("audio/")) {
                Uri uri = getStreamUri(intent);
                if (uri != null) {
                    payload = stageSharedAudioFile(context, uri, type);
                }
            }
        } else if (Intent.ACTION_VIEW.equals(action)) {
            Uri data = intent.getData();
            if (data != null) {
                String dataStr = data.toString();
                String mimeType = intent.getType();
                if (mimeType == null) {
                    mimeType = context.getContentResolver().getType(data);
                }
                if (
                    (mimeType != null && mimeType.startsWith("audio/")) ||
                    "content".equals(data.getScheme()) ||
                    "file".equals(data.getScheme())
                ) {
                    payload = stageSharedAudioFile(context, data, mimeType);
                } else {
                    String ytUrl = extractYoutubeUrl(dataStr);
                    if (ytUrl != null || "echo".equals(data.getScheme())) {
                        payload = new JSObject();
                        payload.put("type", "youtube");
                        payload.put("url", ytUrl != null ? ytUrl : dataStr);
                    }
                }
            }
        }

        if (payload == null) return;
        EchoMediaPlugin instance = activePlugin;
        if (instance != null && instance.hasListeners("shareIntentReceived")) {
            pendingSharePayload = null;
            instance.notifyListeners("shareIntentReceived", payload, true);
        } else {
            pendingSharePayload = payload;
        }
    }

    private static void writeFormField(
        DataOutputStream out,
        String boundary,
        String name,
        String value
    ) throws Exception {
        if (value == null || value.isEmpty()) return;
        out.writeBytes("--" + boundary + "\r\n");
        out.writeBytes("Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n");
        out.write(value.getBytes(StandardCharsets.UTF_8));
        out.writeBytes("\r\n");
    }

    private static void writeFileHeader(
        DataOutputStream out,
        String boundary,
        String fieldName,
        String fileName,
        String mimeType
    ) throws Exception {
        String safeName = fileName != null ? fileName.replace("\"", "_") : "upload.bin";
        String safeMime = mimeType != null && !mimeType.isEmpty() ? mimeType : "application/octet-stream";
        out.writeBytes("--" + boundary + "\r\n");
        out.writeBytes(
            "Content-Disposition: form-data; name=\"" + fieldName + "\"; filename=\"" + safeName + "\"\r\n"
        );
        out.writeBytes("Content-Type: " + safeMime + "\r\n\r\n");
    }

    private static String readStream(InputStream is) {
        if (is == null) return "";
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8))) {
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    @SuppressWarnings("deprecation")
    private static Uri getStreamUri(Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri.class);
        }
        return intent.getParcelableExtra(Intent.EXTRA_STREAM);
    }

    private static String extractYoutubeUrl(String raw) {
        if (raw == null || raw.isEmpty()) return null;
        Matcher matcher = URL_PATTERN.matcher(raw);
        while (matcher.find()) {
            String candidate = matcher.group(1);
            if (
                candidate != null &&
                (candidate.contains("youtube.com") || candidate.contains("youtu.be"))
            ) {
                return candidate;
            }
        }
        return (raw.contains("youtube.com") || raw.contains("youtu.be")) ? raw.trim() : null;
    }

    private static JSObject stageSharedAudioFile(Context context, Uri uri, String mimeType) {
        ContentResolver resolver = context.getContentResolver();
        FileMeta meta = queryFileMeta(resolver, uri);
        String fileName = meta.name != null && !meta.name.isEmpty()
            ? meta.name
            : "shared-audio-" + System.currentTimeMillis() + ".mp3";
        String sanitized = fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
        File sharedDir = new File(context.getCacheDir(), "shared_audio");
        if (!sharedDir.exists()) {
            sharedDir.mkdirs();
        }
        File target = new File(sharedDir, System.currentTimeMillis() + "-" + sanitized);
        try (
            InputStream in = resolver.openInputStream(uri);
            FileOutputStream out = new FileOutputStream(target)
        ) {
            if (in == null) return null;
            byte[] buffer = new byte[16384];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            out.flush();
            JSObject payload = new JSObject();
            payload.put("type", "audio");
            payload.put("fileUri", Uri.fromFile(target).toString());
            payload.put("fileName", fileName);
            payload.put("size", target.length());
            payload.put("mimeType", meta.mimeType != null ? meta.mimeType : "audio/mpeg");
            return payload;
        } catch (Exception ignored) {
            return null;
        }
    }

    private static class FileMeta {
        String name;
        long size;
        String mimeType;
    }

    private static FileMeta queryFileMeta(ContentResolver resolver, Uri uri) {
        FileMeta meta = new FileMeta();
        meta.mimeType = resolver.getType(uri);
        try (Cursor cursor = resolver.query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (nameIdx >= 0) meta.name = cursor.getString(nameIdx);
                int sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE);
                if (sizeIdx >= 0) meta.size = cursor.getLong(sizeIdx);
            }
        } catch (Exception ignored) {
        }
        if (meta.name == null || meta.name.isEmpty()) {
            meta.name = uri.getLastPathSegment();
        }
        return meta;
    }

    private static long optLong(PluginCall call, String key, long fallback) {
        Double val = call.getDouble(key, (double) fallback);
        return val != null ? val.longValue() : fallback;
    }

    private static float optFloat(PluginCall call, String key, float fallback) {
        Double val = call.getDouble(key, (double) fallback);
        return val != null ? val.floatValue() : fallback;
    }
}
