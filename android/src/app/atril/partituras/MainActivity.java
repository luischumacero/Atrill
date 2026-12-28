package app.atril.partituras;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Atril dentro de una app: sirve la página desde el propio APK y la conecta con los archivos y el micrófono del teléfono. */
public class MainActivity extends Activity {
  /** Dominio que Google reserva para páginas guardadas dentro de una app: nunca sale a internet. */
  static final String SITIO = "appassets.androidplatform.net", INICIO = "https://" + SITIO + "/";
  static final int ELEGIR = 1, GUARDAR = 2, MICRO = 3;

  WebView web;
  ValueCallback<Uri[]> eligiendo;
  File foto;
  PermissionRequest micro;
  final List<Uri> entrantes = Collections.synchronizedList(new ArrayList<Uri>());
  int vistos;
  final Map<Integer, File> haciendo = Collections.synchronizedMap(new HashMap<Integer, File>());
  int cuenta;
  int guardando;
  File guardar;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    if (b == null) { vaciar(Archivos.carpeta(this)); recibir(getIntent()); }
    crear();
  }

  void crear() {
    web = new WebView(this);
    web.setBackgroundColor(getColor(R.color.azul));
    web.setKeepScreenOn(true);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true); s.setMediaPlaybackRequiresUserGesture(false);
    s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100);
    web.setWebViewClient(new Cliente()); web.setWebChromeClient(new Ventana());
    web.addJavascriptInterface(new Puente(), "AtrilApp");
    setContentView(web);
    web.loadUrl(INICIO);
  }

  static void vaciar(File d) { File[] l = d.listFiles(); if (l != null) for (File f : l) { if (f.isDirectory()) vaciar(f); f.delete(); } }

  /* ---------- la página ---------- */
  static WebResourceResponse nada() {
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
  }
  /** Responde a la página con los archivos del APK, o con los que otra app envió a Atril. */
  WebResourceResponse servir(Uri u) {
    String p = u.getPath() == null ? "/" : u.getPath(); InputStream i; String tipo; Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-cache");
    try {
      if (p.startsWith("/__entrante/")) {
        Uri e = entrantes.get(Integer.parseInt(p.substring(12))); i = getContentResolver().openInputStream(e); tipo = "application/octet-stream"; if (i == null) return nada();
      } else {
        String n = p.equals("/") ? "index.html" : p.substring(1); if (n.contains("..")) return nada();
        i = getAssets().open(n); tipo = Tipos.de(n);
      }
    } catch (IOException | RuntimeException e) { return nada(); }
    return new WebResourceResponse(tipo, Tipos.texto(tipo) ? "utf-8" : null, 200, "OK", h, i);
  }

  class Cliente extends WebViewClient {
    @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return SITIO.equals(r.getUrl().getHost()) ? servir(r.getUrl()) : null; }
    @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
      if (!r.isForMainFrame() || SITIO.equals(r.getUrl().getHost())) return false;
      String e = r.getUrl().getScheme(); if ("https".equals(e) || "http".equals(e)) try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException x) { aviso("No hay una app para abrir ese enlace."); }
      return true;
    }
    /** Si el teléfono se queda sin memoria, vuelve a abrir la página en lugar de cerrar la app. */
    @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
      if (v != web) return true;
      ((ViewGroup) v.getParent()).removeView(v); v.destroy(); if (eligiendo != null) eligiendo = null; micro = null; haciendo.clear(); aviso("Al teléfono le faltó memoria y Atril se reinició. Tus obras guardadas siguen aquí."); crear(); return true;
    }
  }

  class Ventana extends WebChromeClient {
    @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams f) {
      if (eligiendo != null) eligiendo.onReceiveValue(null); eligiendo = cb; foto = null;
      Intent g = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, f.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
      boolean imagen = false, audio = false, otros = false;
      for (String a : f.getAcceptTypes()) for (String x : a.split(",")) { x = x.trim(); if (x.startsWith("image/")) imagen = true; else if (x.startsWith("audio/")) audio = true; else if (x.endsWith("xml") || x.endsWith("musx")) otros = true; }
      // Los teléfonos no reconocen MusicXML ni Finale: con ellos se muestran todos los archivos.
      if (!otros && (imagen || audio)) g.putExtra(Intent.EXTRA_MIME_TYPES, imagen ? new String[] { "image/*", "application/pdf" } : new String[] { "audio/*", "application/ogg" });
      Intent c = Intent.createChooser(g, imagen ? "Elegir o fotografiar una partitura" : "Elegir un archivo");
      if (imagen) {
        File d = new File(Archivos.carpeta(MainActivity.this), "foto" + System.currentTimeMillis()); d.mkdirs(); foto = new File(d, "Foto.jpg"); Uri u = Archivos.uri(MainActivity.this, foto);
        Intent k = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, u).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION); k.setClipData(ClipData.newRawUri("", u));
        c.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { k });
      }
      try { startActivityForResult(c, ELEGIR); } catch (ActivityNotFoundException e) { eligiendo = null; aviso("Este teléfono no tiene un explorador de archivos."); return false; }
      return true;
    }
    @Override public void onPermissionRequest(PermissionRequest r) {
      boolean mic = false; for (String x : r.getResources()) if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(x)) mic = true;
      if (!mic || r.getOrigin() == null || !SITIO.equals(r.getOrigin().getHost())) { r.deny(); return; }
      if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) r.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
      else { if (micro != null) micro.deny(); micro = r; requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, MICRO); }
    }
    @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (micro == r) micro = null; }
  }

  @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) {
    if (c != MICRO || micro == null) return; PermissionRequest m = micro; micro = null;
    if (r.length > 0 && r[0] == PackageManager.PERMISSION_GRANTED) m.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
    else { m.deny(); if (!shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO)) aviso("Permite el micrófono en Ajustes, Aplicaciones, Atril, Permisos."); }
  }

  @Override protected void onActivityResult(int c, int r, Intent d) {
    if (c == ELEGIR && eligiendo != null) {
      List<Uri> l = new ArrayList<>();
      if (r == RESULT_OK) {
        if (d != null && d.getClipData() != null && (foto == null || foto.length() == 0)) for (int i = 0; i < d.getClipData().getItemCount(); i++) { Uri u = d.getClipData().getItemAt(i).getUri(); if (u != null) l.add(u); }
        else if (d != null && d.getData() != null) l.add(d.getData());
        if (l.isEmpty() && foto != null && foto.length() > 0) l.add(Archivos.uri(this, foto));
      }
      ValueCallback<Uri[]> cb = eligiendo; eligiendo = null; cb.onReceiveValue(l.isEmpty() ? null : l.toArray(new Uri[0]));
    } else if (c == GUARDAR && guardar != null) {
      final File f = guardar; final int id = guardando; guardar = null; final Uri u = r == RESULT_OK && d != null ? d.getData() : null; if (u == null) { fin(id, f, false, null); return; }
      new Thread(new Runnable() { @Override public void run() { copiar(id, f, u); } }).start();
    }
  }
  void copiar(int id, File f, Uri u) {
    try (InputStream i = new FileInputStream(f); OutputStream o = getContentResolver().openOutputStream(u)) { byte[] b = new byte[65536]; int n; while ((n = i.read(b)) > 0) o.write(b, 0, n); }
    catch (IOException | RuntimeException e) { fin(id, f, false, "el teléfono no dejó guardar el archivo. Revisa que haya espacio."); return; }
    fin(id, f, true, null);
  }

  /* ---------- guardar y compartir ---------- */
  /** Le cuenta a la página cómo terminó. Al compartir, el archivo se queda hasta la próxima vez que se abra Atril. */
  void fin(int id, File f, boolean ok, String error) { if (f != null) f.delete(); js("window.atrilSaved&&atrilSaved(" + id + "," + ok + "," + (error == null ? "null" : JSONObject.quote(error)) + ")"); }
  void js(final String s) { runOnUiThread(new Runnable() { @Override public void run() { if (web != null) web.evaluateJavascript(s, null); } }); }
  void aviso(String t) { Toast.makeText(this, t, Toast.LENGTH_LONG).show(); }

  void preguntar(final int id, final File f) {
    if (isFinishing()) return;
    new AlertDialog.Builder(this).setTitle(f.getName())
      .setItems(new String[] { "Guardar en el teléfono", "Compartir (WhatsApp, correo, Drive…)" }, new DialogInterface.OnClickListener() { @Override public void onClick(DialogInterface x, int i) { if (i == 0) guardarEn(id, f); else compartir(id, f); } })
      .setNegativeButton("Cancelar", new DialogInterface.OnClickListener() { @Override public void onClick(DialogInterface x, int i) { fin(id, f, false, null); } })
      .setOnCancelListener(new DialogInterface.OnCancelListener() { @Override public void onCancel(DialogInterface x) { fin(id, f, false, null); } }).show();
  }
  void guardarEn(int id, File f) {
    if (guardar != null) fin(guardando, guardar, false, null); guardar = f; guardando = id;
    try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(Tipos.de(f.getName())).putExtra(Intent.EXTRA_TITLE, f.getName()), GUARDAR); }
    catch (ActivityNotFoundException e) { guardar = null; fin(id, f, false, "este teléfono no tiene dónde guardar. Prueba con Compartir."); }
  }
  void compartir(int id, File f) {
    Uri u = Archivos.uri(this, f); Intent s = new Intent(Intent.ACTION_SEND).setType(Tipos.de(f.getName())).putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); s.setClipData(ClipData.newRawUri("", u));
    startActivity(Intent.createChooser(s, "Compartir")); fin(id, null, true, null);
  }

  /** Lo que la página puede pedirle a la app. */
  class Puente {
    @JavascriptInterface public int empezar(String nombre) {
      int id; synchronized (haciendo) { id = ++cuenta; } File d = new File(Archivos.carpeta(MainActivity.this), "a" + System.currentTimeMillis() + "-" + id); d.mkdirs();
      String n = nombre.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f\\s]+", " ").trim(); haciendo.put(id, new File(d, n.isEmpty() ? "Atril" : n)); return id;
    }
    @JavascriptInterface public boolean trozo(int id, String b64) {
      File f = haciendo.get(id); if (f == null) return false;
      try (FileOutputStream o = new FileOutputStream(f, true)) { o.write(Base64.decode(b64, Base64.DEFAULT)); return true; } catch (IOException | IllegalArgumentException e) { return false; }
    }
    @JavascriptInterface public void terminar(final int id) { final File f = haciendo.remove(id); if (f != null) runOnUiThread(new Runnable() { @Override public void run() { preguntar(id, f); } }); }
    @JavascriptInterface public void dejar(int id) { File f = haciendo.remove(id); if (f != null) f.delete(); }
    /** Archivos que llegaron desde otra app y la página aún no abrió. */
    @JavascriptInterface public String entrantes() {
      JSONArray l = new JSONArray(); synchronized (entrantes) { for (; vistos < entrantes.size(); vistos++) { Uri u = entrantes.get(vistos); String t = null; try { t = getContentResolver().getType(u); } catch (RuntimeException e) { /* sin tipo */ } try { l.put(new JSONObject().put("url", "/__entrante/" + vistos).put("nombre", nombre(u)).put("tipo", t == null ? "" : t)); } catch (JSONException e) { /* no pasa */ } } } return l.toString();
    }
  }

  String nombre(Uri u) {
    try (Cursor c = getContentResolver().query(u, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0); } catch (RuntimeException e) { /* sin nombre */ }
    return u.getLastPathSegment() == null ? "archivo" : u.getLastPathSegment();
  }

  /* ---------- abrir desde otra app ---------- */
  void recibir(Intent i) {
    if (i == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return; List<Uri> l = new ArrayList<>(); String a = i.getAction();
    if (Intent.ACTION_VIEW.equals(a) && i.getData() != null) l.add(i.getData());
    else if (Intent.ACTION_SEND.equals(a)) { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) l.add(u); }
    else if (Intent.ACTION_SEND_MULTIPLE.equals(a)) { ArrayList<Uri> m = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (m != null) for (Uri u : m) if (u != null) l.add(u); }
    // Solo contenido prestado por otras apps; nunca los archivos internos de Atril.
    for (Uri u : l) if ("content".equals(u.getScheme()) && !Archivos.AUTORIDAD.equals(u.getAuthority())) entrantes.add(u);
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); recibir(i); js("window.atrilIncoming&&atrilIncoming()"); }

  /** Atrás cierra lo que esté abierto en Atril; en el inicio, deja la app en segundo plano. */
  @Override public void onBackPressed() { web.evaluateJavascript("!!(window.atrilBack&&atrilBack())", new ValueCallback<String>() { @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); } }); }
  @Override protected void onDestroy() { if (web != null) { ViewGroup p = (ViewGroup) web.getParent(); if (p != null) p.removeView(web); web.destroy(); web = null; } super.onDestroy(); }
}
