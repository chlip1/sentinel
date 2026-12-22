# What bin/sentinel and bin/self-restart need from macOS, sourced by them ($DIR is the checkout). Another system needs
# the same functions.

# The servers of this checkout: as it is built now, and as it was before the TypeScript build. SUPERVISOR is the login
# item's script, which restarts the server after a crash, so `stop` ends it too.
SERVERS=(dist/server/index.js server/index.mjs)
SUPERVISOR=scripts/keep-running.mjs
SPEECH=speech/service.py

# platform_notify <title> <text> <sound>
platform_notify() { osascript -e "display notification \"$2\" with title \"$1\" sound name \"$3\"" 2>/dev/null; }

# platform_app: the desktop app, when one is installed that was packed from this checkout. The app opens the Sentinel
# in its sentinel-root.json, so for any other checkout (a test instance, a worktree) it would show the wrong one.
platform_app() {
  local app
  for app in "$HOME/Applications/Sentinel.app" /Applications/Sentinel.app; do
    LC_ALL=C grep -aqF "{\"root\":\"$DIR\"}" "$app/Contents/Resources/app.asar" 2>/dev/null && { echo "$app"; return 0; }
  done
  return 1
}

# platform_open_window <url> [browser]: the desktop app when it is installed, unless the browser is asked for; then
# Chrome without the browser bars, otherwise the default browser
platform_open_window() {
  local app
  if [[ "$2" != browser ]] && app="$(platform_app)"; then
    open "$app" && return
  fi
  if [ -d "/Applications/Google Chrome.app" ]; then
    open -na "Google Chrome" --args --app="$1" --window-size=1512,945
  else
    open "$1"
  fi
}

# platform_runs <pid> <program> <script>...: whether the process is that program running one of the scripts of this
# checkout. The path on its command line may be relative, so it is resolved against the folder the process runs in; the
# same script in another checkout, or a command that only mentions the path, does not count. Without a UTF-8 locale, which
# launchd does not set, ps and lsof would garble a path with other letters than English ones.
platform_runs() {
  local pid="$1" name="$2" script base after_option=
  shift 2
  local -x LC_ALL=en_US.UTF-8
  local program="$(ps -ww -o comm= -p "$pid")" args="$(ps -ww -o args= -p "$pid")"
  [[ "${(L)program:t}" == "$name"* ]] || return 1
  local cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"
  local rest="${args#"$program"} "
  while [[ "$rest" == ' '?* ]]; do
    rest="${rest# }"
    for script; do
      if [[ "$rest" == "$script "* ]]; then base="$cwd"
      elif [[ "$rest" == *"/$script "* ]]; then base="${rest%%"/$script "*}"
      else continue
      fi
      [[ "$base" == /* ]] || base="$cwd/$base"
      [[ -n "$cwd$base" && "${base:A}" == "$DIR" ]] && return 0
    done
    if [[ "$rest" == -* ]]; then after_option=1
    elif [[ -n "$after_option" ]]; then after_option=
    else return 1
    fi
    rest=" ${rest#* }"
  done
  return 1
}

# platform_pids <program> <script>...: the processes platform_runs is true for
platform_pids() {
  local pid name="$1"
  shift
  for pid in $(pgrep -f "(${(j:|:)@})"); do platform_runs "$pid" "$name" "$@" && echo "$pid"; done
}

# platform_stop: ends the server and the login item's script of this checkout; fails when none ran
platform_stop() {
  local pids=($(platform_pids node "$SUPERVISOR" $SERVERS))
  (( $#pids )) || return 1
  kill $pids 2>/dev/null
  return 0
}

# platform_wait_stopped: waits up to 20 seconds until they are gone; fails when they are not
platform_wait_stopped() {
  local i
  for i in {1..40}; do
    [[ -z "$(platform_pids node "$SUPERVISOR" $SERVERS)" ]] && return 0
    sleep 0.5
  done
  return 1
}

# platform_wait_speech: the same for the speech service, as a new server would take one about to end for its own
platform_wait_speech() {
  local i
  for i in {1..40}; do
    [[ -z "$(platform_pids python "$SPEECH")" ]] && return 0
    sleep 0.5
  done
  return 1
}

platform_node_works() {
  [[ -x "$1" ]] && "$1" -e 'process.exit(parseInt(process.versions.node) >= 22 ? 0 : 1)' 2>/dev/null
}

# platform_login_path: the PATH of the user's login shell, up to 8 seconds. Not from a terminal: an interactive shell
# would take it over, and a terminal has the right PATH already.
platform_login_path() {
  { : < /dev/tty } 2>/dev/null && return 1
  local mark=__SENTINEL_PATH__ out="$(mktemp -t sentinel-path)" pid i
  "${SHELL:-/bin/zsh}" -ilc "printf $mark; /usr/bin/printenv PATH; printf $mark" < /dev/null > "$out" 2>/dev/null &
  pid=$!
  for i in {1..80}; do kill -0 $pid 2>/dev/null || break; sleep 0.1; done
  kill -KILL $pid 2>/dev/null
  local text="$(<"$out")"
  rm -f "$out"
  [[ "$text" == *"$mark"*"$mark"* ]] || return 1
  text="${text#*"$mark"}"
  echo "${${text%%"$mark"*}%$'\n'}"
}

# platform_find_node: sets NODE to a Node that works and puts it on the PATH, for npm and the server, together with the
# folders `claude` is usually in; fails when there is none. launchd starts programs with a bare PATH, without the Node
# of nvm or Homebrew. SENTINEL_NODE, when set, is the only one that counts.
platform_find_node() {
  typeset -gU path
  path+=(/usr/bin /bin /usr/sbin /sbin)
  local candidate pid
  NODE=
  if [[ -n "$SENTINEL_NODE" ]]; then
    platform_node_works "$SENTINEL_NODE" && NODE="$SENTINEL_NODE"
  else
    candidate="$(whence -p node)"
    if platform_node_works "$candidate"; then NODE="$candidate"
    else
      path+=(${(s.:.)"$(platform_login_path)"})
      local candidates=($(whence -pa node))
      for pid in $(platform_pids node $SERVERS); do
        candidates+=("$(lsof -a -p "$pid" -d txt -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)")
      done
      candidates+=("${NVM_DIR:-$HOME/.nvm}"/versions/node/v*/bin/node(NnOn) "$HOME/.volta/bin/node")
      candidates+=(/opt/homebrew/bin/node /usr/local/bin/node)
      for candidate in $candidates; do platform_node_works "$candidate" && { NODE="$candidate"; break; }; done
    fi
  fi
  [[ -n "$NODE" ]] || return 1
  [[ "$(whence -p node)" == "$NODE" ]] || path=("${NODE:h}" $path)
  whence -p claude >/dev/null || path+=("$HOME/.local/bin" /opt/homebrew/bin /usr/local/bin)
  export PATH
}

# platform_autostart <on | off | status>: the login item (scripts/platform/macos-launchd.mjs, a LaunchAgent)
platform_autostart() { SENTINEL_NODE="$NODE" "$NODE" "$DIR/scripts/autostart.mjs" "$@"; }
