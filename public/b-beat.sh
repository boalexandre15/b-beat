#!/bin/sh
# b.beat client for macOS, Linux and BSD. Sends a signal to your Worker every 5 minutes.
#
#   sh b-beat.sh install [address] [name]    ask for the token, test it and schedule the signal
#   sh b-beat.sh send                        send one signal now
#   sh b-beat.sh run <name> <every> <command...>
#                                            run a task and report whether it worked; every: 30m, 1h, 1d, 7d
#   sh b-beat.sh status                      show what is installed and test it
#   sh b-beat.sh uninstall                   remove the schedule and the saved token
#
# As root it runs from boot, before anyone logs in. As a regular user on macOS it runs only while that user is logged in.
set -eu
umask 077
PATH="$PATH:/usr/sbin:/usr/local/bin:/opt/homebrew/bin"

LABEL=b-beat
SYSTEM=$(uname -s)
if [ "$(id -u)" = 0 ]; then
  DIR=/etc/b-beat
  PLIST=/Library/LaunchDaemons/$LABEL.plist
  DOMAIN=system
else
  DIR=$HOME/.config/b-beat
  PLIST=$HOME/Library/LaunchAgents/$LABEL.plist
  DOMAIN=gui/$(id -u)
fi

die() { echo "b.beat: $*" >&2; exit 1; }
saved() { if [ -r "$DIR/$1" ]; then cat "$DIR/$1"; fi; }

check() {
  case $url in
    https://*|http://localhost:*|http://127.0.0.1:*) ;;
    *) die "the address must start with https://" ;;
  esac
  case $token in ''|*[!A-Za-z0-9._~+/=-]*) die "the token is empty or has invalid characters" ;; esac
}

load() {
  url=${B_BEAT_URL:-$(saved url)}
  url=${url%/}
  token=${B_BEAT_TOKEN:-$(saved token)}
  name=${B_BEAT_NAME:-$(saved name)}
  ups=${B_BEAT_UPS:-$(saved ups)}
  [ -n "$url" ] || die "not installed. Run: sh b-beat.sh install"
  check
}

# The token goes through standard input so that it never shows up in the process list. The status is checked here because
# some versions of curl (8.14.1, shipped with macOS) exit with 0 on HTTP errors when --fail and --retry are combined.
post() {
  code=$(printf 'header = "Authorization: Bearer %s"\n' "$token" |
    curl --config - --silent --show-error --max-time 20 --output /dev/null --write-out '%{http_code}' \
      --request POST --header "Content-Type: application/json" --data "$2" "$url$1") || return 1
  case $code in
    2??) ;;
    503) echo "HTTP 503: the Worker is not ready. Open $url in a browser to see what is missing" >&2; return 1 ;;
    *) echo "HTTP $code" >&2; return 1 ;;
  esac
}

# "My server" becomes "/My%20server". Without a name the Worker uses "Server".
in_path() { if [ -n "$1" ]; then printf '/'; printf '%s' "$1" | od -An -v -tx1 | tr -d ' \n' | sed 's/../%&/g'; fi; }

# Seconds since boot. With it, the Worker can tell a restart from a lost connection.
uptime_json() {
  if [ -r /proc/uptime ]; then
    up=$(cut -d. -f1 /proc/uptime)
  else
    boot=$(sysctl -n kern.boottime 2>/dev/null | sed 's/^{ sec = //; s/[^0-9].*//')
    up=$([ -z "$boot" ] || echo $(($(date +%s) - boot)))
  fi
  case $up in ''|*[!0-9]*) echo '{}' ;; *) echo "{\"uptime\":$up}" ;; esac
}

ups_json() {
  upsc=$(command -v upsc) || return 1
  # Homebrew programs can be replaced by the regular user, so root must not run them.
  if [ "$SYSTEM" = Darwin ] && [ "$(id -u)" = 0 ]; then set -- sudo -u nobody "$upsc"; else set -- "$upsc"; fi
  "$@" "$ups" 2>/dev/null | awk -F': ' '
    { gsub(/[^A-Za-z0-9 .-]/, "", $2); v[$1] = $2 }
    END {
      if (v["ups.status"] == "") exit 1
      printf "{\"status\":\"%s\",\"battery\":\"%s\",\"battery_voltage\":\"%s\",\"load\":\"%s\",\"input_voltage\":\"%s\"}",
        v["ups.status"], v["battery.charge"], v["battery.voltage"], v["ups.load"], v["input.voltage"]
    }'
}

send() {
  post "/ping$(in_path "$name")" "$(uptime_json)" || die "the signal was not accepted by $url"
  if [ -n "$ups" ]; then
    reading=$(ups_json) || die "signal sent, but the UPS \"$ups\" could not be read with upsc"
    post "/ups$(in_path "$name")" "$reading" || die "signal sent, but the UPS reading was refused"
  fi
}

# The task's own result always wins: a monitor that is out of reach must not make a good backup look bad.
run() {
  [ $# -ge 3 ] || die "usage: b-beat.sh run <name> <every> <command...>"
  task=$(in_path "$1")
  every=$2
  shift 2
  result=0
  "$@" || result=$?
  if [ "$result" = 0 ]; then route=ping; else route=fail; fi
  post "/$route$task?every=$every" '{}' || echo "b.beat: the result was not accepted by $url" >&2
  exit "$result"
}

ask() {
  [ -t 0 ] || die "set B_BEAT_URL and B_BEAT_TOKEN to install without a terminal"
  printf '%s' "$1" >&2
  if [ "${2:-}" = secret ]; then
    trap 'stty echo; exit 1' INT TERM
    stty -echo
    read -r answer || answer=
    stty echo
    trap - INT TERM
    echo >&2
  else
    read -r answer || answer=
  fi
  printf '%s' "$answer"
}

crontab_without_us() { crontab -l 2>/dev/null | grep -v "# $LABEL\$" || true; }

schedule() {
  if [ "$SYSTEM" = Darwin ]; then
    mkdir -p "$(dirname "$PLIST")"
    path=$(printf '%s' "$DIR/b-beat.sh" | sed 's/&/\&amp;/g; s/</\&lt;/g')
    cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/sh</string><string>$path</string><string>send</string></array>
  <key>RunAtLoad</key><true/>
  <key>StartInterval</key><integer>300</integer>
</dict></plist>
EOF
    chmod 644 "$PLIST"
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    launchctl bootstrap "$DOMAIN" "$PLIST" ||
      die "could not create the schedule. If nobody is logged in on this Mac's screen, install with sudo"
  else
    { crontab_without_us; echo "*/5 * * * * /bin/sh '$DIR/b-beat.sh' send >/dev/null 2>&1 # $LABEL"; } | crontab -
  fi
}

install() {
  command -v curl >/dev/null || die "curl is required"
  [ "$SYSTEM" = Darwin ] || command -v crontab >/dev/null || die "cron is required (packages: cron, cronie or busybox)"
  url=${1:-${B_BEAT_URL:-$(ask 'Worker address (https://...): ')}}
  url=${url%/}
  token=${B_BEAT_TOKEN:-$(ask 'Token: ' secret)}
  name=${2:-${B_BEAT_NAME:-$(uname -n | cut -d. -f1)}}
  ups=${B_BEAT_UPS-$(saved ups)} # kept when installing again; B_BEAT_UPS= turns it off
  check
  send
  mkdir -p "$DIR"
  chmod 700 "$DIR"
  [ "$0" -ef "$DIR/b-beat.sh" ] || cp "$0" "$DIR/b-beat.sh"
  printf '%s\n' "$url" > "$DIR/url"
  printf '%s\n' "$token" > "$DIR/token"
  printf '%s\n' "$name" > "$DIR/name"
  if [ -n "$ups" ]; then printf '%s\n' "$ups" > "$DIR/ups"; else rm -f "$DIR/ups"; fi
  schedule
  echo "b.beat installed. \"$name\" sends a signal to $url every 5 minutes."
  [ "$SYSTEM" = Darwin ] || echo "Make sure the cron service is running and starts at boot."
}

# A sudo install is invisible to a regular user, who would otherwise be told that nothing is there.
need_install() {
  [ ! -d "$DIR" ] || return 0
  [ ! -d /etc/b-beat ] || die "installed for the whole system. Run this again with sudo"
  die "not installed for this user"
}

status() {
  need_install
  load
  echo "address: $url"
  echo "name: ${name:-Server}"
  if [ "$SYSTEM" = Darwin ]; then
    launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1 && echo "schedule: active" || echo "schedule: missing"
  else
    crontab -l 2>/dev/null | grep -q "# $LABEL\$" && echo "schedule: in crontab" || echo "schedule: missing"
  fi
  send
  echo "signal: accepted"
}

uninstall() {
  need_install
  gone=$(saved name)
  if [ "$SYSTEM" = Darwin ]; then
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
  elif crontab -l 2>/dev/null | grep -q "# $LABEL\$"; then
    crontab_without_us | crontab -
  fi
  rm -f "$DIR/url" "$DIR/token" "$DIR/name" "$DIR/ups" "$DIR/b-beat.sh"
  rmdir "$DIR" 2>/dev/null || true
  echo "b.beat removed. Now remove \"$gone\" on the page too, or you will get one alert about it."
}

case ${1:-} in
  install) shift; install "$@" ;;
  send) load; send ;;
  run) shift; load; run "$@" ;;
  status) status ;;
  uninstall) uninstall ;;
  *) sed -n '2,12s/^# \{0,1\}//p' "$0"; exit 2 ;;
esac
