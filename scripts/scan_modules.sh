#!/system/bin/sh
# Scan Magisk/KernelSU/APatch modules.
#  - stale update staging (/data/adb/modules_update)
#  - modules flagged for removal ('remove' file)
#  - disabled modules ('disable' file)
#  - active modules
#  - this module itself ('self')
# Output: JSON array [{id,name,version,author,state,path,size_kb}]
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

first=1; out=""
add() { if [ "$first" -eq 1 ]; then first=0; else out="$out,"; fi; out="$out$1"; }
prop() { grep "^$2=" "$1" 2>/dev/null | head -n1 | cut -d= -f2-; }

scan_modroot() {
  base="$1"; staging="$2"
  [ -d "$base" ] || return
  for m in "$base"/*; do
    [ -d "$m" ] || continue
    id="$(basename "$m")"
    pf="$m/module.prop"
    name="$(prop "$pf" name)"; [ -z "$name" ] && name="$id"
    ver="$(prop "$pf" version)"; [ -z "$ver" ] && ver="?"
    auth="$(prop "$pf" author)"; [ -z "$auth" ] && auth="—"
    if [ "$staging" -eq 1 ]; then state="stale-update"
    elif [ -f "$m/remove" ]; then state="pending-removal"
    elif [ -f "$m/disable" ]; then state="disabled"
    elif [ "$id" = "$MODID" ]; then state="self"
    else state="active"; fi
    sz="$(size_kb "$m")"
    add "{\"id\":$(jstr "$id"),\"name\":$(jstr "$name"),\"version\":$(jstr "$ver"),\"author\":$(jstr "$auth"),\"state\":$(jstr "$state"),\"path\":$(jstr "$m"),\"size_kb\":$sz}"
  done
}

scan_modroot "/data/adb/modules" 0
scan_modroot "/data/adb/modules_update" 1

printf '[%s]\n' "$out"
