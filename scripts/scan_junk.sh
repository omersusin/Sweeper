#!/system/bin/sh
# Scan reclaimable junk by category. Read-only (no deletion here).
# Output: JSON array [{category,path,size_kb,safe}]
#   safe=1 -> always safe to clear ; safe=0 -> review first
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

first=1; out=""
add() { if [ "$first" -eq 1 ]; then first=0; else out="$out,"; fi; out="$out$1"; }

emit() { # emit <category> <path> <safe>
  cat="$1"; p="$2"; safe="$3"
  [ -e "$p" ] || return
  sz="$(size_kb "$p")"
  [ "$sz" -gt 0 ] 2>/dev/null || return
  add "{\"category\":$(jstr "$cat"),\"path\":$(jstr "$p"),\"size_kb\":$sz,\"safe\":$safe}"
}

# Aggregate size of all app caches under a base data dir.
app_cache_total() {
  base="$1"; label="$2"
  [ -d "$base" ] || return
  total=0
  for d in "$base"/*/cache "$base"/*/code_cache; do
    [ -d "$d" ] || continue
    s="$(size_kb "$d")"; total=$((total + s))
  done
  [ "$total" -gt 0 ] && add "{\"category\":$(jstr "$label"),\"path\":$(jstr "$base/*/cache"),\"size_kb\":$total,\"safe\":1}"
}

# Temp & staging
emit "Temp (/data/local/tmp)" "/data/local/tmp" 0
emit "Magisk cache" "/data/adb/magisk/cache" 1
emit "Module update staging" "/data/adb/modules_update" 0
emit "Dalvik/ART cache (.dex)" "/data/dalvik-cache/profiles" 1

# App caches (the big win)
app_cache_total "/data/data" "App caches (internal)"

# System logs & crash data
emit "ANR traces" "/data/anr" 1
emit "Tombstones" "/data/tombstones" 1
emit "Dropbox crash logs" "/data/system/dropbox" 1
emit "Log files (/data/log)" "/data/log" 1
emit "Vendor logs (/data/vendor/log)" "/data/vendor/log" 1
emit "Bug reports" "/data/user_de/0/com.android.shell/files/bugreports" 1

# Thumbnail / external junk
emit "Thumbnail cache" "/sdcard/DCIM/.thumbnails" 1
emit "Media thumbs" "/sdcard/.thumbnails" 1
emit "Empty 'LOST.DIR'" "/sdcard/LOST.DIR" 1
emit "Downloaded APKs" "/sdcard/Download" 0

printf '[%s]\n' "$out"
