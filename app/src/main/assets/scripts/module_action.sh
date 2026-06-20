#!/system/bin/sh
# Enable / disable / remove a Magisk-KernelSU-APatch module (safe).
# Usage: module_action.sh <enable|disable|remove> "<module_id>"
#   enable  : delete the 'disable' flag (takes effect next reboot)
#   disable : create the 'disable' flag (takes effect next reboot)
#   remove  : delete stale staging now; flag installed module for removal on reboot
# Output: JSON {ok, detail} or {ok:false, error}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

act="$1"; id="$2"
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

[ -z "$id" ] && fail "No module id given"
case "$id" in */*|*..*|*" "*) fail "Invalid module id" ;; esac
[ "$id" = "$MODID" ] && fail "Sweep can't act on itself here"

m="/data/adb/modules/$id"
ms="/data/adb/modules_update/$id"
detail=""

case "$act" in
  enable)
    [ -d "$m" ] || fail "Module not found"
    rm -f "$m/disable" 2>/dev/null && detail="enabled (active after reboot)" ;;
  disable)
    [ -d "$m" ] || fail "Module not found"
    touch "$m/disable" 2>/dev/null && detail="disabled (inactive after reboot)" ;;
  remove)
    if [ -d "$ms" ]; then rm -rf "$ms" 2>/dev/null && detail="deleted stale update staging; "; fi
    if [ -d "$m" ]; then touch "$m/remove" 2>/dev/null && detail="${detail}scheduled removal on next reboot"; fi
    [ -z "$detail" ] && fail "Module not found" ;;
  *) fail "Unknown action" ;;
esac

[ -z "$detail" ] && fail "Action failed"
printf '{"ok":true,"detail":%s}\n' "$(jstr "$detail")"
