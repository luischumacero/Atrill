package app.atril.partituras;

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
import java.io.IOException;

/** Presta a otras apps los archivos que Atril guarda, comparte o pide a la cámara. Solo los de su carpeta temporal. */
public class Archivos extends ContentProvider {
  static final String AUTORIDAD = "app.atril.partituras.archivos";

  static File carpeta(Context c) { File d = new File(c.getCacheDir(), "salida"); d.mkdirs(); return d; }

  static Uri uri(Context c, File f) {
    return new Uri.Builder().scheme("content").authority(AUTORIDAD).appendPath(f.getParentFile().getName()).appendPath(f.getName()).build();
  }

  private File archivo(Uri u) throws FileNotFoundException {
    try {
      java.util.List<String> p = u.getPathSegments();
      if (p.size() != 2) throw new FileNotFoundException();
      File base = carpeta(getContext()).getCanonicalFile(), f = new File(new File(base, p.get(0)), p.get(1)).getCanonicalFile();
      if (f.getParentFile() == null || !base.equals(f.getParentFile().getParentFile())) throw new FileNotFoundException();
      return f;
    } catch (IOException e) { throw new FileNotFoundException(); }
  }

  @Override public boolean onCreate() { return true; }
  @Override public String getType(Uri u) { return Tipos.de(u.getLastPathSegment()); }
  @Override public ParcelFileDescriptor openFile(Uri u, String modo) throws FileNotFoundException {
    return ParcelFileDescriptor.open(archivo(u), ParcelFileDescriptor.parseMode(modo));
  }
  @Override public Cursor query(Uri u, String[] cols, String s, String[] a, String o) {
    if (cols == null) cols = new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE };
    MatrixCursor c = new MatrixCursor(cols, 1); Object[] v = new Object[cols.length];
    try {
      File f = archivo(u);
      for (int i = 0; i < cols.length; i++) v[i] = OpenableColumns.DISPLAY_NAME.equals(cols[i]) ? f.getName() : OpenableColumns.SIZE.equals(cols[i]) ? (Object) f.length() : null;
      c.addRow(v);
    } catch (FileNotFoundException e) { /* cursor vacío */ }
    return c;
  }
  @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
  @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
  @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
}
