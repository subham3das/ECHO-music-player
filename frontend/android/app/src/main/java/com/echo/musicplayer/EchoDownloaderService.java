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
import android.util.Log;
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
import java.util.ArrayList;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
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
    private static final String TAG = "EchoDownloader";

    public static final String STATE_PROCESSING = "PROCESSING";
    public static final String STATE_FETCHING_METADATA = "FETCHING_METADATA";
    public static final String STATE_DOWNLOADING = "DOWNLOADING";
    public static final String STATE_PAUSED = "PAUSED";
    public static final String STATE_SAVING = "SAVING";
    public static final String STATE_COMPLETED = "COMPLETED";
    public static final String STATE_FAILED = "FAILED";

    public static final String STAGE_METADATA_EXTRACTION = "METADATA_EXTRACTION";
    public static final String STAGE_AUDIO_URL_EXTRACTION = "AUDIO_URL_EXTRACTION";
    public static final String STAGE_ACTUAL_FILE_DOWNLOAD = "ACTUAL_FILE_DOWNLOAD";

    public static final String ACTION_START = "com.echo.musicplayer.ACTION_DOWNLOAD_START";
    public static final String ACTION_PAUSE = "com.echo.musicplayer.ACTION_DOWNLOAD_PAUSE";
    public static final String ACTION_RESUME = "com.echo.musicplayer.ACTION_DOWNLOAD_RESUME";

    private static final String CHANNEL_ID = "echo_downloads_channel";
    private static final int NOTIFICATION_ID = 7002;
    private static final long CHUNK_BYTES = 1024L * 1024L;
    private static final int MAX_REDIRECTS = 5;

    private static final String YT_ORIGIN = "https://www.youtube.com";
    private static final String YT_REFERER = "https://www.youtube.com/";

    private static final ClientProfile ANDROID_CLIENT = new ClientProfile(
        "ANDROID",
        "3",
        "20.10.38",
        "com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip",
        null,
        null,
        "Android",
        "14",
        34
    );

    private static final ClientProfile IOS_CLIENT = new ClientProfile(
        "IOS",
        "5",
        "20.11.6",
        "com.google.ios.youtube/20.11.6 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X)",
        "Apple",
        "iPhone16,2",
        "iPhone",
        "18.3.2.22D82",
        0
    );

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

    private static class ClientProfile {
        final String clientName;
        final String clientNameId;
        final String clientVersion;
        final String userAgent;
        final String deviceMake;
        final String deviceModel;
        final String osName;
        final String osVersion;
        final int androidSdkVersion;

        ClientProfile(
            String clientName,
            String clientNameId,
            String clientVersion,
            String userAgent,
            String deviceMake,
            String deviceModel,
            String osName,
            String osVersion,
            int androidSdkVersion
        ) {
            this.clientName = clientName;
            this.clientNameId = clientNameId;
            this.clientVersion = clientVersion;
            this.userAgent = userAgent;
            this.deviceMake = deviceMake;
            this.deviceModel = deviceModel;
            this.osName = osName;
            this.osVersion = osVersion;
            this.androidSdkVersion = androidSdkVersion;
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
        ClientProfile client;
        String title;
        String artist;
        String thumbnail;
        double durationSec;
        String streamUrl;
        String audioUrlDomain;
        long contentLength;
        String ext;
    }

    private static class StageHttpException extends Exception {
        final String stage;
        final int httpCode;
        final String domain;
        final String responseHeaders;

        StageHttpException(
            String stage,
            int httpCode,
            String domain,
            String responseHeaders,
            String message
        ) {
            super(message);
            this.stage = stage;
            this.httpCode = httpCode;
            this.domain = domain;
            this.responseHeaders = responseHeaders;
        }
    }

    private static class ChunkResponse {
        HttpURLConnection conn;
        int statusCode;
        String finalDomain;
        String headersSummary;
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

            Map<String, String> sessionCookies = new LinkedHashMap<>();
            List<ClientProfile> profiles = new ArrayList<>();
            profiles.add(ANDROID_CLIENT);
            profiles.add(IOS_CLIENT);

            File dir = new File(getFilesDir(), "echo_downloads");
            if (!dir.exists() && !dir.mkdirs()) {
                throw new Exception("Unable to create local audio storage directory.");
            }

            ExtractedMedia media = null;
            Exception lastFailure = null;
            File completedTempFile = null;

            for (int profileIdx = 0; profileIdx < profiles.size(); profileIdx++) {
                ClientProfile profile = profiles.get(profileIdx);
                try {
                    media = extractStreamWithClient(
                        youtubeId,
                        profile,
                        titleOverride,
                        artistOverride,
                        sessionCookies
                    );

                    File partFile = new File(dir, youtubeId + media.ext + ".part");
                    long initialSize = partFile.exists() ? partFile.length() : 0L;
                    if (profileIdx > 0 && initialSize > 0L) {
                        // Different client profile may pick a different itag; restart .part cleanly
                        partFile.delete();
                    }

                    boolean completed = downloadAudioChunks(
                        youtubeId,
                        rawUrl,
                        media,
                        partFile,
                        sessionCookies
                    );
                    if (!completed) {
                        // Paused cleanly
                        return;
                    }
                    completedTempFile = partFile;
                    break;
                } catch (StageHttpException stageErr) {
                    lastFailure = stageErr;
                    Log.e(
                        TAG,
                        "youtubeId=" + youtubeId +
                        " stage=" + stageErr.stage +
                        " client=" + profile.clientName +
                        " domain=" + stageErr.domain +
                        " code=" + stageErr.httpCode +
                        " headers=" + stageErr.responseHeaders +
                        " msg=" + stageErr.getMessage()
                    );
                    if (stageErr.httpCode != 403 && stageErr.httpCode != 410) {
                        throw stageErr;
                    }
                } catch (Exception err) {
                    lastFailure = err;
                    Log.w(
                        TAG,
                        "youtubeId=" + youtubeId +
                        " client=" + profile.clientName +
                        " failed: " + err.getMessage()
                    );
                }
            }

            if (completedTempFile == null || media == null) {
                throw lastFailure != null
                    ? lastFailure
                    : new Exception("YouTube download failed across all clients.");
            }

            if (!completedTempFile.exists() || completedTempFile.length() <= 0L) {
                throw new Exception("Downloaded audio file is empty.");
            }

            emitState(youtubeId, rawUrl, STATE_SAVING, 99, "Saving song", null);

            File targetFile = new File(dir, youtubeId + media.ext);
            if (targetFile.exists()) {
                targetFile.delete();
            }
            if (!completedTempFile.renameTo(targetFile)) {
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
            Log.i(
                TAG,
                "youtubeId=" + youtubeId +
                " stage=COMPLETED domain=" + media.audioUrlDomain +
                " bytes=" + targetFile.length()
            );
            emitState(youtubeId, rawUrl, STATE_COMPLETED, 100, "Added to Library", savedSong);
        } catch (Exception e) {
            Log.e(
                TAG,
                "youtubeId=" + (youtubeId != null ? youtubeId : "") +
                " download failed: " + e.getMessage(),
                e
            );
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

    private boolean downloadAudioChunks(
        String youtubeId,
        String rawUrl,
        ExtractedMedia media,
        File partFile,
        Map<String, String> sessionCookies
    ) throws Exception {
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

        try (FileOutputStream fos = new FileOutputStream(partFile, downloaded > 0L)) {
            while (true) {
                if (Boolean.TRUE.equals(pauseFlags.get(youtubeId))) {
                    int pct = totalBytes > 0L ? (int) ((downloaded * 100L) / totalBytes) : 0;
                    emitState(youtubeId, rawUrl, STATE_PAUSED, pct, "Download paused (" + pct + "%)", null);
                    return false;
                }

                long end = totalBytes > 0L
                    ? Math.min(totalBytes - 1L, downloaded + CHUNK_BYTES - 1L)
                    : downloaded + CHUNK_BYTES - 1L;
                String rangeHeader = "bytes=" + downloaded + "-" + end;

                ChunkResponse chunkRes = null;
                try {
                    chunkRes = openDownloadConnectionWithRedirects(
                        youtubeId,
                        media.streamUrl,
                        media.client.userAgent,
                        rangeHeader,
                        sessionCookies,
                        0
                    );

                    HttpURLConnection conn = chunkRes.conn;
                    int status = chunkRes.statusCode;

                    Log.d(
                        TAG,
                        "youtubeId=" + youtubeId +
                        " stage=" + STAGE_ACTUAL_FILE_DOWNLOAD +
                        " client=" + media.client.clientName +
                        " domain=" + chunkRes.finalDomain +
                        " code=" + status +
                        " range=" + rangeHeader +
                        " headers=" + chunkRes.headersSummary
                    );

                    if (status >= 400) {
                        String errBody = readStream(conn.getErrorStream());
                        throw new StageHttpException(
                            STAGE_ACTUAL_FILE_DOWNLOAD,
                            status,
                            chunkRes.finalDomain,
                            chunkRes.headersSummary,
                            "[" + STAGE_ACTUAL_FILE_DOWNLOAD + "] HTTP " + status +
                            " from " + chunkRes.finalDomain +
                            " (client=" + media.client.clientName + ")" +
                            (errBody.isEmpty() ? "" : ": " + errBody)
                        );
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
                                return false;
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
                    if (chunkRes != null && chunkRes.conn != null) {
                        chunkRes.conn.disconnect();
                    }
                }
            }
            fos.flush();
        }
        return true;
    }

    private ChunkResponse openDownloadConnectionWithRedirects(
        String youtubeId,
        String targetUrl,
        String userAgent,
        String rangeHeader,
        Map<String, String> sessionCookies,
        int redirectCount
    ) throws Exception {
        if (redirectCount > MAX_REDIRECTS) {
            throw new StageHttpException(
                STAGE_ACTUAL_FILE_DOWNLOAD,
                502,
                extractHostSafe(targetUrl),
                "{}",
                "[" + STAGE_ACTUAL_FILE_DOWNLOAD + "] Too many redirects (" + MAX_REDIRECTS + ")"
            );
        }

        URL parsed = new URL(targetUrl);
        String domain = parsed.getHost() != null ? parsed.getHost() : "";
        HttpURLConnection conn = (HttpURLConnection) parsed.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(20000);
        conn.setReadTimeout(30000);
        conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("User-Agent", userAgent);
        conn.setRequestProperty("Accept", "*/*");
        conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
        conn.setRequestProperty("Accept-Encoding", "identity");
        conn.setRequestProperty("Origin", YT_ORIGIN);
        conn.setRequestProperty("Referer", YT_REFERER);
        conn.setRequestProperty("Range", rangeHeader);
        String cookieHeader = buildCookieHeader(sessionCookies);
        if (!cookieHeader.isEmpty()) {
            conn.setRequestProperty("Cookie", cookieHeader);
        }

        int status = conn.getResponseCode();
        captureCookies(conn, sessionCookies);
        String headersSummary = summarizeHeaders(conn);

        if (status >= 300 && status < 400) {
            String location = conn.getHeaderField("Location");
            conn.disconnect();
            if (location == null || location.isEmpty()) {
                throw new StageHttpException(
                    STAGE_ACTUAL_FILE_DOWNLOAD,
                    status,
                    domain,
                    headersSummary,
                    "[" + STAGE_ACTUAL_FILE_DOWNLOAD + "] Redirect HTTP " + status + " missing Location from " + domain
                );
            }
            String nextUrl = new URL(parsed, location).toString();
            Log.d(
                TAG,
                "youtubeId=" + youtubeId +
                " stage=" + STAGE_ACTUAL_FILE_DOWNLOAD +
                " redirectCode=" + status +
                " from=" + domain +
                " to=" + extractHostSafe(nextUrl)
            );
            return openDownloadConnectionWithRedirects(
                youtubeId,
                nextUrl,
                userAgent,
                rangeHeader,
                sessionCookies,
                redirectCount + 1
            );
        }

        ChunkResponse out = new ChunkResponse();
        out.conn = conn;
        out.statusCode = status;
        out.finalDomain = domain;
        out.headersSummary = headersSummary;
        return out;
    }

    private ExtractedMedia extractStreamWithClient(
        String youtubeId,
        ClientProfile profile,
        String titleOverride,
        String artistOverride,
        Map<String, String> sessionCookies
    ) throws Exception {
        String visitorData = fetchVisitorData(youtubeId, profile, sessionCookies);

        JSONObject clientObj = new JSONObject();
        clientObj.put("clientName", profile.clientName);
        clientObj.put("clientVersion", profile.clientVersion);
        if (profile.deviceMake != null) clientObj.put("deviceMake", profile.deviceMake);
        if (profile.deviceModel != null) clientObj.put("deviceModel", profile.deviceModel);
        if (profile.androidSdkVersion > 0) clientObj.put("androidSdkVersion", profile.androidSdkVersion);
        clientObj.put("osName", profile.osName);
        clientObj.put("osVersion", profile.osVersion);
        clientObj.put("platform", "MOBILE");
        clientObj.put("hl", "en");
        clientObj.put("gl", "US");
        if (!visitorData.isEmpty()) {
            clientObj.put("visitorData", visitorData);
        }

        JSONObject contentPlaybackCtx = new JSONObject();
        contentPlaybackCtx.put("vis", 0);
        contentPlaybackCtx.put("splay", false);
        contentPlaybackCtx.put("lactMilliseconds", "-1");

        JSONObject playbackCtx = new JSONObject();
        playbackCtx.put("contentPlaybackContext", contentPlaybackCtx);

        JSONObject contextObj = new JSONObject();
        contextObj.put("client", clientObj);

        JSONObject bodyObj = new JSONObject();
        bodyObj.put("videoId", youtubeId);
        bodyObj.put("contentCheckOk", true);
        bodyObj.put("racyCheckOk", true);
        bodyObj.put("playbackContext", playbackCtx);
        bodyObj.put("context", contextObj);

        String playerUrl = "https://www.youtube.com/youtubei/v1/player?prettyPrint=false&alt=json";
        HttpURLConnection conn = (HttpURLConnection) new URL(playerUrl).openConnection();
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        conn.setRequestProperty("Content-Type", "application/json");
        conn.setRequestProperty("Accept", "*/*");
        conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
        conn.setRequestProperty("Origin", YT_ORIGIN);
        conn.setRequestProperty("Referer", YT_REFERER);
        conn.setRequestProperty("User-Agent", profile.userAgent);
        conn.setRequestProperty("X-YouTube-Client-Name", profile.clientNameId);
        conn.setRequestProperty("X-YouTube-Client-Version", profile.clientVersion);
        if (!visitorData.isEmpty()) {
            conn.setRequestProperty("X-Goog-Visitor-Id", visitorData);
        }
        String cookieHeader = buildCookieHeader(sessionCookies);
        if (!cookieHeader.isEmpty()) {
            conn.setRequestProperty("Cookie", cookieHeader);
        }

        byte[] payloadBytes = bodyObj.toString().getBytes(StandardCharsets.UTF_8);
        try (OutputStream out = conn.getOutputStream()) {
            out.write(payloadBytes);
        }

        int status = conn.getResponseCode();
        captureCookies(conn, sessionCookies);
        String headersSummary = summarizeHeaders(conn);
        String respStr = readStream(status >= 200 && status < 300 ? conn.getInputStream() : conn.getErrorStream());
        conn.disconnect();

        Log.d(
            TAG,
            "youtubeId=" + youtubeId +
            " stage=" + STAGE_AUDIO_URL_EXTRACTION +
            " client=" + profile.clientName +
            " domain=www.youtube.com code=" + status +
            " headers=" + headersSummary
        );

        if (status >= 400) {
            throw new StageHttpException(
                STAGE_AUDIO_URL_EXTRACTION,
                status,
                "www.youtube.com",
                headersSummary,
                "[" + STAGE_AUDIO_URL_EXTRACTION + "] HTTP " + status +
                " from www.youtube.com (client=" + profile.clientName + ")"
            );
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
            String msg = !playReason.isEmpty()
                ? playReason
                : ("LOGIN_REQUIRED".equalsIgnoreCase(playStatus)
                    ? "YouTube requested sign-in verification for this video."
                    : "No downloadable audio stream found (" + playStatus + ").");
            throw new StageHttpException(
                STAGE_AUDIO_URL_EXTRACTION,
                422,
                "www.youtube.com",
                headersSummary,
                "[" + STAGE_AUDIO_URL_EXTRACTION + "] " + msg
            );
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

        String chosenUrl = chosen.optString("url");
        String audioDomain = extractHostSafe(chosenUrl);

        Log.d(
            TAG,
            "youtubeId=" + youtubeId +
            " stage=" + STAGE_AUDIO_URL_EXTRACTION +
            " client=" + profile.clientName +
            " extractedAudioDomain=" + audioDomain +
            " contentLength=" + chosen.optLong("contentLength", 0L)
        );

        ExtractedMedia out = new ExtractedMedia();
        out.client = profile;
        out.title = rawTitle;
        out.artist = rawAuthor;
        out.thumbnail = thumbUrl;
        out.durationSec = Math.max(0.0, lengthSec);
        out.streamUrl = chosenUrl;
        out.audioUrlDomain = audioDomain;
        out.contentLength = chosen.optLong("contentLength", 0L);
        String chosenMime = chosen.optString("mimeType", "audio/mp4");
        out.ext = chosenMime.contains("webm") ? ".webm" : ".m4a";
        return out;
    }

    private String fetchVisitorData(
        String youtubeId,
        ClientProfile profile,
        Map<String, String> sessionCookies
    ) {
        HttpURLConnection conn = null;
        try {
            JSONObject client = new JSONObject();
            client.put("clientName", profile.clientName);
            client.put("clientVersion", profile.clientVersion);
            if (profile.deviceMake != null) client.put("deviceMake", profile.deviceMake);
            if (profile.deviceModel != null) client.put("deviceModel", profile.deviceModel);
            if (profile.androidSdkVersion > 0) client.put("androidSdkVersion", profile.androidSdkVersion);
            client.put("osName", profile.osName);
            client.put("osVersion", profile.osVersion);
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
            conn.setRequestProperty("Accept", "*/*");
            conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
            conn.setRequestProperty("Origin", YT_ORIGIN);
            conn.setRequestProperty("Referer", YT_REFERER);
            conn.setRequestProperty("User-Agent", profile.userAgent);
            conn.setRequestProperty("X-YouTube-Client-Name", profile.clientNameId);
            conn.setRequestProperty("X-YouTube-Client-Version", profile.clientVersion);

            try (OutputStream out = conn.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            captureCookies(conn, sessionCookies);
            Log.d(
                TAG,
                "youtubeId=" + youtubeId +
                " stage=" + STAGE_METADATA_EXTRACTION +
                " client=" + profile.clientName +
                " domain=www.youtube.com code=" + code +
                " headers=" + summarizeHeaders(conn)
            );
            if (code == 200) {
                JSONObject json = new JSONObject(readStream(conn.getInputStream()));
                JSONObject rc = json.optJSONObject("responseContext");
                if (rc != null) {
                    return rc.optString("visitorData", "");
                }
            }
        } catch (Exception e) {
            Log.w(
                TAG,
                "youtubeId=" + youtubeId +
                " stage=" + STAGE_METADATA_EXTRACTION +
                " visitor_id error=" + e.getMessage()
            );
        } finally {
            if (conn != null) conn.disconnect();
        }
        return "";
    }

    private static void captureCookies(HttpURLConnection conn, Map<String, String> cookies) {
        Map<String, List<String>> headers = conn.getHeaderFields();
        if (headers == null) return;
        for (Map.Entry<String, List<String>> entry : headers.entrySet()) {
            if (entry.getKey() == null || !entry.getKey().equalsIgnoreCase("Set-Cookie")) continue;
            List<String> values = entry.getValue();
            if (values == null) continue;
            for (String rawCookie : values) {
                if (rawCookie == null) continue;
                int semi = rawCookie.indexOf(';');
                String pair = semi >= 0 ? rawCookie.substring(0, semi).trim() : rawCookie.trim();
                int eq = pair.indexOf('=');
                if (eq > 0) {
                    cookies.put(pair.substring(0, eq).trim(), pair.substring(eq + 1).trim());
                }
            }
        }
    }

    private static String buildCookieHeader(Map<String, String> cookies) {
        if (cookies == null || cookies.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (Map.Entry<String, String> e : cookies.entrySet()) {
            if (sb.length() > 0) sb.append("; ");
            sb.append(e.getKey()).append('=').append(e.getValue());
        }
        return sb.toString();
    }

    private static String summarizeHeaders(HttpURLConnection conn) {
        Map<String, List<String>> headers = conn.getHeaderFields();
        if (headers == null || headers.isEmpty()) return "{}";
        StringBuilder sb = new StringBuilder("{");
        boolean first = true;
        for (Map.Entry<String, List<String>> e : headers.entrySet()) {
            if (e.getKey() == null) continue;
            if (!first) sb.append(", ");
            first = false;
            sb.append(e.getKey()).append('=').append(e.getValue());
        }
        sb.append('}');
        return sb.toString();
    }

    private static String extractHostSafe(String rawUrl) {
        try {
            String host = new URL(rawUrl).getHost();
            return host != null ? host : "";
        } catch (Exception ignored) {
            return "";
        }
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
