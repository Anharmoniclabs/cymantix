#!/usr/bin/env python3
"""Run Cymantix on loopback and read the Linux speaker monitor on explicit request."""
import argparse
import http.server
import secrets
import shutil
import socket
import subprocess
import sys
import threading
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

SITE = 'https://anharmoniclabs.github.io/cymantix/'
FILES = {
    'index.html', 'app.js', 'modal-core.js', 'plate-model.js', 'plate-worklet.js',
    'field-worker.js', 'field-core.js', 'signal-worker.js', 'signal-analysis.js',
    'sand-gpu.js', 'data/modes_square.bin', 'data/free-circle.json',
    'data/rft_610.bin', 'MODEL.md', 'linux-audio.js',
}
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
         '.md': 'text/plain; charset=utf-8', '.json': 'application/json'}
SAMPLE_RATE = 48000


def read_asset(name, checkout):
    if checkout:
        data = (Path(__file__).resolve().parent / name).read_bytes()
    else:
        # Only the fixed public application assets are fetched, never audio.
        with urllib.request.urlopen(SITE + name, timeout=25) as response:
            data = response.read()
    if name == 'index.html':
        if b'id="bLinux"' not in data:
            raise ValueError('This copy of the web app predates Linux audio. Try again after deployment.')
        data = data.replace(b'<html lang="en">', b'<html lang="en" data-linux-audio="1">', 1)
    return data


class Player(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, checkout):
        super().__init__(('127.0.0.1', 0), Handler)
        self.host = '127.0.0.1:%d' % self.server_port
        self.origin = 'http://' + self.host
        self.prefix = '/' + secrets.token_urlsafe(24) + '/'
        self.checkout = checkout
        self.capture = threading.Lock()
        self.assets = {}


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Do not log the per-launch session path.

    def route(self):
        path = urllib.parse.urlsplit(self.path).path
        if self.headers.get('Host') != self.server.host or not path.startswith(self.server.prefix):
            return None
        return path[len(self.server.prefix):] or 'index.html'

    def headers_for(self, kind):
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Security-Policy',
                         "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                         "connect-src 'self'; media-src 'self' blob:; frame-ancestors 'none'; "
                         "base-uri 'none'; form-action 'none'")

    def do_GET(self):
        name = self.route()
        if name not in FILES:
            return self.send_error(404)
        try:
            if name not in self.server.assets:
                self.server.assets[name] = read_asset(name, self.server.checkout)
            data = self.server.assets[name]
        except (OSError, ValueError) as error:
            print('Could not load', name, error, file=sys.stderr)
            return self.send_error(502, 'Cannot load player asset. Check internet access or use --checkout.')
        self.headers_for(TYPES.get(Path(name).suffix, 'application/octet-stream'))
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if (self.route() != 'speaker.pcm' or self.headers.get('Origin') != self.server.origin
                or self.headers.get('X-Cymantix-Audio') != 'start'):
            return self.send_error(403)
        if not self.server.capture.acquire(blocking=False):
            return self.send_error(409, 'Another tab is listening')
        recording = None
        try:
            recording = subprocess.Popen([
                'parec', '--device=@DEFAULT_MONITOR@', '--raw', '--format=s16le',
                '--channels=1', '--rate=%d' % SAMPLE_RATE, '--latency-msec=30',
                '--client-name=Cymantix', '--stream-name=Cymantix speaker monitor',
            ], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE)
            # Wait for the actual output device before announcing a connection.
            block = recording.stdout.read(3840)
            if not block:
                return self.send_error(503, 'Output monitor unavailable')
            self.connection.settimeout(3)
            self.headers_for('application/octet-stream')
            self.send_header('Connection', 'close')
            self.end_headers()
            print('Reading default speaker output locally. Use Stop audio to disconnect.', flush=True)
            while block:
                self.wfile.write(block)
                block = recording.stdout.read(3840)
        except (BrokenPipeError, ConnectionResetError, socket.timeout):
            pass
        finally:
            if recording:
                if recording.poll() is None:
                    recording.terminate()
                    try:
                        recording.wait(timeout=1)
                    except subprocess.TimeoutExpired:
                        recording.kill()
                        recording.wait()
                recording.stdout.close()
            self.server.capture.release()
            print('Speaker monitor disconnected.', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--checkout', action='store_true', help='serve player assets from this repository')
    parser.add_argument('--no-open', action='store_true', help='print the player link without opening it')
    args = parser.parse_args()
    if not shutil.which('parec'):
        sys.exit('Missing parec. Install libpulse on Arch/CachyOS or pulseaudio-utils on Debian/Ubuntu.')
    with Player(args.checkout) as player:
        url = player.origin + player.prefix
        print('Cymantix — open this private local link in your browser:', flush=True)
        print(url, flush=True)
        print('Click Listen to Linux output to include all sound on the default speakers. '
              'No microphone or screen sharing is required. Ctrl+C exits.', flush=True)
        if not args.no_open:
            threading.Thread(target=webbrowser.open, args=(url,), daemon=True).start()
        try:
            player.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
