package com.echo.musicplayer;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.File;

public class LocalSongStore extends SQLiteOpenHelper {
    private static final String DB_NAME = "echo_local_songs.db";
    private static final int DB_VERSION = 1;
    private static final String TABLE_SONGS = "local_songs";

    private static volatile LocalSongStore instance;

    public static synchronized LocalSongStore getInstance(Context context) {
        if (instance == null) {
            instance = new LocalSongStore(context.getApplicationContext());
        }
        return instance;
    }

    private LocalSongStore(Context context) {
        super(context, DB_NAME, null, DB_VERSION);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL(
            "CREATE TABLE IF NOT EXISTS " + TABLE_SONGS + " (" +
            "id TEXT PRIMARY KEY," +
            "youtubeId TEXT UNIQUE NOT NULL," +
            "youtubeUrl TEXT NOT NULL," +
            "title TEXT NOT NULL," +
            "artist TEXT NOT NULL," +
            "thumbnail TEXT," +
            "duration REAL DEFAULT 0," +
            "localFilePath TEXT NOT NULL," +
            "downloadedAt TEXT NOT NULL," +
            "remoteSongId TEXT" +
            ")"
        );
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        db.execSQL("DROP TABLE IF EXISTS " + TABLE_SONGS);
        onCreate(db);
    }

    public synchronized void upsertSong(
        String id,
        String youtubeId,
        String youtubeUrl,
        String title,
        String artist,
        String thumbnail,
        double duration,
        String localFilePath,
        String downloadedAt
    ) {
        SQLiteDatabase db = getWritableDatabase();
        ContentValues values = new ContentValues();
        values.put("id", id);
        values.put("youtubeId", youtubeId);
        values.put("youtubeUrl", youtubeUrl != null ? youtubeUrl : "");
        values.put("title", title != null ? title : "Untitled Track");
        values.put("artist", artist != null ? artist : "Unknown Artist");
        values.put("thumbnail", thumbnail != null ? thumbnail : "");
        values.put("duration", Math.max(0.0, duration));
        values.put("localFilePath", localFilePath);
        values.put("downloadedAt", downloadedAt);

        int updated = db.update(TABLE_SONGS, values, "youtubeId = ?", new String[] { youtubeId });
        if (updated == 0) {
            db.insertWithOnConflict(TABLE_SONGS, null, values, SQLiteDatabase.CONFLICT_REPLACE);
        }
    }

    public synchronized void linkRemoteSongId(String youtubeId, String remoteSongId) {
        if (youtubeId == null || youtubeId.isEmpty() || remoteSongId == null || remoteSongId.isEmpty()) {
            return;
        }
        SQLiteDatabase db = getWritableDatabase();
        ContentValues values = new ContentValues();
        values.put("remoteSongId", remoteSongId);
        db.update(TABLE_SONGS, values, "youtubeId = ?", new String[] { youtubeId });
    }

    public synchronized JSArray listSongs() {
        JSArray arr = new JSArray();
        SQLiteDatabase db = getReadableDatabase();
        try (
            Cursor cursor = db.query(
                TABLE_SONGS,
                null,
                null,
                null,
                null,
                null,
                "downloadedAt DESC"
            )
        ) {
            while (cursor.moveToNext()) {
                String path = cursor.getString(cursor.getColumnIndexOrThrow("localFilePath"));
                File file = path != null ? new File(path) : null;
                if (file == null || !file.isFile() || file.length() <= 0L) {
                    continue;
                }
                JSObject obj = new JSObject();
                obj.put("id", cursor.getString(cursor.getColumnIndexOrThrow("id")));
                obj.put("youtubeId", cursor.getString(cursor.getColumnIndexOrThrow("youtubeId")));
                obj.put("youtubeUrl", cursor.getString(cursor.getColumnIndexOrThrow("youtubeUrl")));
                obj.put("title", cursor.getString(cursor.getColumnIndexOrThrow("title")));
                obj.put("artist", cursor.getString(cursor.getColumnIndexOrThrow("artist")));
                obj.put("thumbnail", cursor.getString(cursor.getColumnIndexOrThrow("thumbnail")));
                obj.put("duration", cursor.getDouble(cursor.getColumnIndexOrThrow("duration")));
                obj.put("localFilePath", path);
                obj.put("downloadedAt", cursor.getString(cursor.getColumnIndexOrThrow("downloadedAt")));
                String remoteId = cursor.getString(cursor.getColumnIndexOrThrow("remoteSongId"));
                obj.put("remoteSongId", remoteId != null ? remoteId : "");
                arr.put(obj);
            }
        }
        return arr;
    }

    public synchronized String findLocalFilePathByAnyId(String idOrYoutubeId) {
        if (idOrYoutubeId == null || idOrYoutubeId.isEmpty()) return null;
        SQLiteDatabase db = getReadableDatabase();
        try (
            Cursor cursor = db.query(
                TABLE_SONGS,
                new String[] { "localFilePath" },
                "id = ? OR youtubeId = ? OR remoteSongId = ?",
                new String[] { idOrYoutubeId, idOrYoutubeId, idOrYoutubeId },
                null,
                null,
                null
            )
        ) {
            if (cursor.moveToFirst()) {
                String path = cursor.getString(0);
                File f = path != null ? new File(path) : null;
                if (f != null && f.isFile() && f.length() > 0L) {
                    return path;
                }
            }
        }
        return null;
    }

    public synchronized JSObject findSongByYoutubeId(String youtubeId) {
        if (youtubeId == null || youtubeId.isEmpty()) return null;
        SQLiteDatabase db = getReadableDatabase();
        try (
            Cursor cursor = db.query(
                TABLE_SONGS,
                null,
                "youtubeId = ?",
                new String[] { youtubeId },
                null,
                null,
                null
            )
        ) {
            if (cursor.moveToFirst()) {
                String path = cursor.getString(cursor.getColumnIndexOrThrow("localFilePath"));
                File file = path != null ? new File(path) : null;
                if (file == null || !file.isFile() || file.length() <= 0L) {
                    return null;
                }
                JSObject obj = new JSObject();
                obj.put("id", cursor.getString(cursor.getColumnIndexOrThrow("id")));
                obj.put("youtubeId", cursor.getString(cursor.getColumnIndexOrThrow("youtubeId")));
                obj.put("youtubeUrl", cursor.getString(cursor.getColumnIndexOrThrow("youtubeUrl")));
                obj.put("title", cursor.getString(cursor.getColumnIndexOrThrow("title")));
                obj.put("artist", cursor.getString(cursor.getColumnIndexOrThrow("artist")));
                obj.put("thumbnail", cursor.getString(cursor.getColumnIndexOrThrow("thumbnail")));
                obj.put("duration", cursor.getDouble(cursor.getColumnIndexOrThrow("duration")));
                obj.put("localFilePath", path);
                obj.put("downloadedAt", cursor.getString(cursor.getColumnIndexOrThrow("downloadedAt")));
                String remoteId = cursor.getString(cursor.getColumnIndexOrThrow("remoteSongId"));
                obj.put("remoteSongId", remoteId != null ? remoteId : "");
                return obj;
            }
        }
        return null;
    }

    public synchronized void deleteSongByAnyId(String id, String youtubeId) {
        SQLiteDatabase db = getWritableDatabase();
        String keyA = id != null ? id : "";
        String keyB = youtubeId != null ? youtubeId : "";
        try (
            Cursor cursor = db.query(
                TABLE_SONGS,
                new String[] { "localFilePath" },
                "id = ? OR youtubeId = ? OR remoteSongId = ?",
                new String[] { keyA, keyB, keyA },
                null,
                null,
                null
            )
        ) {
            while (cursor.moveToNext()) {
                String path = cursor.getString(0);
                if (path != null && !path.isEmpty()) {
                    File file = new File(path);
                    if (file.exists()) {
                        file.delete();
                    }
                }
            }
        }
        db.delete(
            TABLE_SONGS,
            "id = ? OR youtubeId = ? OR remoteSongId = ?",
            new String[] { keyA, keyB, keyA }
        );
    }
}
