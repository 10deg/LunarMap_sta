"""Launch LunarMap Static locally. No external network or terrain database required."""
import argparse
import gzip
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import re
import sys
from urllib.parse import parse_qsl, urlsplit
import webbrowser
import zipfile
import zipimport

if isinstance(__loader__, zipimport.zipimporter):
    import _portable
    ROOT = _portable.runtime.parent
    RESOURCES = zipfile.Path(__loader__.archive)
else:
    ROOT = Path(sys.executable if getattr(sys,'frozen',False) else __file__).resolve().parent
    RESOURCES = ROOT
    if not getattr(sys,'frozen',False):
        sys.path.insert(0,str(ROOT/'src'))
from basemaps import Basemaps, WAC_PRODUCTS
from service import MapService

VERSION = '0.4.4'
MIME = {'map.js':'text/javascript; charset=utf-8', 'touch.js':'text/javascript; charset=utf-8',
        'map.css':'text/css',
        'moon-ui.css':'text/css', 'tsukikage-logo.png':'image/png', 'index.html':'text/html; charset=utf-8'}


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def handle(self):
        # Chromium discards keep-alive sockets when zoom cancels tile reads.
        try:
            super().handle()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self.close_connection=True

    def log_message(self, pattern, *args):
        if self.server.verbose:
            super().log_message(pattern,*args)

    def send_data(self, body, mime, status=200):
        compress = (mime.startswith('application/json') and len(body)>4096 and
                    'gzip' in self.headers.get('Accept-Encoding',''))
        if compress:
            body = gzip.compress(body,compresslevel=2)
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(len(body)))
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('Content-Security-Policy',
                         "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
        if compress:
            self.send_header('Content-Encoding','gzip')
        self.end_headers()
        self.wfile.write(body)

    def answer(self, obj, status=200):
        self.send_data(json.dumps(obj,ensure_ascii=False,separators=(',',':'),allow_nan=False).encode(),
                       'application/json; charset=utf-8',status)

    def do_GET(self):
        try:
            self.dispatch()
        except (BrokenPipeError,ConnectionResetError):
            self.close_connection=True
        except (IndexError,KeyError,FileNotFoundError):
            self.answer({'error':'资源不存在'},404)
        except OSError:
            self.answer({'error':'文件读取失败，请重新扫描'},409)
        except (ValueError,OverflowError):
            self.answer({'error':'输入超出范围'},400)

    def dispatch(self):
        url = urlsplit(self.path)
        path = url.path
        params = dict(parse_qsl(url.query,max_num_fields=64))
        service = self.server.service
        if path in ('/','/index.html') or path.startswith('/static/'):
            asset = path[8:] if path.startswith('/static/') else 'index.html'
            mime = MIME[asset]
            return self.send_data((RESOURCES/'web'/asset).read_bytes(),mime)
        if path == '/api/map/basemaps':
            if params.get('rescan') == '1':
                self.server.maps = Basemaps(ROOT/'kernels')
            return self.answer(self.server.maps.info())
        maps = self.server.maps
        match = re.fullmatch(r'/api/map/plate/([a-f0-9]{24})/([0-9]{1,5})/([0-9]{1,3})/([0-9]{1,3})',path)
        if match:
            key,w,x,y = match.groups()
            return self.send_data(maps.plates[key].tile(int(w),int(x),int(y)), 'application/octet-stream')
        match = re.fullmatch(r'/api/map/tile/([0-8])/(\d{1,3})/(\d{1,3})\.avif',path)
        if match:
            z,x,y = map(int,match.groups())
            return self.send_data(maps.levels[z].tile(x,y),'image/avif')
        if path == '/api/map/health':
            return self.answer({'version':VERSION,'feature_count':len(service.rows),
                                'size':None,'wac':WAC_PRODUCTS,**maps.info()})
        if path == '/api/map/layers':
            return self.answer(service.layers)
        if path == '/api/map/features':
            return self.answer(service.feature_query(params))
        if path == '/api/map/crater-family':
            members = service.crater_families.get(params.get('id'), [])
            return self.answer({'features': members})
        if path == '/api/map/search':
            return self.answer(service.search(params))
        if path == '/api/map/observer':
            try:
                geometry = service.observer(params)
            except Exception:
                return self.answer({'error':'请检查日期与观测点，日期须在星历覆盖范围内'},400)
            return self.answer(geometry)
        self.answer({'error':'资源不存在'},404)


class LocalServer(ThreadingHTTPServer):
    request_queue_size=32
    daemon_threads=True


def create_server(port, verbose=False):
    maps = Basemaps(ROOT/'kernels')
    service = MapService(ROOT, RESOURCES)
    httpd = LocalServer(('127.0.0.1',port),Handler)
    httpd.maps = maps
    httpd.service = service
    httpd.verbose = verbose
    return httpd


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port',type=int,default=8788)
    parser.add_argument('--no-browser',action='store_true')
    parser.add_argument('--verbose',action='store_true')
    args = parser.parse_args()
    try:
        local = create_server(args.port,args.verbose)
    except OSError as err:
        import errno
        if args.port != 8788 or err.errno not in (errno.EADDRINUSE, 10048):
            raise
        # A preview may already be open on the default port.
        local = create_server(0,args.verbose)
    with local as httpd:
        url = f'http://127.0.0.1:{httpd.server_port}/'
        print('LunarMap Static',VERSION,url,flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass

if __name__=='__main__':
    main()
