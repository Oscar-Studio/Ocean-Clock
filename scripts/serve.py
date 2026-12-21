"""Offline launcher. Only serves the bundled dist directory on loopback."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from sys import argv
from threading import Timer
import webbrowser

root = Path(__file__).resolve().parents[1] / 'dist'
if not (root / 'index.html').is_file():
    raise SystemExit('缺少 dist，请先执行 npm run build。')
handler = partial(SimpleHTTPRequestHandler, directory=str(root))
try:
    server = ThreadingHTTPServer(('127.0.0.1', 5231), handler)
except OSError:
    server = ThreadingHTTPServer(('127.0.0.1', 0), handler)

url = f'http://127.0.0.1:{server.server_port}/'
print('北岬 · 海岸时钟   ' + url + '\n按 Ctrl+C 停止本地服务。', flush=True)
if '--no-open' not in argv:
    Timer(.25, webbrowser.open, args=(url,)).start()
with server:
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
