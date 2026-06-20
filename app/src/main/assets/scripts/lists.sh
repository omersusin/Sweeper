#!/system/bin/sh
# lists.sh — Sweeper online catalogs (debloat classifications) with offline cache.
# Pulls the Universal Android Debloater Next-Generation community database and
# compresses it into a compact package -> "list:removal" map the WebUI uses to
# classify EVERY installed package (group + safety), instead of guessing.
#
#   list values   : Oem Aosp Google Carrier Misc Pending Samsung Xiaomi   (first letter)
#   removal values: Recommended Advanced Expert Unsafe                     (first letter)
#
# Usage:
#   lists.sh debloat   -> JSON {ok,online,count,map:{"pkg":"O:R",...}}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

UAD_URL="https://raw.githubusercontent.com/Universal-Debloater-Alliance/universal-android-debloater-next-generation/main/resources/assets/uad_lists.json"
RAW="$DATADIR/netcache/uad_lists.json"

case "$1" in
  debloat)
    online=false
    # Fetch (7-day cache) via net.sh; falls back to stale cache when offline.
    if sh "$DIR/net.sh" cached "$UAD_URL" "uad_lists.json" 604800 > "$RAW.tmp" 2>/dev/null && [ -s "$RAW.tmp" ]; then
      mv "$RAW.tmp" "$RAW" 2>/dev/null; online=true
    fi
    rm -f "$RAW.tmp" 2>/dev/null
    [ -s "$RAW" ] || { printf '{"ok":false,"online":false,"error":"no list cached"}\n'; exit 0; }

    # Parse the pretty-printed JSON into a compact map. POSIX awk safe.
    map="$(awk '
      function letter(s){ return toupper(substr(s,1,1)) }
      /^[[:space:]]*"[a-zA-Z0-9_.]+"[[:space:]]*:[[:space:]]*\{/ {
        line=$0; sub(/^[[:space:]]*"/,"",line); sub(/".*/,"",line);
        if (line ~ /\./) { pkg=line; lst=""; rmv="" }
        next
      }
      /"list"[[:space:]]*:/      { v=$0; sub(/.*"list"[[:space:]]*:[[:space:]]*"/,"",v); sub(/".*/,"",v); lst=v }
      /"removal"[[:space:]]*:/   { v=$0; sub(/.*"removal"[[:space:]]*:[[:space:]]*"/,"",v); sub(/".*/,"",v); rmv=v;
        if (pkg!="" && lst!="") { printf "%s\"%s\":\"%s:%s\"", (n++?",":""), pkg, letter(lst), letter(rmv) }
        pkg=""
      }
    ' "$RAW")"
    cnt="$(printf '%s' "$map" | awk -F'","' '{print NF}')"
    printf '{"ok":true,"online":%s,"count":%s,"map":{%s}}\n' "$online" "${cnt:-0}" "$map" ;;

  *) printf '{"ok":false,"error":"unknown action"}\n' ;;
esac
