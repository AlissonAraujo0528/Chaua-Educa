import http.server
import os
import subprocess
from urllib.parse import urlsplit

import time

DIRECTORY = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'Chaua-Educa-main')
PORT = 5501
HOST = '127.0.0.1'
_BUILD_INFO_CACHE = {'at': 0.0, 'value': None}

def build_info():
    now = time.monotonic()
    if _BUILD_INFO_CACHE['value'] is not None and (now - _BUILD_INFO_CACHE['at']) < 5.0:
        return _BUILD_INFO_CACHE['value']
    root = os.path.dirname(DIRECTORY)
    def git(*args):
        return subprocess.check_output(
            ['git', '-C', root, *args], text=True, stderr=subprocess.DEVNULL
        ).strip()
    try:
        # Servers started from a source archive may have no Git metadata.
        if os.path.realpath(git('rev-parse', '--show-toplevel')) != os.path.realpath(root):
            info = {'gitCommit': None}
        else:
            commit = git('rev-parse', 'HEAD')
            dirty = bool(git('status', '--porcelain', '--', 'Chaua-Educa-main'))
            info = {'gitCommit': commit, 'dirty': dirty}
    except (OSError, subprocess.CalledProcessError):
        info = {'gitCommit': None}
    _BUILD_INFO_CACHE['at'] = now
    _BUILD_INFO_CACHE['value'] = info
    return info


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def end_headers(self):
        if self.command == 'HEAD' and urlsplit(self.path).query == 'chaua-build-info=1':
            info = build_info()
            if info['gitCommit']:
                self.send_header('X-Chaua-Git-Commit', info['gitCommit'])
                self.send_header('X-Chaua-Git-Dirty', str(info['dirty']).lower())
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

class DevHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 128


if __name__ == '__main__':
    with DevHTTPServer((HOST, PORT), NoCacheHandler) as httpd:
        print(f"Serving {DIRECTORY} on http://{HOST}:{PORT}/ with no-cache headers...")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass
