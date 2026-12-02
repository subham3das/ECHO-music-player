package com.echo.musicplayer;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.os.Build;
import android.os.Bundle;
import android.widget.RemoteViews;

public class EchoWidgetProvider extends AppWidgetProvider {
    public static final String PREFS_NAME = "echo_widget_state";
    public static final String ACTION_WIDGET_TOGGLE = "com.echo.musicplayer.WIDGET_TOGGLE";
    public static final String ACTION_WIDGET_NEXT = "com.echo.musicplayer.WIDGET_NEXT";
    public static final String ACTION_WIDGET_PREV = "com.echo.musicplayer.WIDGET_PREV";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        updateWidgets(context, manager, widgetIds, EchoPlaybackService.getCachedArtwork());
    }

    @Override
    public void onAppWidgetOptionsChanged(
        Context context,
        AppWidgetManager manager,
        int appWidgetId,
        Bundle newOptions
    ) {
        updateSingleWidget(
            context,
            manager,
            appWidgetId,
            newOptions,
            EchoPlaybackService.getCachedArtwork()
        );
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent != null ? intent.getAction() : null;
        if (
            ACTION_WIDGET_TOGGLE.equals(action) ||
            ACTION_WIDGET_NEXT.equals(action) ||
            ACTION_WIDGET_PREV.equals(action)
        ) {
            Intent serviceIntent = new Intent(context, EchoPlaybackService.class);
            serviceIntent.setAction(action);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                try {
                    context.startForegroundService(serviceIntent);
                } catch (Exception e) {
                    context.startService(serviceIntent);
                }
            } else {
                context.startService(serviceIntent);
            }
        }
    }

    public static void updateAllWidgets(Context context, Bitmap artwork) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, EchoWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        updateWidgets(context, manager, ids, artwork);
    }

    private static void updateWidgets(
        Context context,
        AppWidgetManager manager,
        int[] widgetIds,
        Bitmap artwork
    ) {
        for (int widgetId : widgetIds) {
            Bundle options = manager.getAppWidgetOptions(widgetId);
            updateSingleWidget(context, manager, widgetId, options, artwork);
        }
    }

    private static void updateSingleWidget(
        Context context,
        AppWidgetManager manager,
        int widgetId,
        Bundle options,
        Bitmap artwork
    ) {
        int minHeight = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 64) : 64;
        boolean expanded = minHeight >= 110;
        RemoteViews views = new RemoteViews(
            context.getPackageName(),
            expanded ? R.layout.widget_echo_expanded : R.layout.widget_echo_small
        );

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String title = prefs.getString("title", "Echo");
        String artist = prefs.getString("artist", "Tap to open Echo");
        boolean isPlaying = prefs.getBoolean("isPlaying", false);

        views.setTextViewText(R.id.widget_title, title);
        views.setTextViewText(R.id.widget_artist, artist.isEmpty() ? "Echo Music" : artist);
        views.setImageViewResource(
            R.id.widget_btn_play_pause,
            isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play
        );

        if (artwork != null) {
            views.setImageViewBitmap(R.id.widget_artwork, artwork);
        } else {
            views.setImageViewResource(R.id.widget_artwork, R.drawable.ic_launcher_foreground);
        }

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent launchPending = PendingIntent.getActivity(
            context,
            10,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, launchPending);
        views.setOnClickPendingIntent(R.id.widget_artwork, launchPending);

        views.setOnClickPendingIntent(
            R.id.widget_btn_play_pause,
            buildBroadcastIntent(context, ACTION_WIDGET_TOGGLE, 11)
        );

        if (expanded) {
            views.setOnClickPendingIntent(
                R.id.widget_btn_prev,
                buildBroadcastIntent(context, ACTION_WIDGET_PREV, 12)
            );
            views.setOnClickPendingIntent(
                R.id.widget_btn_next,
                buildBroadcastIntent(context, ACTION_WIDGET_NEXT, 13)
            );
        }

        manager.updateAppWidget(widgetId, views);
    }

    private static PendingIntent buildBroadcastIntent(Context context, String action, int reqCode) {
        Intent intent = new Intent(context, EchoWidgetProvider.class);
        intent.setAction(action);
        return PendingIntent.getBroadcast(
            context,
            reqCode,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }
}
