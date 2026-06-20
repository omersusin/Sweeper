#!/system/bin/sh
# Find the largest space consumers on internal storage (/sdcard) and big
# individual files. Read-only. Output: JSON [{type,name,path,size_kb}]
# type = "dir" | "file"
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
NL='
'
first=1; out=""
add() { if [ "$first" -eq 1 ]; then first=0; else out="$out,"; fi; out="$out$1"; }

ROOT="/sdcard"
[ -d "$ROOT" ] || ROOT="/storage/emulated/0"

# Top-level folders by size
dirs="$(du -sk "$ROOT"/* 2>/dev/null | sort -rn | head -n 15)"
oldIFS="$IFS"; IFS="$NL"
for row in $dirs; do
  [ -z "$row" ] && continue
  kb="$(printf '%s' "$row" | awk '{print $1}')"
  p="$(printf '%s' "$row" | sed 's/^[0-9]*[[:space:]]*//')"
  case "$kb" in ''|*[!0-9]*) continue ;; esac
  [ "$kb" -lt 1024 ] && continue   # skip < 1 MB
  [ -d "$p" ] || continue
  add "{\"type\":\"dir\",\"name\":$(jstr "$(basename "$p")"),\"path\":$(jstr "$p"),\"size_kb\":$kb}"
done
IFS="$oldIFS"

# Largest individual files (>20 MB)
files="$(find "$ROOT" -type f -size +20480k 2>/dev/null | head -n 200)"
sized=""
IFS="$NL"
for f in $files; do
  [ -f "$f" ] || continue
  kb="$(du -k "$f" 2>/dev/null | awk '{print $1; exit}')"
  case "$kb" in ''|*[!0-9]*) continue ;; esac
  sized="$sized$kb|$f$NL"
done
IFS="$oldIFS"
topfiles="$(printf '%s' "$sized" | sort -t'|' -k1 -rn | head -n 15)"
IFS="$NL"
for row in $topfiles; do
  [ -z "$row" ] && continue
  kb="${row%%|*}"; p="${row#*|}"
  add "{\"type\":\"file\",\"name\":$(jstr "$(basename "$p")"),\"path\":$(jstr "$p"),\"size_kb\":$kb}"
done
IFS="$oldIFS"

printf '[%s]\n' "$out"
