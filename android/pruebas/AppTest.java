package app.atril.partituras;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;
import android.app.Activity; import android.app.AlertDialog; import android.content.*; import android.net.Uri; import android.os.ParcelFileDescriptor; import android.provider.*; import android.util.Base64; import android.webkit.*;
import java.io.*; import java.util.*;
import org.json.*; import org.junit.*; import org.junit.runner.RunWith; import org.robolectric.*; import org.robolectric.annotation.*; import org.robolectric.shadows.*; import org.robolectric.shadow.api.Shadow;

/** La app sobre el Android 8.1 simulado de Robolectric 3.8. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 27, manifest = "AndroidManifest.xml", shadows = { AppTest.Web.class })
public class AppTest {
  static String ultimo, responde = "false";
  /** El simulador no ejecuta JavaScript: anota lo que la app le dice a la página. */
  @Implements(WebView.class) public static class Web extends ShadowWebView { @Implementation public void evaluateJavascript(String s, ValueCallback<String> c) { ultimo = s; if (c != null) c.onReceiveValue(responde); } }
  /** El simulador descarta lo que se guarda en otra app; aquí se escribe de verdad. */
  @Implements(ContentResolver.class) public static class Destino { @Implementation public OutputStream openOutputStream(Uri u) { try { if ("file".equals(u.getScheme())) return new FileOutputStream(u.getPath()); } catch (IOException e) { /* no se puede */ } return null; } }
  MainActivity a;
  static byte[] leer(InputStream i) throws IOException { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = i.read(b)) > 0) o.write(b, 0, n); return o.toByteArray(); }
  MainActivity abrir(Intent i) { return a = Robolectric.buildActivity(MainActivity.class, i).setup().get(); }
  WebResourceResponse pide(String p) { return a.servir(Uri.parse("https://" + MainActivity.SITIO + p)); }
  @Before public void antes() { ultimo = null; responde = "false"; abrir(new Intent(Intent.ACTION_MAIN)); }

  @Test public void sirveTodo() throws Exception {
    assertEquals(MainActivity.INICIO, shadowOf(a.web).getLastLoadedUrl()); assertTrue(a.web.getSettings().getJavaScriptEnabled()); assertTrue(a.web.getSettings().getDomStorageEnabled());
    assertEquals("text/html", pide("/").getMimeType()); assertTrue(new String(leer(pide("/").getData()), "UTF-8").contains("Atril"));
    int n = 0; Deque<String> q = new ArrayDeque<>(Collections.singletonList("")); while (!q.isEmpty()) { String d = q.pop(); for (String x : a.getAssets().list(d)) { String p = d.isEmpty() ? x : d + "/" + x; if (a.getAssets().list(p).length > 0) { q.push(p); continue; } if (!p.contains("/") && !p.equals("index.html")) continue; WebResourceResponse r = pide("/" + p); assertEquals(p, 200, r.getStatusCode()); r.getData().close(); n++; if (p.endsWith("js")) assertEquals("text/javascript", r.getMimeType()); if (p.endsWith("wasm")) assertEquals("application/wasm", r.getMimeType()); } }
    System.out.println("archivos servidos: " + n); assertTrue(n > 100);
    assertEquals(404, pide("/no.js").getStatusCode()); assertEquals(404, pide("/../x").getStatusCode()); assertEquals(404, pide("/__entrante/0").getStatusCode()); assertEquals(404, pide("/__entrante/x").getStatusCode());
  }
  MainActivity.Puente guardar(String nombre, byte[] datos) { MainActivity.Puente p = a.new Puente(); int id = p.empezar(nombre), N = 768 * 1024; for (int i = 0; i < datos.length; i += N) assertTrue(p.trozo(id, Base64.encodeToString(datos, i, Math.min(N, datos.length - i), Base64.NO_WRAP))); p.terminar(id); return p; }
  @Test @Config(shadows = { AppTest.Web.class, AppTest.Destino.class }) public void guarda() throws Exception {
    byte[] d = new byte[2000000]; new Random(1).nextBytes(d); guardar("Himno a la alegría: Trombón/1.zip", d); AlertDialog x = ShadowAlertDialog.getLatestAlertDialog(); assertNotNull(x); shadowOf(x).clickOnItem(0);
    ShadowActivity.IntentForResult s = shadowOf(a).getNextStartedActivityForResult(); assertEquals(Intent.ACTION_CREATE_DOCUMENT, s.intent.getAction()); assertEquals("application/zip", s.intent.getType()); assertEquals("Himno a la alegría Trombón 1.zip", s.intent.getStringExtra(Intent.EXTRA_TITLE));
    File f = a.guardar; assertArrayEquals(d, leer(new FileInputStream(f))); File dest = File.createTempFile("destino", ".zip"); a.copiar(1, f, Uri.fromFile(dest)); shadowOf(a.getMainLooper()).runToEndOfTasks();
    assertArrayEquals(d, leer(new FileInputStream(dest))); assertTrue(ultimo, ultimo.contains("atrilSaved(1,true,null)")); assertFalse(f.exists());
    guardar("b.zip", d); shadowOf(ShadowAlertDialog.getLatestAlertDialog()).clickOnItem(0); a.copiar(2, a.guardar, Uri.parse("content://lleno/1")); assertTrue(ultimo, ultimo.contains("atrilSaved(2,false,\"el tel"));
  }
  @Test public void cancelaGuardar() { guardar("a.pdf", new byte[10]); shadowOf(ShadowAlertDialog.getLatestAlertDialog()).clickOnItem(0); shadowOf(a).receiveResult(shadowOf(a).getNextStartedActivityForResult().intent, Activity.RESULT_CANCELED, null); assertTrue(ultimo.contains("atrilSaved(1,false,null)")); ultimo = null; guardar("b.pdf", new byte[10]); ShadowAlertDialog.getLatestAlertDialog().getButton(DialogInterface.BUTTON_NEGATIVE).performClick(); assertTrue(ultimo.contains("atrilSaved(2,false,null)")); }
  @Test public void comparte() throws Exception {
    guardar("Tuba.mp3", new byte[] { 1, 2, 3 }); shadowOf(ShadowAlertDialog.getLatestAlertDialog()).clickOnItem(1); Intent c = shadowOf(a).getNextStartedActivity(); assertEquals(Intent.ACTION_CHOOSER, c.getAction()); Intent s = c.getParcelableExtra(Intent.EXTRA_INTENT); assertEquals("audio/mpeg", s.getType()); Uri u = s.getParcelableExtra(Intent.EXTRA_STREAM); assertTrue((s.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0);
    Archivos p = Robolectric.setupContentProvider(Archivos.class, Archivos.AUTORIDAD); try (ParcelFileDescriptor f = p.openFile(u, "r")) { assertEquals(3, leer(new FileInputStream(f.getFileDescriptor())).length); } android.database.Cursor q = p.query(u, null, null, null, null); q.moveToFirst(); assertEquals("Tuba.mp3", q.getString(0)); assertEquals(3, q.getLong(1)); assertTrue(ultimo.contains("atrilSaved(1,true,null)"));
    for (String m : new String[] { "content://x/..%2F..%2Fdatabases/a", "content://x/%2e%2e/salida", "content://x/a/..%2F..%2F..%2Fsecreto", "content://x/a" }) try { p.openFile(Uri.parse(m), "r"); fail(m); } catch (FileNotFoundException e) { /* bien */ }
  }
  static class Params extends WebChromeClient.FileChooserParams { String acc; int modo; Params(String a, int m) { acc = a; modo = m; } public int getMode() { return modo; } public String[] getAcceptTypes() { return acc.split(","); } public boolean isCaptureEnabled() { return false; } public CharSequence getTitle() { return null; } public String getFilenameHint() { return null; } public Intent createIntent() { return null; } }
  static class Cb implements ValueCallback<Uri[]> { Uri[] v; int n; public void onReceiveValue(Uri[] x) { v = x; n++; } }
  @Test public void elige() throws Exception {
    WebChromeClient w = a.new Ventana(); Cb c = new Cb(); assertTrue(w.onShowFileChooser(a.web, c, new Params("image/*,audio/*,.mp3,.pdf,.musicxml,.musx", 1))); Intent i = shadowOf(a).getNextStartedActivityForResult().intent, g = i.getParcelableExtra(Intent.EXTRA_INTENT); assertEquals("*/*", g.getType()); assertNull(g.getStringArrayExtra(Intent.EXTRA_MIME_TYPES)); assertTrue(g.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, false)); assertEquals(1, i.getParcelableArrayExtra(Intent.EXTRA_INITIAL_INTENTS).length);
    ClipData k = ClipData.newRawUri("", Uri.parse("content://z/1")); k.addItem(new ClipData.Item(Uri.parse("content://z/2"))); Intent r = new Intent(); r.setClipData(k); a.onActivityResult(1, Activity.RESULT_OK, r); assertEquals(2, c.v.length);
    c = new Cb(); w.onShowFileChooser(a.web, c, new Params("audio/*,.mp3,.wav", 0)); g = shadowOf(a).getNextStartedActivityForResult().intent.getParcelableExtra(Intent.EXTRA_INTENT); assertEquals("audio/*", g.getStringArrayExtra(Intent.EXTRA_MIME_TYPES)[0]); a.onActivityResult(1, Activity.RESULT_CANCELED, null); assertNull(c.v); assertEquals(1, c.n);
    c = new Cb(); w.onShowFileChooser(a.web, c, new Params("image/*,.pdf", 1)); assertNotNull(a.foto); try (FileOutputStream o = new FileOutputStream(a.foto)) { o.write(5); } a.onActivityResult(1, Activity.RESULT_OK, null); assertEquals(1, c.v.length); assertTrue(c.v[0].toString().endsWith("/Foto.jpg"));
  }
  static class Pide extends PermissionRequest { String[] ok; boolean no; String o, r; Pide(String o, String r) { this.o = o; this.r = r; } public Uri getOrigin() { return Uri.parse(o); } public String[] getResources() { return new String[] { r }; } public void grant(String[] x) { ok = x; } public void deny() { no = true; } }
  @Test public void microfono() {
    WebChromeClient w = a.new Ventana(); String M = PermissionRequest.RESOURCE_AUDIO_CAPTURE; Pide x = new Pide("https://malo.com/", M); w.onPermissionRequest(x); assertTrue(x.no); x = new Pide(MainActivity.INICIO, PermissionRequest.RESOURCE_VIDEO_CAPTURE); w.onPermissionRequest(x); assertTrue(x.no);
    x = new Pide(MainActivity.INICIO, M); w.onPermissionRequest(x); assertTrue(x.ok == null && !x.no); a.onRequestPermissionsResult(3, new String[1], new int[] { 0 }); assertEquals(M, x.ok[0]); x = new Pide(MainActivity.INICIO, M); w.onPermissionRequest(x); a.onRequestPermissionsResult(3, new String[1], new int[] { -1 }); assertTrue(x.no);
    shadowOf(RuntimeEnvironment.application).grantPermissions(android.Manifest.permission.RECORD_AUDIO); x = new Pide(MainActivity.INICIO, M); w.onPermissionRequest(x); assertNotNull(x.ok);
  }
  @Test public void recibeDeOtrasApps() throws Exception {
    Uri u = Uri.parse("content://otra/7"); shadowOf(RuntimeEnvironment.application.getContentResolver()).registerInputStream(u, new ByteArrayInputStream("hola".getBytes())); abrir(new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, u)); MainActivity.Puente p = a.new Puente(); JSONArray l = new JSONArray(p.entrantes()); assertEquals(1, l.length()); assertEquals("hola", new String(leer(pide(l.getJSONObject(0).getString("url")).getData()))); assertEquals("[]", p.entrantes());
    a.onNewIntent(new Intent(Intent.ACTION_VIEW, Uri.parse("content://otra/8"))); assertTrue(ultimo.contains("atrilIncoming")); assertEquals("/__entrante/1", new JSONArray(p.entrantes()).getJSONObject(0).getString("url"));
    a.onNewIntent(new Intent(Intent.ACTION_VIEW, Uri.parse("file:///data/data/x"))); a.onNewIntent(new Intent(Intent.ACTION_VIEW, Uri.parse("content://" + Archivos.AUTORIDAD + "/a/b"))); assertEquals("[]", p.entrantes());
  }
  static class Req implements WebResourceRequest { Uri u; boolean m; Req(String x, boolean m) { u = Uri.parse(x); this.m = m; } public Uri getUrl() { return u; } public boolean isForMainFrame() { return m; } public boolean isRedirect() { return false; } public boolean hasGesture() { return true; } public String getMethod() { return "GET"; } public Map<String, String> getRequestHeaders() { return null; } }
  @Test public void enlacesYAtras() {
    WebViewClient c = a.new Cliente(); assertFalse(c.shouldOverrideUrlLoading(a.web, new Req(MainActivity.INICIO, true))); assertFalse(c.shouldOverrideUrlLoading(a.web, new Req("https://www.youtube-nocookie.com/x", false))); assertTrue(c.shouldOverrideUrlLoading(a.web, new Req("https://github.com/x", true))); assertEquals("https://github.com/x", shadowOf(a).getNextStartedActivity().getDataString()); assertTrue(c.shouldOverrideUrlLoading(a.web, new Req("intent://x", true))); assertNull(shadowOf(a).getNextStartedActivity()); assertNull(c.shouldInterceptRequest(a.web, new Req("https://www.youtube.com/", false))); assertNotNull(c.shouldInterceptRequest(a.web, new Req(MainActivity.INICIO, true)));
    responde = "true"; a.onBackPressed(); assertFalse(a.isFinishing()); responde = "false"; a.onBackPressed(); assertFalse(a.isFinishing());
  }
  @Test public void sinMemoria() { WebView v = a.web; assertTrue(a.new Cliente().onRenderProcessGone(v, null)); assertNotSame(v, a.web); assertEquals(MainActivity.INICIO, shadowOf(a.web).getLastLoadedUrl()); assertEquals(0, a.haciendo.size()); }
  @Test public void cierra() { Robolectric.buildActivity(MainActivity.class).setup().pause().stop().destroy(); }
}
