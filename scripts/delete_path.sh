#!/system/bin/sh
# Safely delete ONE path, only inside an allowlisted cleanup location.
# Usage: delete_path.sh "<absolute_path>"
# Output: JSON {ok, freed_kb} or {ok:false, error}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

target="$1"
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

[ -z "$target" ] && fail "No path given"
case "$target" in *..*) fail "Path traversal blocked" ;; esac
case "$target" in *"*"*) fail "Glob paths are not allowed here" ;; esac
[ -e "$target" ] || fail "Path no longer exists"

# Allowlist of safe cleanup roots (prefix match). Includes internal storage so
# the Big-Files explorer can remove user-chosen items.
allowed=0
for p in \
  "/data/data/" "/data/user/0/" "/data/user_de/0/" \
  "/sdcard/" "/storage/emulated/0/" \
  "/data/local/tmp/" "/data/adb/modules_update/" "/data/adb/magisk/cache" \
  "/data/dalvik-cache/profiles" \
  "/data/anr" "/data/tombstones" "/data/system/dropbox" "/data/log" "/data/vendor/log"
do
  case "$target" in "$p"*) allowed=1; break ;; esac
done
[ "$allowed" -eq 1 ] || fail "Path is not inside an allowed cleanup location"

# Never delete protected roots themselves (only their contents / sub-items).
case "$target" in
  /data/data|/data/user/0|/data/user_de/0|/data/local/tmp \
  |/sdcard|/sdcard/|/storage/emulated/0|/storage/emulated/0/ \
  |/sdcard/Android|/sdcard/Android/data|/sdcard/Android/obb|/sdcard/Android/media \
  |/sdcard/DCIM|/sdcard/Pictures|/sdcard/Download|/sdcard/Music|/sdcard/Movies|/sdcard/Documents)
    fail "Refusing to delete a protected root directory" ;;
esac

kb="$(size_kb "$target")"
rm -rf "$target" 2>/dev/null
[ -e "$target" ] && fail "Deletion failed (path still present)"
printf '{"ok":true,"freed_kb":%s}\n' "$kb"
