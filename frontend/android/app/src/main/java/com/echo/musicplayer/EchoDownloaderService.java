package com.echo.musicplayer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import androidx.core.app.NotificationCompat;
import com.getcapacitor.JSObject;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

public class EchoDownloaderService extends Service {
    public static final String STATE_PROCESSING = "PROCESSING";
    public static final String STATE_FETCHING_METADATA = "FETCHING_METADATA";
    public static final String STATE_DOWNLOADING = "DOWNLOADING";
    public static final String STATE_PAUSED = "PAUSED";
    public static final String STATE_SAVING = "SAVING";
    public static final String STATE_COMPLETED = "COMPLETED";
    public static final String STATE_FAILED = "FAILED";

    public static final String ACTION_START = "com.echo.musicplayer.ACTION_DOWNLOAD_START";
    public static final String ACTION_PAUSE = "com.echo.musicplayer.ACTION_DOWNLOAD_PAUSE";
    public static final String ACTION_RESUME = "com.echo.musicplayer.ACTION_DOWNLOAD_RESUME";

    private static final String CHANNEL_ID = "echo_downloads_channel";
    private static final int NOTIFICATION_ID = 7002;
    private static final long CHUNK_BYTES = 1024L * 1024L;
    private static final String IOS_USER_AGENT =
        "com.google.ios.youtube/20.11.6 (iPhone10,4; U; CPU iOS 16_7_7 like Mac OS X)";

    private static final Pattern YT_ID_PATTERN = Pattern.compile(
        "(?:v=|youtu\\.be/|/shorts/|/embed/|/live/)([A-Za-z0-9_-]{11})"
    );

    public interface DownloadEventListener {
        void onDownloadEvent(JSObject payload);
    }

    private static volatile DownloadEventListener eventListener;
    private static final ConcurrentHashMap<String, Boolean> pauseFlags = new ConcurrentHashMap<>();
    private static final ConcurrentHashMap<String, DownloadParams> activeParams = new ConcurrentHashMap<>();

    public static void setEventListener(DownloadEventListener listener) {
        eventListener = listener;
    }

    public static String extractYoutubeId(String rawUrl) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return null;
        Matcher m = YT_ID_PATTERN.matcher(rawUrl.trim());
        if (m.find()) {
            return m.group(1);
        }
        return null;
    }

    public static void dispatchStartDownload(
        Context context,
        String url,
        String titleOverride,
        String artistOverride
    ) {
        Intent intent = new Intent(context, EchoDownloaderService.class);
        intent.setAction(ACTION_START);
        intent.putExtra("url", url != null ? url : "");
        intent.putExtra("titleOverride", titleOverride != null ? titleOverride : "");
        intent.putExtra("artistOverride", artistOverride != null ? artistOverride : "");
        startServiceCompat(context, intent);
    }

    public static void dispatchPauseDownload(Context context, String youtubeId) {
        if (youtubeId != null && !youtubeId.isEmpty()) {
            pauseFlags.put(youtubeId, Boolean.TRUE);
        }
    }

    public static void dispatchResumeDownload(Context context, String youtubeId) {
        if (youtubeId == null || youtubeId.isEmpty()) return;
        pauseFlags.put(youtubeId, Boolean.FALSE);
        DownloadParams params = activeParams.get(youtubeId);
        if (params != null) {
            Intent intent = new Intent(context, EchoDownloaderService.class);
            intent.setAction(ACTION_RESUME);
            intent.putExtra("url", params.url);
            intent.putExtra("titleOverride", params.titleOverride);
            intent.putExtra("artistOverride", params.artistOverride);
            startServiceCompat(context, intent);
        }
    }

    private static void startServiceCompat(Context context, Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
    }

    private static class DownloadParams {
        final String url;
        final String titleOverride;
        final String artistOverride;

        DownloadParams(String url, String titleOverride, String artistOverride) {
            this.url = url;
            this.titleOverride = titleOverride;
            this.artistOverride = artistOverride;
        }
    }

    private static class ExtractedMedia {
        String title;
        String artist;
        String thumbnail;
        double durationSec;
        String streamUrl;
        String userAgent;
        long contentLength;
        String ext;
    }

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private int runningCount = 0;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null) {
            String action = intent.getAction();
            if (ACTION_START.equals(action) || ACTION_RESUME.equals(action)) {
                final String url = intent.getStringExtra("url");
                final String titleOverride = intent.getStringExtra("titleOverride");
                final String artistOverride = intent.getStringExtra("artistOverride");
                startForegroundWithText("Preparing YouTube download...", 0, true);
                executor.execute(() -> processDownload(url, titleOverride, artistOverride));
            }
        }
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        executor.shutdownNow();
        super.onDestroy();
    }

    private void processDownload(String rawUrl, String titleOverride, String artistOverride) {
        synchronized (this) {
            runningCount++;
        }
        String youtubeId = extractYoutubeId(rawUrl);
        try {
            if (youtubeId == null) {
                emitState("", "", STATE_FAILED, 0, "Invalid YouTube URL.", null);
                return;
            }

            pauseFlags.put(youtubeId, Boolean.FALSE);
            activeParams.put(youtubeId, new DownloadParams(rawUrl, titleOverride, artistOverride));

            emitState(youtubeId, rawUrl, STATE_PROCESSING, 5, "Preparing download", null);

            LocalSongStore store = LocalSongStore.getInstance(this);
            JSObject existing = store.findSongByYoutubeId(youtubeId);
            if (existing != null) {
                emitState(youtubeId, rawUrl, STATE_COMPLETED, 100, "Added to Library", existing);
                return;
            }

            emitState(youtubeId, rawUrl, STATE_FETCHING_METADATA, 10, "Preparing download", null);
            ExtractedMedia media = extractIosStream(youtubeId, titleOverride, artistOverride);

            File dir = new File(getFilesDir(), "echo_downloads");
            if (!dir.exists() && !dir.mkdirs()) {
                throw new Exception("Unable to create local audio storage directory.");
            }

            File targetFile = new File(dir, youtubeId + media.ext);
            File partFile = new File(dir, youtubeId + media.ext + ".part");

            long downloaded = partFile.exists() ? partFile.length() : 0L;
            long totalBytes = media.contentLength;

            emitState(
                youtubeId,
                rawUrl,
                STATE_DOWNLOADING,
                totalBytes > 0L ? (int) Math.min(99L, (downloaded * 100L) / totalBytes) : 0,
                "Downloading " + (totalBytes > 0L ? (int) ((downloaded * 100L) / totalBytes) : 0) + "%",
                null
            );

            String currentUrl = media.streamUrl;
            boolean refreshedOn403 = false;

            try (FileOutputStream fos = new FileOutputStream(partFile, downloaded > 0L)) {
                while (true) {
                    if (Boolean.TRUE.equals(pauseFlags.get(youtubeId))) {
                        int pct = totalBytes > 0L ? (int) ((downloaded * 100L) / totalBytes) : 0;
                        emitState(youtubeId, rawUrl, STATE_PAUSED, pct, "Download paused (" + pct + "%)", null);
                        return;
                    }

                    long end = totalBytes > 0L
                        ? Math.min(totalBytes - 1L, downloaded + CHUNK_BYTES - 1L)
                        : downloaded + CHUNK_BYTES - 1L;
                    String rangeHeader = "bytes=" + downloaded + "-" + end;

                    HttpURLConnection conn = null;
                    int status;
                    try {
                        conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                        conn.setRequestMethod("GET");
                        conn.setConnectTimeout(20000);
                        conn.setReadTimeout(30000);
                        conn.setInstanceFollowRedirects(true);
                        conn.setRequestProperty("User-Agent", media.userAgent);
                        conn.setRequestProperty("Accept", "*/*");
                        conn.setRequestProperty("Range", rangeHeader);

                        status = conn.getResponseCode();
                        if ((status == 403 || status == 410) && !refreshedOn403) {
                            refreshedOn403 = true;
                            conn.disconnect();
                            ExtractedMedia fresh = extractIosStream(youtubeId, titleOverride, artistOverride);
                            currentUrl = fresh.streamUrl;
                            if (fresh.contentLength > totalBytes) {
                                totalBytes = fresh.contentLength;
                            }
                            continue;
                        }

                        if (status >= 400) {
                            throw new Exception("YouTube audio download failed (HTTP " + status + ").");
                        }

                        long discoveredTotal = parseContentRangeTotal(conn.getHeaderField("Content-Range"));
                        if (discoveredTotal > totalBytes) {
                            totalBytes = discoveredTotal;
                        } else if (totalBytes <= 0L && conn.getContentLengthLong() > 0L && status == 200) {
                            totalBytes = conn.getContentLengthLong();
                        }

                        long chunkRead = 0L;
                        byte[] buf = new byte[16384];
                        int lastPct = -1;
                        try (InputStream in = conn.getInputStream()) {
                            int n;
                            while ((n = in.read(buf)) != -1) {
                                if (Boolean.TRUE.equals(pauseFlags.get(youtubeId))) {
                                    fos.flush();
                                    int pct = totalBytes > 0L ? (int) ((downloaded * 100L) / totalBytes) : 0;
                                    emitState(youtubeId, rawUrl, STATE_PAUSED, pct, "Download paused (" + pct + "%)", null);
                                    return;
                                }
                                fos.write(buf, 0, n);
                                downloaded += n;
                                chunkRead += n;
                                if (totalBytes > 0L) {
                                    int pct = (int) Math.min(99L, (downloaded * 100L) / totalBytes);
                                    if (pct != lastPct) {
                                        lastPct = pct;
                                        startForegroundWithText("Downloading " + pct + "%", pct, false);
                                        emitState(
                                            youtubeId,
                                            rawUrl,
                                            STATE_DOWNLOADING,
                                            pct,
                                            "Downloading " + pct + "%",
                                            null
                                        );
                                    }
                                }
                            }
                        }

                        if (status == 200 || chunkRead == 0L || (totalBytes > 0L && downloaded >= totalBytes)) {
                            break;
                        }
                    } finally {
                        if (conn != null) conn.disconnect();
                    }
                }
                fos.flush();
            }

            if (!partFile.exists() || partFile.length() <= 0L) {
                throw new Exception("Downloaded audio file is empty.");
            }

            emitState(youtubeId, rawUrl, STATE_SAVING, 99, "Saving song", null);

            if (targetFile.exists()) {
                targetFile.delete();
            }
            if (!partFile.renameTo(targetFile)) {
                throw new Exception("Failed to save audio file to device storage.");
            }

            String id = UUID.randomUUID().toString();
            String nowIso = isoUtcNow();
            store.upsertSong(
                id,
                youtubeId,
                rawUrl,
                media.title,
                media.artist,
                media.thumbnail,
                media.durationSec,
                targetFile.getAbsolutePath(),
                nowIso
            );

            JSObject savedSong = store.findSongByYoutubeId(youtubeId);
            emitState(youtubeId, rawUrl, STATE_COMPLETED, 100, "Added to Library", savedSong);
        } catch (Exception e) {
            emitState(
                youtubeId != null ? youtubeId : "",
                rawUrl != null ? rawUrl : "",
                STATE_FAILED,
                0,
                e.getMessage() != null ? e.getMessage() : "YouTube download failed.",
                null
            );
        } finally {
            synchronized (this) {
                runningCount = Math.max(0, runningCount - 1);
                if (runningCount == 0) {
                    stopForeground(STOP_FOREGROUND_REMOVE);
                    stopSelf();
                }
            }
        }
    }

    private ExtractedMedia extractIosStream(String youtubeId, String titleOverride, String artistOverride) throws Exception {
        String visitorData = fetchVisitorData();

        JSONObject clientObj = new JSONObject();
        clientObj.put("clientName", "IOS");
        clientObj.put("clientVersion", "20.11.6");
        clientObj.put("deviceMake", "Apple");
        clientObj.put("deviceModel", "iPhone10,4");
        clientObj.put("osName", "iOS");
        clientObj.put("osVersion", "16.7.7.20H330");
        clientObj.put("platform", "MOBILE");
        clientObj.put("hl", "en");
        clientObj.put("gl", "US");
        if (!visitorData.isEmpty()) {
            clientObj.put("visitorData", visitorData);
        }

        JSONObject contextObj = new JSONObject();
        contextObj.put("client", clientObj);

        JSONObject bodyObj = new JSONObject();
        bodyObj.put("videoId", youtubeId);
        bodyObj.put("contentCheckOk", true);
        bodyObj.put("racyCheckOk", true);
        bodyObj.put("context", contextObj);

        HttpURLConnection conn = (HttpURLConnection) new URL(
            "https://www.youtube.com/youtubei/v1/player?prettyPrint=false&alt=json"
        ).openConnection();
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        conn.setRequestProperty("Content-Type", "application/json");
        conn.setRequestProperty("User-Agent", IOS_USER_AGENT);
        conn.setRequestProperty("x-youtube-client-name", "5");
        conn.setRequestProperty("x-youtube-client-version", "20.11.6");
        if (!visitorData.isEmpty()) {
            conn.setRequestProperty("x-goog-visitor-id", visitorData);
        }

        byte[] payloadBytes = bodyObj.toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream out = conn.getOutputStream()) {
            out.write(payloadBytes);
        }

        int status = conn.getResponseCode();
        String respStr = readStream(status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream());
        conn.disconnect();

        if (status >= 400) {
            throw new Exception("YouTube metadata request failed (HTTP " + status + ").");
        }

        JSONObject data = new JSONObject(respStr);
        JSONObject playability = data.optJSONObject("playabilityStatus");
        String playStatus = playability != null ? playability.optString("status", "") : "";
        String playReason = playability != null ? playability.optString("reason", "") : "";

        JSONObject streamingData = data.optJSONObject("streamingData");
        JSONArray adaptive = streamingData != null ? streamingData.optJSONArray("adaptiveFormats") : null;

        JSONObject bestMp4 = null;
        JSONObject bestAnyAudio = null;
        long bestMp4Bitrate = -1L;
        long bestAnyBitrate = -1L;

        if (adaptive != null) {
            for (int i = 0; i < adaptive.length(); i++) {
                JSONObject fmt = adaptive.optJSONObject(i);
                if (fmt == null) continue;
                String mime = fmt.optString("mimeType", "");
                String url = fmt.optString("url", "");
                if (!mime.startsWith("audio/") || url.isEmpty()) continue;

                long bitrate = fmt.optLong("bitrate", 0L);
                if (bitrate > bestAnyBitrate) {
                    bestAnyBitrate = bitrate;
                    bestAnyAudio = fmt;
                }
                if (mime.contains("audio/mp4") && bitrate > bestMp4Bitrate) {
                    bestMp4Bitrate = bitrate;
                    bestMp4 = fmt;
                }
            }
        }

        JSONObject chosen = bestMp4 != null ? bestMp4 : bestAnyAudio;
        if (chosen == null || chosen.optString("url", "").isEmpty()) {
            if (!playReason.isEmpty()) {
                throw new Exception(playReason);
            }
            if ("LOGIN_REQUIRED".equalsIgnoreCase(playStatus)) {
                throw new Exception("YouTube requested sign-in verification for this video.");
            }
            throw new Exception("No downloadable audio stream found for this video.");
        }

        JSONObject details = data.optJSONObject("videoDetails");
        String rawTitle = titleOverride != null && !titleOverride.trim().isEmpty()
            ? titleOverride.trim()
            : details != null ? details.optString("title", "YouTube Track") : "YouTube Track";
        String rawAuthor = artistOverride != null && !artistOverride.trim().isEmpty()
            ? artistOverride.trim()
            : details != null ? details.optString("author", "YouTube") : "YouTube";
        double lengthSec = details != null ? details.optDouble("lengthSeconds", 0.0) : 0.0;

        String thumbUrl = "https://i.ytimg.com/vi/" + youtubeId + "/hqdefault.jpg";
        JSONObject thumbContainer = details != null ? details.optJSONObject("thumbnail") : null;
        JSONArray thumbs = thumbContainer != null ? thumbContainer.optJSONArray("thumbnails") : null;
        if (thumbs != null && thumbs.length() > 0) {
            JSONObject lastThumb = thumbs.optJSONObject(thumbs.length() - 1);
            if (lastThumb != null && !lastThumb.optString("url", "").isEmpty()) {
                thumbUrl = lastThumb.optString("url");
            }
        }

        ExtractedMedia out = new ExtractedMedia();
        out.title = rawTitle;
        out.artist = rawAuthor;
        out.thumbnail = thumbUrl;
        out.durationSec = Math.max(0.0, lengthSec);
        out.streamUrl = chosen.optString("url");
        out.userAgent = IOS_USER_AGENT;
        out.contentLength = chosen.optLong("contentLength", 0L);
        String chosenMime = chosen.optString("mimeType", "audio/mp4");
        out.ext = chosenMime.contains("webm") ? ".webm" : ".m4a";
        return out;
    }

    private String fetchVisitorData() {
        HttpURLConnection conn = null;
        try {
            JSONObject client = new JSONObject();
            client.put("clientName", "IOS");
            client.put("clientVersion", "20.11.6");
            client.put("deviceMake", "Apple");
            client.put("deviceModel", "iPhone10,4");
            client.put("osName", "iOS");
            client.put("osVersion", "16.7.7.20H330");
            client.put("hl", "en");
            client.put("gl", "US");

            JSONObject ctx = new JSONObject();
            ctx.put("client", client);
            JSONObject body = new JSONObject();
            body.put("context", ctx);

            conn = (HttpURLConnection) new URL(
                "https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false&alt=json"
            ).openConnection();
            conn.setRequestMethod("POST");
            conn.setDoOutput(true);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("User-Agent", IOS_USER_AGENT);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (conn.getResponseCode() == 200) {
                JSONObject json = new JSONObject(readStream(conn.getInputStream()));
                JSONObject rc = json.optJSONObject("responseContext");
                if (rc != null) {
                    return rc.optString("visitorData", "");
                }
            }
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
        return "";
    }

    private void emitState(
        String youtubeId,
        String youtubeUrl,
        String state,
        int progress,
        String message,
        JSObject song
    ) {
        DownloadEventListener listener = eventListener;
        if (listener == null) return;

        JSObject payload = new JSObject();
        payload.put("youtubeId", youtubeId);
        payload.put("youtubeUrl", youtubeUrl);
        payload.put("state", state);
        payload.put("progress", progress);
        payload.put("message", message);
        if (song != null) {
            payload.put("song", song);
        }
        mainHandler.post(() -> listener.onDownloadEvent(payload));
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Echo Downloads",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("YouTube audio download progress");
            channel.setShowBadge(false);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void startForegroundWithText(String text, int progress, boolean indeterminate) {
        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle("Echo Download")
            .setContentText(text)
            .setOnlyAlertOnce(true)
            .setProgress(100, Math.max(0, Math.min(100, progress)), indeterminate)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private static long parseContentRangeTotal(String header) {
        if (header == null || header.isEmpty()) return 0L;
        int slash = header.lastIndexOf('/');
        if (slash < 0 || slash == header.length() - 1) return 0L;
        try {
            return Long.parseLong(header.substring(slash + 1).trim());
        } catch (Exception ignored) {
            return 0L;
        }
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

    private static String isoUtcNow() {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
        return sdf.format(new Date());
    }
}
