#!/system/bin/sh
# Scan for orphaned app-data left behind by UNINSTALLED apps.
# Output: JSON array [{location,package,path,size_kb}]
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
load_pkgs

# Resolve duplicate bind-mounts: /data/user/0 is usually /data/data.
USER0_REAL="$(readlink -f /data/user/0 2>/dev/null)"

first=1; out=""
add() { if [ "$first" -eq 1 ]; then first=0; else out="$out,"; fi; out="$out$1"; }

scan_dir() {
  loc="$1"; base="$2"
  [ -d "$base" ] || return
  for d in "$base"/*; do
    [ -d "$d" ] || continue
    name="$(basename "$d")"
    case "$name" in
      *" "*) continue ;;
      *.*) ;;
      *) continue ;;
    esac
    is_installed "$name" && continue
    sz="$(size_kb "$d")"
    add "{\"location\":$(jstr "$loc"),\"package\":$(jstr "$name"),\"path\":$(jstr "$d"),\"size_kb\":$sz}"
  done
}

scan_dir "App data (/data/data)" "/data/data"
[ "$USER0_REAL" != "/data/data" ] && scan_dir "CE data (/data/user/0)" "/data/user/0"
scan_dir "DE data (/data/user_de/0)" "/data/user_de/0"
scan_dir "External data (Android/data)" "/sdcard/Android/data"
scan_dir "External obb (Android/obb)" "/sdcard/Android/obb"
scan_dir "External media (Android/media)" "/sdcard/Android/media"

printf '[%s]\n' "$out"
