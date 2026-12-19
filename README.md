# Cymantix

A live virtual steel plate driven by captured audio, with GPU sand and an inspectable vibration field.

**[Open Cymantix](https://anharmoniclabs.github.io/cymantix/)**

Share a YouTube/browser tab with audio, connect a system monitor/loopback input, load an audio file, use a microphone, or run generated test tones. Every input sample drives damped flexural modal equations. The full phase covariance produces the spatial acceleration field; approximate grains settle in its quieter regions. Switch between sand and field views to inspect the response.

The web app uses browser AudioWorklet, background workers and WebGL2. GPU mode draws 65,536 grains, with an 8,192-grain CPU fallback. No TPU backend is connected. Audio stays on your computer.

FFT, DCT, NUDFT, constant-Q and RFT measurements inspect the captured signal alongside the simulation. Digital measurements are not physical calibration. The model retains flexural resonances to 7.5 kHz, and the grain transport remains approximate. See [MODEL.md](MODEL.md) for equations, parameters, test commands, citations and limitations.

### Capturing YouTube audio

Start the video in a separate tab and keep it playing. Cymantix listens without replaying captured audio. A live status appears only after the plate processor receives a signal. The player also distinguishes silent audio from a share that supplies no audio track.

**Chromium** — Use **Share YouTube / tab audio**, select the playing tab and enable tab audio. Screen or window capture may supply only video.

**Firefox on Linux** — Open **Computer audio / Firefox** and download the [Linux player](https://anharmoniclabs.github.io/cymantix/cymantix-linux.py). With Python 3 and `parec` installed, run the downloaded file in a terminal.

```sh
python3 ~/Downloads/cymantix-linux.py
```

The launcher opens a private loopback address. Click **Listen to Linux output**. It reads **all sound playing on your default output** through PulseAudio or PipeWire's PulseAudio service. If you switch outputs, stop and reconnect. **Stop audio** disconnects the monitor and Ctrl+C in the terminal closes the launcher. No microphone, screen sharing or system mixer changes are needed for this route.

The standalone launcher loads the web player assets from GitHub Pages. For offline use from a full Git checkout, run `python3 cymantix-linux.py --checkout`. The launcher serves only the application assets and a local, same-origin audio stream. Keep the per-launch address private. For a device already exposed by the browser, use **Computer audio / Firefox** and choose its monitor or loopback input from the device list.

### Verification

The server-side capture test uses an isolated PulseAudio null sink. Run `bash tools/check-linux-monitor.sh` to check signal delivery, access controls and disconnect. With the usual port 8765 server running and Playwright Chromium and Firefox installed, `xvfb-run -a bash tools/check-linux-monitor.sh --browser` also plays a WAV in another tab and checks both input routes through the plate. The test needs PulseAudio, its command-line tools and Xvfb. It never shares a user desktop.

For development, serve the repository over localhost (`python3 -m http.server 8765`). Audio capture requires a secure context and browser permission. The GitHub Actions workflow runs numerical and browser checks.

The `desktop/` directory remains the historical desktop implementation; it does not yet share this revised web solver. Original versions and later experiments remain recoverable in Git history.
