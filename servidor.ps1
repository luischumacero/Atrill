$ErrorActionPreference = 'Stop'
$raiz = [IO.Path]::GetFullPath($PSScriptRoot)
$url = 'http://localhost:8123/'
$tipos = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.mjs'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8'; '.json'='application/json'; '.wasm'='application/wasm'; '.mp3'='audio/mpeg'; '.woff2'='font/woff2'; '.ttf'='font/ttf' }
function Abrir { if (-not $env:ATRIL_SIN_NAVEGADOR) { Start-Process $url } }
$s = New-Object System.Net.HttpListener
$s.Prefixes.Add($url)
try { $s.Start() } catch { Write-Host "Atril ya esta abierto, o el puerto 8123 esta ocupado. Abre $url"; Abrir; Start-Sleep 6; exit }
Write-Host "Atril esta funcionando en $url"
Write-Host 'Deja esta ventana abierta. Cierrala para terminar.'
Abrir
while ($s.IsListening) {
  $c = $s.GetContext()
  try {
    $ruta = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath).TrimStart('/')
    if ($ruta -eq '') { $ruta = 'index.html' }
    $f = [IO.Path]::GetFullPath([IO.Path]::Combine($raiz, $ruta))
    if ($f.StartsWith($raiz + [IO.Path]::DirectorySeparatorChar) -and [IO.File]::Exists($f)) {
      $t = $tipos[[IO.Path]::GetExtension($f).ToLower()]
      if (-not $t) { $t = 'application/octet-stream' }
      $c.Response.ContentType = $t
      $c.Response.Headers.Add('Cache-Control', 'no-cache')
      $e = [IO.File]::OpenRead($f)
      try { $c.Response.ContentLength64 = $e.Length; $e.CopyTo($c.Response.OutputStream) } finally { $e.Close() }
    } else { $c.Response.StatusCode = 404 }
  } catch { }
  try { $c.Response.Close() } catch { }
}
