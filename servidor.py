import http.server, os, threading, webbrowser
os.chdir(os.path.dirname(os.path.abspath(__file__)))
URL = 'http://localhost:8123/'
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache'); super().end_headers()
    def log_message(self, *a): pass
class S(http.server.ThreadingHTTPServer):
    allow_reuse_address = os.name != 'nt'
abrir = lambda: os.environ.get('ATRIL_SIN_NAVEGADOR') or webbrowser.open(URL)
try:
    s = S(('127.0.0.1', 8123), H)
except OSError:
    print('Atril ya esta abierto (o el puerto 8123 esta ocupado). Abre ' + URL); abrir()
else:
    print('Atril esta funcionando en ' + URL + '\nDeja esta ventana abierta. Cierrala para terminar.')
    threading.Timer(.6, abrir).start()
    try: s.serve_forever()
    except KeyboardInterrupt: pass
