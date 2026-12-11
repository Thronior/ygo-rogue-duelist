package com.shadowrun.game;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

// Declared in AndroidManifest.xml as a provider with authority com.shadowrun.game.update. It is not exported;
// android:grantUriPermissions lets UpdateActivity.openSystemInstaller give Android's installer a temporary read grant
// for the one APK URI it hands over.
/** Hands the verified update APK, read-only, to Android's own installer (Discord, 2026-11-30: MIUI 14 rejects session
 *  installs with -115 "User rejected permissions"; opening the APK in the system installer works there). Not exported:
 *  only an installer this app grants the URI to can read it, and only the one update UpdateActivity has pending. */
public final class UpdateApkProvider extends ContentProvider {
    // Must equal the authority in AndroidManifest.xml.
    static final String AUTHORITY = "com.shadowrun.game.update";
    // MIME type Android's package installer expects for an APK.
    static final String TYPE = "application/vnd.android.package-archive";
    // content://com.shadowrun.game.update/<file name> for a downloaded update in the cache folder.
    static Uri uri(String filename) { return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(filename).build(); }

    // Maps a URI to the cached update file, or throws. Only the exact file UpdateActivity recorded as pending
    // (preference "pending-game-update", key "file") is served, and its name must look like game-
    // update-<letters,digits,_,->.apk, so no other file or folder can be reached.
    private File file(Uri uri) throws FileNotFoundException {
        Context context = getContext();
        String name = uri.getLastPathSegment();
        if (context == null || name == null || !name.matches("game-update-[A-Za-z0-9_-]+\\.apk")) throw new FileNotFoundException();
        String pending = context.getSharedPreferences("pending-game-update", Context.MODE_PRIVATE).getString("file", "");
        if (!name.equals(pending)) throw new FileNotFoundException();
        File file = new File(context.getCacheDir(), name);
        if (!file.isFile()) throw new FileNotFoundException();
        return file;
    }
    // Nothing to set up.
    @Override public boolean onCreate() { return true; }
    // Every URI is an APK.
    @Override public String getType(Uri uri) { return TYPE; }
    // Read-only access to the file; any other mode is refused.
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new SecurityException("The update is read-only.");
        return ParcelFileDescriptor.open(file(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    // Tells the installer a display name (fixed) and the file size; it asks for these when opening a content:// URI.
    @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        File file;
        try { file = file(uri); } catch (FileNotFoundException e) { return null; }
        String[] columns = projection == null ? new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE} : projection;
        Object[] row = new Object[columns.length];
        for (int i = 0; i < columns.length; i++) row[i] = OpenableColumns.DISPLAY_NAME.equals(columns[i]) ? "YGO-Rogue-Android.apk" : OpenableColumns.SIZE.equals(columns[i]) ? (Object) file.length() : null;
        MatrixCursor cursor = new MatrixCursor(columns); cursor.addRow(row); return cursor;
    }
    // This provider only serves one file; writing is not supported.
    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String selection, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { throw new UnsupportedOperationException(); }
}
