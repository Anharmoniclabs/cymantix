"""Check the actual Linux monitor with a known playback stream in a private test server."""
import array
import importlib.util
import math
import os
import subprocess
import threading
import urllib.error
import urllib.request
from pathlib import Path

assert os.environ['PULSE_SERVER'].startswith('unix:' + os.environ['PULSE_RUNTIME_PATH'] + '/')
spec = importlib.util.spec_from_file_location('launcher', Path(__file__).resolve().parents[1] / 'cymantix-linux.py')
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)
rate = launcher.SAMPLE_RATE
tone = array.array('h', (round(12000*math.sin(2*math.pi*550*i/rate)) for i in range(rate)))
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def open_url(url, method='GET', origin=None):
    headers = {'X-Cymantix-Audio': 'start'}
    if origin:
        headers['Origin'] = origin
    return opener.open(urllib.request.Request(url, method=method, headers=headers), timeout=8)


def expect_rejected(url, method='GET', origin=None):
    try:
        with open_url(url, method, origin):
            raise AssertionError('Unexpectedly accepted request')
    except urllib.error.HTTPError as error:
        assert error.code in (403, 404), error.code


with launcher.Player(checkout=True) as app:
    url = app.origin + app.prefix
    threading.Thread(target=app.serve_forever, daemon=True).start()
    expect_rejected(app.origin + '/speaker.pcm', 'POST', app.origin)
    expect_rejected(url + 'speaker.pcm', 'POST', 'https://example.org')
    expect_rejected(url + 'speaker.pcm')
    expect_rejected(url + '../README.md')
    with open_url(url) as response:
        assert b'data-linux-audio="1"' in response.read()
    # No audio is read just by loading the page.
    assert not app.capture.locked()
    with subprocess.Popen(['pacat', '--playback', '--raw', '--rate=48000', '--format=s16le',
                           '--channels=1', '--latency-msec=80'], stdin=subprocess.PIPE) as playback:
        def play():
            try:
                for _ in range(6):
                    playback.stdin.write(tone.tobytes())
            except (BrokenPipeError, ValueError):
                pass
        writer = threading.Thread(target=play)
        writer.start()
        try:
            with open_url(url + 'speaker.pcm', 'POST', app.origin) as response:
                for _ in range(40):
                    data = array.array('h', response.read(9600))
                    if len(data) == 4800 and max(data) > 1000:
                        crossings = sum(a <= 0 < b for a, b in zip(data, data[1:]))
                        if abs(crossings*10-550) <= 10:
                            break
                else:
                    raise AssertionError('The speaker monitor never received 550 Hz')
                print('PASS Linux playback -> real speaker monitor -> local PCM:', crossings*10, 'Hz')
            assert app.capture.acquire(timeout=4), 'Stop did not release the speaker monitor'
            app.capture.release()
        finally:
            playback.terminate()
            writer.join(3)
    app.shutdown()
print('PASS private link, origin, file allowlist, explicit capture and cleanup')
