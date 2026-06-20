#!/system/bin/sh
# Clear cache/code_cache of all apps. Output JSON {ok, freed_kb}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

freed=0
for d in /data/data/*/cache /data/data/*/code_cache; do
  [ -d "$d" ] || continue
  freed=$((freed + $(size_kb "$d")))
  rm -rf "$d"/* 2>/dev/null
done
pm trim-caches 9999999999G >/dev/null 2>&1 || pm trim-caches 9999999999 >/dev/null 2>&1

printf '{"ok":true,"freed_kb":%s}\n' "$freed"
