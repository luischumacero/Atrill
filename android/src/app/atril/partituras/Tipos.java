package app.atril.partituras;

/** Tipo de cada archivo. El navegador exige el correcto para los módulos y para WebAssembly. */
final class Tipos {
  private static final String[][] T = {
    { "html", "text/html" }, { "css", "text/css" }, { "js", "text/javascript" }, { "mjs", "text/javascript" }, { "json", "application/json" }, { "wasm", "application/wasm" },
    { "mp3", "audio/mpeg" }, { "wav", "audio/wav" }, { "woff2", "font/woff2" }, { "ttf", "font/ttf" }, { "svg", "image/svg+xml" }, { "png", "image/png" }, { "jpg", "image/jpeg" },
    { "pdf", "application/pdf" }, { "zip", "application/zip" }, { "mid", "audio/midi" }, { "txt", "text/plain" }, { "musicxml", "application/vnd.recordare.musicxml+xml" }, { "mxl", "application/vnd.recordare.musicxml" } };

  static String de(String n) {
    String x = n == null ? "" : n.substring(n.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT);
    for (String[] t : T) if (t[0].equals(x)) return t[1];
    return "application/octet-stream";
  }
  static boolean texto(String t) { return t.startsWith("text/") || t.equals("application/json") || t.equals("image/svg+xml"); }
}
