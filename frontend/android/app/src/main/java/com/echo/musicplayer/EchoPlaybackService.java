package com.echo.musicplayer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Binder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.view.KeyEvent;
import androidx.core.app.NotificationCompat;
import androidx.media.app.NotificationCompat.MediaStyle;
import androidx.media.session.MediaButtonReceiver;
import com.getcapacitor.JSObject;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class EchoPlaybackService extends Service {
    public static final String CHANNEL_ID = "echo_playback_channel";
    public static final int NOTIFICATION_ID = 7001;

    public static final String ACTION_PLAY_AUDIO = "com.echo.musicplayer.ACTION_PLAY_AUDIO";
    public static final String ACTION_UPDATE_STATE = "com.echo.musicplayer.ACTION_UPDATE_STATE";
    public static final String ACTION_SET_PLAYBACK = "com.echo.musicplayer.ACTION_SET_PLAYBACK";
    public static final String ACTION_SYNC_QUEUE = "com.echo.musicplayer.ACTION_SYNC_QUEUE";
    public static final String ACTION_STOP_SERVICE = "com.echo.musicplayer.ACTION_STOP_SERVICE";

    public interface ServiceEventListener {
        void onAction(String action, long seekMs);
        void onPlaybackStatus(JSObject status);
        void onNativeTrackChanged(JSObject track);
    }

    private static volatile ServiceEventListener eventListener;
    private static volatile EchoPlaybackService activeInstance;
    private static volatile Bitmap cachedArtworkBitmap;
    private static final Handler STATIC_MAIN_HANDLER = new Handler(Looper.getMainLooper());

    private static void runOnMainThread(Runnable task) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            task.run();
        } else {
            STATIC_MAIN_HANDLER.post(task);
        }
    }

    public static void setEventListener(ServiceEventListener listener) {
        eventListener = listener;
    }

    public static Bitmap getCachedArtwork() {
        return cachedArtworkBitmap;
    }

    public static JSObject getSnapshot(Context context) {
        JSObject snap = new JSObject();
        EchoPlaybackService instance = activeInstance;
        if (instance == null || instance.currentTrackId.isEmpty()) {
            snap.put("hasTrack", false);
            return snap;
        }
        snap.put("hasTrack", true);
        snap.put("trackId", instance.currentTrackId);
        snap.put("trackType", instance.currentTrackType);
        snap.put("title", instance.currentTitle);
        snap.put("artist", instance.currentArtist);
        snap.put("album", instance.currentAlbum);
        snap.put("artworkUrl", instance.currentArtworkUrl);
        snap.put("durationSec", instance.currentDurationMs / 1000.0);
        snap.put("currentTimeSec", instance.getCurrentPositionMsSafe() / 1000.0);
        snap.put("isPlaying", instance.currentIsPlaying);
        return snap;
    }

    public static void dispatchPlayAudio(
        Context context,
        String trackId,
        String streamUrl,
        String authToken,
        String title,
        String artist,
        String album,
        String artworkUrl,
        long durationMs,
        long positionMs,
        float volume,
        String repeatMode,
        boolean autoplay,
        boolean shouldPlay
    ) {
        Intent intent = new Intent(context, EchoPlaybackService.class);
        intent.setAction(ACTION_PLAY_AUDIO);
        intent.putExtra("trackId", nonNull(trackId, ""));
        intent.putExtra("trackType", "audio");
        intent.putExtra("streamUrl", nonNull(streamUrl, ""));
        intent.putExtra("authToken", nonNull(authToken, ""));
        intent.putExtra("title", nonNull(title, "Echo"));
        intent.putExtra("artist", nonNull(artist, ""));
        intent.putExtra("album", nonNull(album, ""));
        intent.putExtra("artworkUrl", nonNull(artworkUrl, ""));
        intent.putExtra("durationMs", Math.max(0L, durationMs));
        intent.putExtra("positionMs", Math.max(0L, positionMs));
        intent.putExtra("volume", clampVolume(volume));
        intent.putExtra("repeatMode", nonNull(repeatMode, "off"));
        intent.putExtra("autoplay", autoplay);
        intent.putExtra("isPlaying", shouldPlay);
        deliverServiceIntent(context, intent);
    }

    public static void dispatchUpdate(
        Context context,
        String trackId,
        String trackType,
        String title,
        String artist,
        String album,
        String artworkUrl,
        long durationMs,
        long positionMs,
        boolean isPlaying,
        boolean hasTrack
    ) {
        if (!hasTrack) {
            dispatchStop(context);
            return;
        }
        Intent intent = new Intent(context, EchoPlaybackService.class);
        intent.setAction(ACTION_UPDATE_STATE);
        intent.putExtra("trackId", nonNull(trackId, ""));
        intent.putExtra("trackType", nonNull(trackType, "youtube"));
        intent.putExtra("title", nonNull(title, "Echo"));
        intent.putExtra("artist", nonNull(artist, ""));
        intent.putExtra("album", nonNull(album, ""));
        intent.putExtra("artworkUrl", nonNull(artworkUrl, ""));
        intent.putExtra("durationMs", Math.max(0L, durationMs));
        intent.putExtra("positionMs", Math.max(0L, positionMs));
        intent.putExtra("isPlaying", isPlaying);
        deliverServiceIntent(context, intent);
    }

    public static void dispatchSetPlayback(
        Context context,
        Boolean isPlaying,
        Long seekMs,
        Float volume,
        String repeatMode,
        Boolean autoplay
    ) {
        EchoPlaybackService instance = activeInstance;
        if (instance == null || instance.isStopping) return;
        Intent intent = new Intent(context, EchoPlaybackService.class);
        intent.setAction(ACTION_SET_PLAYBACK);
        if (isPlaying != null) intent.putExtra("isPlaying", isPlaying);
        if (seekMs != null && seekMs >= 0L) intent.putExtra("seekMs", seekMs);
        if (volume != null) intent.putExtra("volume", clampVolume(volume));
        if (repeatMode != null) intent.putExtra("repeatMode", repeatMode);
        if (autoplay != null) intent.putExtra("autoplay", autoplay);
        runOnMainThread(() -> {
            if (!instance.isStopping && activeInstance == instance) {
                instance.handleControlIntent(intent);
            }
        });
    }

    public static void dispatchSyncQueue(
        Context context,
        String queueJson,
        String authToken,
        String repeatMode,
        boolean autoplay
    ) {
        EchoPlaybackService instance = activeInstance;
        if (instance == null || instance.isStopping) return;
        Intent intent = new Intent(context, EchoPlaybackService.class);
        intent.setAction(ACTION_SYNC_QUEUE);
        intent.putExtra("queueJson", nonNull(queueJson, "[]"));
        intent.putExtra("authToken", nonNull(authToken, ""));
        intent.putExtra("repeatMode", nonNull(repeatMode, "off"));
        intent.putExtra("autoplay", autoplay);
        runOnMainThread(() -> {
            if (!instance.isStopping && activeInstance == instance) {
                instance.applyQueueIntent(intent);
            }
        });
    }

    public static void dispatchStop(Context context) {
        EchoPlaybackService instance = activeInstance;
        if (instance != null) {
            runOnMainThread(instance::stopPlaybackService);
            return;
        }
        context.stopService(new Intent(context, EchoPlaybackService.class));
    }

    public static void dispatchRefreshNotification() {
        EchoPlaybackService instance = activeInstance;
        if (instance != null && !instance.currentTrackId.isEmpty()) {
            instance.mainHandler.post(instance::updateNotification);
        }
    }

    private static void deliverServiceIntent(Context context, Intent intent) {
        EchoPlaybackService instance = activeInstance;
        if (instance != null && !instance.isStopping) {
            runOnMainThread(() -> {
                if (!instance.isStopping && activeInstance == instance) {
                    instance.routeIntent(intent);
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent);
                } else {
                    context.startService(intent);
                }
            });
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }
    }

    private final IBinder binder = new Binder();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService artworkExecutor = Executors.newSingleThreadExecutor();

    private MediaSessionCompat mediaSession;
    private MediaPlayer mediaPlayer;
    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private PowerManager.WakeLock wakeLock;
    private boolean noisyReceiverRegistered = false;
    private boolean hasAudioFocus = false;
    private boolean pausedByFocusLoss = false;

    private String currentTrackId = "";
    private String currentTrackType = "audio";
    private String currentStreamUrl = "";
    private String loadedStreamUrl = "";
    private String currentAuthToken = "";
    private String currentTitle = "Echo";
    private String currentArtist = "";
    private String currentAlbum = "";
    private String currentArtworkUrl = "";
    private Bitmap currentArtworkBitmap = null;
    private long currentDurationMs = 0L;
    private long currentPositionMs = 0L;
    private long pendingSeekMs = -1L;
    private boolean isMediaPrepared = false;
    private boolean isBuffering = false;
    private boolean currentIsPlaying = false;
    private volatile boolean isStopping = false;
    private float masterVolume = 0.85f;
    private float focusScale = 1.0f;
    private String repeatMode = "off";
    private boolean autoplay = true;

    private final List<JSONObject> nativeQueue = new ArrayList<>();
    private final List<JSONObject> nativeHistory = new ArrayList<>();

    private int headsetClickCount = 0;
    private final Runnable headsetClickRunnable = () -> {
        int clicks = headsetClickCount;
        headsetClickCount = 0;
        if (clicks == 1) {
            handleTogglePlayPause();
        } else if (clicks == 2) {
            handleSkipNext();
        } else if (clicks >= 3) {
            handleSkipPrevious();
        }
    };

    private final Runnable progressTicker = new Runnable() {
        @Override
        public void run() {
            if (activeInstance != EchoPlaybackService.this) return;
            if ("audio".equals(currentTrackType) && mediaPlayer != null && isMediaPrepared && currentIsPlaying) {
                try {
                    currentPositionMs = Math.max(0L, mediaPlayer.getCurrentPosition());
                    emitPlaybackStatus(null);
                } catch (IllegalStateException ignored) {
                }
                mainHandler.postDelayed(this, 500L);
            }
        }
    };

    private final AudioManager.OnAudioFocusChangeListener focusChangeListener = focusChange -> {
        if (focusChange == AudioManager.AUDIOFOCUS_LOSS) {
            hasAudioFocus = false;
            pausedByFocusLoss = false;
            focusScale = 1.0f;
            pauseInternal();
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
            if (currentIsPlaying) {
                pausedByFocusLoss = true;
                pauseInternal();
            }
        } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
            focusScale = 0.25f;
            applyMediaPlayerVolume();
            emitAction("duck", -1L);
        } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
            focusScale = 1.0f;
            applyMediaPlayerVolume();
            emitAction("unduck", -1L);
            if (pausedByFocusLoss) {
                pausedByFocusLoss = false;
                playInternal();
            }
        }
    };

    private final BroadcastReceiver noisyReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                pausedByFocusLoss = false;
                pauseInternal();
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        isStopping = false;
        activeInstance = this;
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        createNotificationChannel();
        initMediaSession();
        initWakeLock();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        isStopping = false;
        activeInstance = this;
        if (intent != null) {
            MediaButtonReceiver.handleIntent(mediaSession, intent);
            routeIntent(intent);
        } else {
            updateNotification();
        }
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep Foreground Playback Service alive when Android UI is swiped from Recents during active playback
        if (!currentIsPlaying || currentTrackId.isEmpty()) {
            stopPlaybackService();
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public IBinder onBind(Intent intent) {
        return binder;
    }

    @Override
    public void onDestroy() {
        isStopping = true;
        if (activeInstance == this) {
            activeInstance = null;
        }
        mainHandler.removeCallbacks(progressTicker);
        mainHandler.removeCallbacks(headsetClickRunnable);
        unregisterNoisyReceiver();
        abandonAudioFocus();
        releaseWakeLock();
        releaseMediaPlayer();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
        }
        artworkExecutor.shutdownNow();
        super.onDestroy();
    }

    private void routeIntent(Intent intent) {
        String action = intent.getAction();
        if (ACTION_STOP_SERVICE.equals(action)) {
            stopPlaybackService();
            return;
        }
        if (ACTION_PLAY_AUDIO.equals(action)) {
            applyPlayAudioIntent(intent);
            return;
        }
        if (ACTION_UPDATE_STATE.equals(action)) {
            applyUpdateMetadataIntent(intent);
            return;
        }
        if (ACTION_SET_PLAYBACK.equals(action)) {
            handleControlIntent(intent);
            return;
        }
        if (ACTION_SYNC_QUEUE.equals(action)) {
            applyQueueIntent(intent);
            return;
        }
        if (EchoWidgetProvider.ACTION_WIDGET_TOGGLE.equals(action)) {
            if (currentTrackId.isEmpty()) {
                launchMainActivity();
                updateNotification();
                stopSelf();
            } else {
                handleTogglePlayPause();
            }
            return;
        }
        if (EchoWidgetProvider.ACTION_WIDGET_NEXT.equals(action)) {
            if (currentTrackId.isEmpty()) {
                updateNotification();
                stopSelf();
            } else {
                handleSkipNext();
            }
            return;
        }
        if (EchoWidgetProvider.ACTION_WIDGET_PREV.equals(action)) {
            if (currentTrackId.isEmpty()) {
                updateNotification();
                stopSelf();
            } else {
                handleSkipPrevious();
            }
        }
    }

    private void initMediaSession() {
        mediaSession = new MediaSessionCompat(this, "EchoMediaSession");
        mediaSession.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public boolean onMediaButtonEvent(Intent mediaButtonEvent) {
                KeyEvent keyEvent = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    ? mediaButtonEvent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent.class)
                    : mediaButtonEvent.getParcelableExtra(Intent.EXTRA_KEY_EVENT);
                if (
                    keyEvent != null &&
                    keyEvent.getAction() == KeyEvent.ACTION_DOWN &&
                    keyEvent.getRepeatCount() == 0
                ) {
                    int code = keyEvent.getKeyCode();
                    if (
                        code == KeyEvent.KEYCODE_HEADSETHOOK ||
                        code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
                    ) {
                        headsetClickCount++;
                        mainHandler.removeCallbacks(headsetClickRunnable);
                        mainHandler.postDelayed(headsetClickRunnable, 340L);
                        return true;
                    }
                }
                return super.onMediaButtonEvent(mediaButtonEvent);
            }

            @Override
            public void onPlay() {
                pausedByFocusLoss = false;
                playInternal();
            }

            @Override
            public void onPause() {
                pausedByFocusLoss = false;
                pauseInternal();
            }

            @Override
            public void onSkipToNext() {
                handleSkipNext();
            }

            @Override
            public void onSkipToPrevious() {
                handleSkipPrevious();
            }

            @Override
            public void onSeekTo(long pos) {
                handleSeekTo(Math.max(0L, pos));
            }

            @Override
            public void onStop() {
                pausedByFocusLoss = false;
                pauseInternal();
                stopPlaybackService();
            }
        });
        mediaSession.setActive(true);
    }

    private void initWakeLock() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Echo::PlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }
    }

    private void applyPlayAudioIntent(Intent intent) {
        currentTrackId = nonNull(intent.getStringExtra("trackId"), currentTrackId);
        currentTrackType = "audio";
        currentStreamUrl = nonNull(intent.getStringExtra("streamUrl"), "");
        currentAuthToken = nonNull(intent.getStringExtra("authToken"), currentAuthToken);
        currentTitle = nonNull(intent.getStringExtra("title"), "Echo");
        currentArtist = nonNull(intent.getStringExtra("artist"), "");
        currentAlbum = nonNull(intent.getStringExtra("album"), "");
        currentDurationMs = Math.max(0L, intent.getLongExtra("durationMs", currentDurationMs));
        currentPositionMs = Math.max(0L, intent.getLongExtra("positionMs", 0L));
        masterVolume = clampVolume(intent.getFloatExtra("volume", masterVolume));
        repeatMode = nonNull(intent.getStringExtra("repeatMode"), repeatMode);
        autoplay = intent.getBooleanExtra("autoplay", autoplay);
        boolean shouldPlay = intent.getBooleanExtra("isPlaying", true);

        updateArtworkIfChanged(nonNull(intent.getStringExtra("artworkUrl"), ""));

        if (!currentStreamUrl.isEmpty() && !currentStreamUrl.equals(loadedStreamUrl)) {
            startMediaPlayerStream(currentStreamUrl, currentPositionMs, shouldPlay);
        } else if (shouldPlay) {
            playInternal();
        } else {
            pauseInternal();
        }
    }

    private void applyUpdateMetadataIntent(Intent intent) {
        String nextType = nonNull(intent.getStringExtra("trackType"), currentTrackType);
        currentTrackId = nonNull(intent.getStringExtra("trackId"), currentTrackId);
        currentTrackType = nextType;
        if ("youtube".equals(nextType)) {
            releaseMediaPlayer();
            loadedStreamUrl = "";
        }
        currentTitle = nonNull(intent.getStringExtra("title"), currentTitle);
        currentArtist = nonNull(intent.getStringExtra("artist"), currentArtist);
        currentAlbum = nonNull(intent.getStringExtra("album"), currentAlbum);
        if (intent.hasExtra("durationMs")) {
            currentDurationMs = Math.max(0L, intent.getLongExtra("durationMs", currentDurationMs));
        }
        if (intent.hasExtra("positionMs")) {
            currentPositionMs = Math.max(0L, intent.getLongExtra("positionMs", currentPositionMs));
        }
        if (intent.hasExtra("isPlaying")) {
            currentIsPlaying = intent.getBooleanExtra("isPlaying", currentIsPlaying);
        }
        if (intent.hasExtra("artworkUrl")) {
            updateArtworkIfChanged(nonNull(intent.getStringExtra("artworkUrl"), ""));
        }

        if (currentIsPlaying) {
            requestAudioFocus();
            registerNoisyReceiver();
            acquireWakeLock();
        } else {
            unregisterNoisyReceiver();
            releaseWakeLock();
        }
        refreshOutputs();
    }

    private void handleControlIntent(Intent intent) {
        if (intent.hasExtra("volume")) {
            masterVolume = clampVolume(intent.getFloatExtra("volume", masterVolume));
            applyMediaPlayerVolume();
        }
        if (intent.hasExtra("repeatMode")) {
            repeatMode = nonNull(intent.getStringExtra("repeatMode"), repeatMode);
        }
        if (intent.hasExtra("autoplay")) {
            autoplay = intent.getBooleanExtra("autoplay", autoplay);
        }
        if (intent.hasExtra("seekMs")) {
            handleSeekTo(intent.getLongExtra("seekMs", 0L));
        }
        if (intent.hasExtra("isPlaying")) {
            boolean wantPlay = intent.getBooleanExtra("isPlaying", currentIsPlaying);
            if (wantPlay) {
                playInternal();
            } else {
                pauseInternal();
            }
        }
    }

    private void applyQueueIntent(Intent intent) {
        String raw = nonNull(intent.getStringExtra("queueJson"), "[]");
        currentAuthToken = nonNull(intent.getStringExtra("authToken"), currentAuthToken);
        repeatMode = nonNull(intent.getStringExtra("repeatMode"), repeatMode);
        autoplay = intent.getBooleanExtra("autoplay", autoplay);
        nativeQueue.clear();
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj != null) {
                    nativeQueue.add(obj);
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void startMediaPlayerStream(String streamUrl, long initialSeekMs, boolean playWhenReady) {
        releaseMediaPlayer();
        loadedStreamUrl = streamUrl;
        pendingSeekMs = initialSeekMs;
        currentIsPlaying = playWhenReady;
        isMediaPrepared = false;
        isBuffering = true;

        if (playWhenReady) {
            requestAudioFocus();
            registerNoisyReceiver();
            acquireWakeLock();
        }
        refreshOutputs();
        emitPlaybackStatus(null);

        try {
            MediaPlayer mp = new MediaPlayer();
            mp.setWakeMode(getApplicationContext(), PowerManager.PARTIAL_WAKE_LOCK);
            mp.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            );

            Map<String, String> headers = new HashMap<>();
            if (!currentAuthToken.isEmpty()) {
                headers.put("Authorization", "Bearer " + currentAuthToken);
            }
            mp.setDataSource(getApplicationContext(), Uri.parse(streamUrl), headers);

            mp.setOnPreparedListener(player -> {
                if (player != mediaPlayer) return;
                isMediaPrepared = true;
                isBuffering = false;
                int dur = player.getDuration();
                if (dur > 0) {
                    currentDurationMs = dur;
                }
                applyMediaPlayerVolume();
                if (pendingSeekMs > 0L) {
                    player.seekTo((int) pendingSeekMs);
                    currentPositionMs = pendingSeekMs;
                    pendingSeekMs = -1L;
                }
                if (currentIsPlaying) {
                    player.start();
                    startProgressTicker();
                }
                refreshOutputs();
                emitPlaybackStatus(null);
            });

            mp.setOnCompletionListener(player -> {
                if (player != mediaPlayer) return;
                handleNativeTrackCompleted();
            });

            mp.setOnErrorListener((player, what, extra) -> {
                if (player != mediaPlayer) return true;
                isBuffering = false;
                isMediaPrepared = false;
                currentIsPlaying = false;
                loadedStreamUrl = "";
                stopProgressTicker();
                releaseWakeLock();
                refreshOutputs();
                emitPlaybackStatus("Unable to stream this track. Check your connection or audio format.");
                return true;
            });

            mp.setOnBufferingUpdateListener((player, percent) -> {
                // Informational only
            });

            mediaPlayer = mp;
            mp.prepareAsync();
        } catch (Exception e) {
            isBuffering = false;
            currentIsPlaying = false;
            loadedStreamUrl = "";
            refreshOutputs();
            emitPlaybackStatus("Unable to stream this track.");
        }
    }

    private void handleNativeTrackCompleted() {
        stopProgressTicker();
        if ("one".equals(repeatMode) && mediaPlayer != null && isMediaPrepared) {
            mediaPlayer.seekTo(0);
            currentPositionMs = 0L;
            currentIsPlaying = true;
            mediaPlayer.start();
            startProgressTicker();
            refreshOutputs();
            emitPlaybackStatus(null);
            return;
        }

        if (!autoplay) {
            pauseInternal();
            return;
        }

        ServiceEventListener listener = eventListener;
        if (listener != null) {
            emitAction("next", -1L);
            return;
        }

        // Fallback when UI was swiped away from Recents: advance natively if audio track is queued
        advanceNativeQueueWhenBackgrounded();
    }

    private void advanceNativeQueueWhenBackgrounded() {
        while (!nativeQueue.isEmpty()) {
            JSONObject next = nativeQueue.remove(0);
            if (!"audio".equals(next.optString("type", "audio"))) {
                continue;
            }
            pushCurrentToHistory();
            playFromJsonTrack(next);
            return;
        }
        currentIsPlaying = false;
        currentPositionMs = 0L;
        unregisterNoisyReceiver();
        releaseWakeLock();
        refreshOutputs();
    }

    private void playFromJsonTrack(JSONObject track) {
        String id = track.optString("id", "");
        String streamUrl = track.optString("streamUrl", "");
        if (id.isEmpty() || streamUrl.isEmpty()) return;

        currentTrackId = id;
        currentTrackType = "audio";
        currentStreamUrl = streamUrl;
        currentTitle = track.optString("title", "Echo");
        currentArtist = track.optString("artist", "");
        currentAlbum = track.optString("album", "");
        currentDurationMs = Math.max(0L, track.optLong("durationMs", 0L));
        currentPositionMs = 0L;
        updateArtworkIfChanged(track.optString("artworkUrl", ""));
        startMediaPlayerStream(streamUrl, 0L, true);

        ServiceEventListener listener = eventListener;
        if (listener != null) {
            JSObject obj = new JSObject();
            obj.put("trackId", currentTrackId);
            mainHandler.post(() -> listener.onNativeTrackChanged(obj));
        }
    }

    private void pushCurrentToHistory() {
        if (currentTrackId.isEmpty() || !"audio".equals(currentTrackType)) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("id", currentTrackId);
            obj.put("type", "audio");
            obj.put("streamUrl", currentStreamUrl);
            obj.put("title", currentTitle);
            obj.put("artist", currentArtist);
            obj.put("album", currentAlbum);
            obj.put("artworkUrl", currentArtworkUrl);
            obj.put("durationMs", currentDurationMs);
            nativeHistory.add(obj);
            if (nativeHistory.size() > 30) {
                nativeHistory.remove(0);
            }
        } catch (Exception ignored) {
        }
    }

    private void handleTogglePlayPause() {
        if (currentIsPlaying) {
            pausedByFocusLoss = false;
            pauseInternal();
        } else {
            pausedByFocusLoss = false;
            playInternal();
        }
    }

    private void handleSkipNext() {
        if (eventListener != null) {
            emitAction("next", -1L);
            return;
        }
        advanceNativeQueueWhenBackgrounded();
    }

    private void handleSkipPrevious() {
        if (eventListener != null) {
            emitAction("previous", -1L);
            return;
        }
        if (getCurrentPositionMsSafe() > 3000L || nativeHistory.isEmpty()) {
            handleSeekTo(0L);
            return;
        }
        JSONObject prev = nativeHistory.remove(nativeHistory.size() - 1);
        playFromJsonTrack(prev);
    }

    private void handleSeekTo(long posMs) {
        currentPositionMs = Math.max(0L, posMs);
        if ("audio".equals(currentTrackType) && mediaPlayer != null && isMediaPrepared) {
            try {
                mediaPlayer.seekTo((int) currentPositionMs);
            } catch (IllegalStateException ignored) {
            }
            emitPlaybackStatus(null);
        } else {
            emitAction("seek", currentPositionMs);
        }
        refreshOutputs();
    }

    private void playInternal() {
        currentIsPlaying = true;
        requestAudioFocus();
        registerNoisyReceiver();
        acquireWakeLock();

        if ("audio".equals(currentTrackType)) {
            if (mediaPlayer != null && isMediaPrepared) {
                try {
                    mediaPlayer.start();
                    startProgressTicker();
                } catch (IllegalStateException ignored) {
                }
            } else if (!currentStreamUrl.isEmpty() && loadedStreamUrl.isEmpty()) {
                startMediaPlayerStream(currentStreamUrl, currentPositionMs, true);
                return;
            }
        }
        emitAction("play", -1L);
        emitPlaybackStatus(null);
        refreshOutputs();
    }

    private void pauseInternal() {
        currentIsPlaying = false;
        stopProgressTicker();
        unregisterNoisyReceiver();
        releaseWakeLock();

        if ("audio".equals(currentTrackType) && mediaPlayer != null && isMediaPrepared) {
            try {
                if (mediaPlayer.isPlaying()) {
                    currentPositionMs = mediaPlayer.getCurrentPosition();
                    mediaPlayer.pause();
                }
            } catch (IllegalStateException ignored) {
            }
        }
        emitAction("pause", -1L);
        emitPlaybackStatus(null);
        refreshOutputs();
    }

    private void releaseMediaPlayer() {
        stopProgressTicker();
        isMediaPrepared = false;
        isBuffering = false;
        if (mediaPlayer != null) {
            try {
                mediaPlayer.reset();
                mediaPlayer.release();
            } catch (Exception ignored) {
            }
            mediaPlayer = null;
        }
    }

    private void applyMediaPlayerVolume() {
        if (mediaPlayer != null) {
            float effective = clampVolume(masterVolume * focusScale);
            try {
                mediaPlayer.setVolume(effective, effective);
            } catch (IllegalStateException ignored) {
            }
        }
    }

    private long getCurrentPositionMsSafe() {
        if ("audio".equals(currentTrackType) && mediaPlayer != null && isMediaPrepared) {
            try {
                return Math.max(0L, mediaPlayer.getCurrentPosition());
            } catch (IllegalStateException ignored) {
            }
        }
        return currentPositionMs;
    }

    private void startProgressTicker() {
        mainHandler.removeCallbacks(progressTicker);
        mainHandler.postDelayed(progressTicker, 500L);
    }

    private void stopProgressTicker() {
        mainHandler.removeCallbacks(progressTicker);
    }

    private void updateArtworkIfChanged(String nextArtwork) {
        if (nextArtwork.equals(currentArtworkUrl)) return;
        currentArtworkUrl = nextArtwork;
        currentArtworkBitmap = null;
        cachedArtworkBitmap = null;
        if (!nextArtwork.isEmpty()) {
            loadArtworkAsync(nextArtwork);
        }
    }

    private void refreshOutputs() {
        syncMediaSession();
        updateNotification();
        persistAndBroadcastWidget();
    }

    private void persistAndBroadcastWidget() {
        SharedPreferences prefs = getSharedPreferences(EchoWidgetProvider.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit()
            .putString("title", currentTitle)
            .putString("artist", currentArtist)
            .putBoolean("isPlaying", currentIsPlaying)
            .apply();
        EchoWidgetProvider.updateAllWidgets(getApplicationContext(), currentArtworkBitmap);
    }

    private void syncMediaSession() {
        long actions =
            PlaybackStateCompat.ACTION_PLAY |
            PlaybackStateCompat.ACTION_PAUSE |
            PlaybackStateCompat.ACTION_PLAY_PAUSE |
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT |
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS |
            PlaybackStateCompat.ACTION_SEEK_TO |
            PlaybackStateCompat.ACTION_STOP;

        int state = currentIsPlaying
            ? PlaybackStateCompat.STATE_PLAYING
            : PlaybackStateCompat.STATE_PAUSED;

        PlaybackStateCompat playbackState = new PlaybackStateCompat.Builder()
            .setActions(actions)
            .setState(state, getCurrentPositionMsSafe(), currentIsPlaying ? 1.0f : 0.0f)
            .build();
        mediaSession.setPlaybackState(playbackState);

        MediaMetadataCompat.Builder metaBuilder = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, currentAlbum)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, currentDurationMs);

        if (currentArtworkBitmap != null) {
            metaBuilder.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, currentArtworkBitmap);
            metaBuilder.putBitmap(MediaMetadataCompat.METADATA_KEY_ART, currentArtworkBitmap);
        }
        mediaSession.setMetadata(metaBuilder.build());
    }

    private void updateNotification() {
        Intent launchIntent = new Intent(this, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        PendingIntent prevIntent = MediaButtonReceiver.buildMediaButtonPendingIntent(
            this, PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
        );
        PendingIntent toggleIntent = MediaButtonReceiver.buildMediaButtonPendingIntent(
            this, PlaybackStateCompat.ACTION_PLAY_PAUSE
        );
        PendingIntent nextIntent = MediaButtonReceiver.buildMediaButtonPendingIntent(
            this, PlaybackStateCompat.ACTION_SKIP_TO_NEXT
        );

        int toggleIcon = currentIsPlaying
            ? android.R.drawable.ic_media_pause
            : android.R.drawable.ic_media_play;
        String toggleLabel = currentIsPlaying ? "Pause" : "Play";

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(currentTitle)
            .setContentText(currentArtist.isEmpty() ? "Echo" : currentArtist)
            .setSubText(currentAlbum.isEmpty() ? null : currentAlbum)
            .setContentIntent(contentIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(currentIsPlaying)
            .addAction(android.R.drawable.ic_media_previous, "Previous", prevIntent)
            .addAction(toggleIcon, toggleLabel, toggleIntent)
            .addAction(android.R.drawable.ic_media_next, "Next", nextIntent)
            .setStyle(
                new MediaStyle()
                    .setMediaSession(mediaSession.getSessionToken())
                    .setShowActionsInCompactView(0, 1, 2)
            );

        if (currentArtworkBitmap != null) {
            builder.setLargeIcon(currentArtworkBitmap);
        }

        Notification notification = builder.build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void launchMainActivity() {
        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(i);
    }

    private void loadArtworkAsync(final String urlStr) {
        artworkExecutor.execute(() -> {
            Bitmap loaded = null;
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setConnectTimeout(6000);
                conn.setReadTimeout(6000);
                conn.setInstanceFollowRedirects(true);
                if (conn.getResponseCode() >= 200 && conn.getResponseCode() < 300) {
                    try (InputStream is = conn.getInputStream()) {
                        loaded = BitmapFactory.decodeStream(is);
                    }
                }
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }

            if (loaded != null) {
                final Bitmap finalBitmap = loaded;
                mainHandler.post(() -> {
                    if (urlStr.equals(currentArtworkUrl) && activeInstance == this) {
                        currentArtworkBitmap = finalBitmap;
                        cachedArtworkBitmap = finalBitmap;
                        refreshOutputs();
                    }
                });
            }
        });
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Echo Playback",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Media playback controls for Echo");
            channel.setShowBadge(false);
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void requestAudioFocus() {
        if (audioManager == null || hasAudioFocus) return;
        int result;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build();
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attrs)
                .setAcceptsDelayedFocusGain(true)
                .setOnAudioFocusChangeListener(focusChangeListener)
                .build();
            result = audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            result = audioManager.requestAudioFocus(
                focusChangeListener,
                AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN
            );
        }
        hasAudioFocus = (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED);
    }

    private void abandonAudioFocus() {
        if (audioManager == null || !hasAudioFocus) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
            audioManager.abandonAudioFocusRequest(audioFocusRequest);
        } else {
            audioManager.abandonAudioFocus(focusChangeListener);
        }
        hasAudioFocus = false;
    }

    private void registerNoisyReceiver() {
        if (noisyReceiverRegistered) return;
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(noisyReceiver, filter);
        }
        noisyReceiverRegistered = true;
    }

    private void unregisterNoisyReceiver() {
        if (!noisyReceiverRegistered) return;
        try {
            unregisterReceiver(noisyReceiver);
        } catch (IllegalArgumentException ignored) {
        }
        noisyReceiverRegistered = false;
    }

    private void acquireWakeLock() {
        if (wakeLock != null && !wakeLock.isHeld()) {
            wakeLock.acquire();
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
    }

    private void stopPlaybackService() {
        isStopping = true;
        if (activeInstance == this) {
            activeInstance = null;
        }
        currentIsPlaying = false;
        currentTrackId = "";
        loadedStreamUrl = "";
        stopProgressTicker();
        releaseMediaPlayer();
        unregisterNoisyReceiver();
        abandonAudioFocus();
        releaseWakeLock();
        persistAndBroadcastWidget();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private void emitAction(String action, long seekMs) {
        ServiceEventListener listener = eventListener;
        if (listener != null) {
            mainHandler.post(() -> listener.onAction(action, seekMs));
        }
    }

    private void emitPlaybackStatus(String errorMessage) {
        ServiceEventListener listener = eventListener;
        if (listener == null) return;
        JSObject status = new JSObject();
        status.put("trackId", currentTrackId);
        status.put("currentTime", getCurrentPositionMsSafe() / 1000.0);
        status.put("duration", currentDurationMs / 1000.0);
        status.put("isPlaying", currentIsPlaying);
        status.put("isBuffering", isBuffering);
        if (errorMessage != null) {
            status.put("error", errorMessage);
        }
        mainHandler.post(() -> listener.onPlaybackStatus(status));
    }

    private static float clampVolume(float v) {
        return Math.max(0.0f, Math.min(1.0f, v));
    }

    private static String nonNull(String value, String fallback) {
        return value == null ? fallback : value;
    }
}
