#!/system/bin/sh
# net.sh — Sweeper shared internet layer.
# Provides a single, robust download helper (curl -> wget -> busybox wget),
# a connectivity probe, and a small on-device cache so screens stay fast and
# work offline once a list has been fetched at least once.
#
# Usage:
#   net.sh check                     -> JSON {ok,online,tool}
#   net.sh fetch <url> <outfile>     -> downloads to outfile (exit 0 on success)
#   net.sh cached <url> <cachekey> <ttl_sec>
#                                    -> prints cached body if fresh, else fetches,
#                                       caches and prints; falls back to stale cache
#                                       when offline. Exits 0 if any body printed.
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

NETCACHE="$DATADIR/netcache"
mkdir -p "$NETCACHE" 2>/dev/null

# Pick a working downloader once.
net_tool() {
  if command -v curl >/dev/null 2>&1; then echo curl; return; fi
  if command -v wget >/dev/null 2>&1; then echo wget; return; fi
  if command -v busybox >/dev/null 2>&1; then echo busybox; return; fi
  echo none
}

net_fetch() { # net_fetch <url> <out>
  url="$1"; out="$2"
  case "$(net_tool)" in
    curl)    curl -fsSL --connect-timeout 12 --max-time 90 -A "Sweeper/4.2" "$url" -o "$out" 2>/dev/null ;;
    wget)    wget -q -T 12 -U "Sweeper/4.2" -O "$out" "$url" 2>/dev/null ;;
    busybox) busybox wget -q -T 12 -O "$out" "$url" 2>/dev/null ;;
    *)       return 1 ;;
  esac
  # treat empty downloads as failure
  [ -s "$out" ] || return 1
  return 0
}

net_online() {
  # Cheap reachability probe against a couple of always-up endpoints.
  for u in "https://connectivitycheck.gstatic.com/generate_204" \
           "https://raw.githubusercontent.com/StevenBlack/hosts/master/readme.md"; do
    if net_fetch "$u" "$NETCACHE/.probe" >/dev/null 2>&1; then rm -f "$NETCACHE/.probe"; return 0; fi
  done
  return 1
}

case "$1" in
  check)
    tool="$(net_tool)"; on=false
    [ "$tool" != none ] && net_online && on=true
    printf '{"ok":true,"online":%s,"tool":%s}\n' "$on" "$(jstr "$tool")" ;;

  fetch)
    [ -z "$2" ] || [ -z "$3" ] && { echo '{"ok":false,"error":"usage: fetch url out"}'; exit 0; }
    if net_fetch "$2" "$3"; then printf '{"ok":true}\n'; else printf '{"ok":false,"error":"download failed"}\n'; fi ;;

  cached)
    url="$2"; key="$3"; ttl="${4:-86400}"
    case "$key" in ''|*[!a-zA-Z0-9_.-]*) key="$(printf '%s' "$url" | md5sum 2>/dev/null | awk '{print $1}')" ;; esac
    cf="$NETCACHE/$key"
    fresh=0
    if [ -s "$cf" ]; then
      age="$(( $(date +%s 2>/dev/null) - $(date -r "$cf" +%s 2>/dev/null || echo 0) ))"
      [ "$age" -ge 0 ] 2>/dev/null && [ "$age" -lt "$ttl" ] 2>/dev/null && fresh=1
    fi
    if [ "$fresh" = 1 ]; then cat "$cf"; exit 0; fi
    if net_fetch "$url" "$cf.tmp"; then mv "$cf.tmp" "$cf" 2>/dev/null; cat "$cf"; exit 0; fi
    rm -f "$cf.tmp" 2>/dev/null
    # offline: serve stale cache if we have any
    [ -s "$cf" ] && { cat "$cf"; exit 0; }
    exit 1 ;;

  *) echo '{"ok":false,"error":"unknown action"}' ;;
esac
