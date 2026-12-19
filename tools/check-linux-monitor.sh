#!/usr/bin/env bash
# Run only against an isolated, synthetic speaker device. No hardware is opened.
set -euo pipefail
session_dir="$(mktemp -d)"
export XDG_RUNTIME_DIR="$session_dir"
export PULSE_RUNTIME_PATH="$session_dir/pulse"
export PULSE_STATE_PATH="$session_dir/state"
export PULSE_COOKIE="$session_dir/pulse-cookie"
mkdir -m 700 "$PULSE_RUNTIME_PATH" "$PULSE_STATE_PATH"
pulse_pid=""
cleanup() {
  if [[ -n "$pulse_pid" ]]; then
    kill "$pulse_pid" 2>/dev/null || true
    wait "$pulse_pid" 2>/dev/null || true
  fi
  rm -rf -- "$session_dir"
}
trap cleanup EXIT
pulseaudio --daemonize=no --exit-idle-time=-1 --log-level=error -n \
  --load="module-native-protocol-unix socket=$session_dir/pulse/native" \
  --load="module-null-sink sink_name=cymantix_test rate=48000" >"$session_dir/server.log" 2>&1 &
pulse_pid=$!
export PULSE_SERVER="unix:$session_dir/pulse/native"
for try in {1..80}; do
  if pactl info >/dev/null 2>&1; then break; fi
  sleep 0.1
done
pactl info >/dev/null || { cat "$session_dir/server.log"; exit 1; }
pactl list short sources | grep 'cymantix_test.monitor'
python3 tools/verify-monitor.py
if [[ "${1:-}" == "--browser" ]]; then
  node tools/verify-real-audio.cjs
fi
