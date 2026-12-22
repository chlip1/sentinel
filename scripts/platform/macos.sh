# What bin/sentinel and bin/self-restart need from macOS, sourced by them. Another system needs the same functions.

# platform_notify <title> <text> <sound>
platform_notify() { osascript -e "display notification \"$2\" with title \"$1\" sound name \"$3\"" 2>/dev/null; }

# platform_open_window <url>: Chrome without the browser bars when it is installed, otherwise the default browser
platform_open_window() {
  if [ -d "/Applications/Google Chrome.app" ]; then
    open -na "Google Chrome" --args --app="$1" --window-size=1512,945
  else
    open "$1"
  fi
}

# platform_stop <pattern> and platform_is_running <pattern>: processes by their full command line
platform_stop() { pkill -f "$1"; }
platform_is_running() { pgrep -f "$1" >/dev/null; }

# platform_autostart <on | off | status>: the login item (scripts/platform/macos-launchd.mjs, a LaunchAgent)
platform_autostart() { SENTINEL_NODE="$(command -v node)" node "$DIR/scripts/autostart.mjs" "$@"; }

# platform_autostart_start: starts the server through the login item when it is on for this checkout, so launchd is
# the only one that runs it; fails when it is off
platform_autostart_start() { node "$DIR/scripts/autostart.mjs" start; }

# The login item's script, which restarts the server after a crash: `stop` ends it too (patterns of platform_stop)
SUPERVISOR="$DIR/scripts/keep-running\.mjs"
