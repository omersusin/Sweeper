#!/system/bin/sh
# Per-app actions. Usage: app_action.sh <action> "<package>"
#   clearcache  : delete cache + code_cache (safe)
#   cleardata   : pm clear (DANGEROUS — wipes all app data)
#   forcestop   : am force-stop
#   enable      : pm enable
#   disable     : pm disable-user --user 0
#   uninstall   : pm uninstall (user-app only, DANGEROUS)
#   open        : launch the app
#   details     : open system App-Info screen
# Output: JSON {ok,detail} or {ok:false,error}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

act="$1"; pkg="$2"
ok()   { printf '{"ok":true,"detail":%s}\n' "$(jstr "$1")"; exit 0; }
okn()  { printf '{"ok":true,"detail":%s,"value":%s}\n' "$(jstr "$1")" "$2"; exit 0; }
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

[ -z "$pkg" ] && fail "No package given"
case "$pkg" in *" "*|*/*) fail "Invalid package name" ;; esac
case "$pkg" in *.*) ;; *) fail "Not a package name" ;; esac

# protect critical components from destructive actions
critical() {
  case "$1" in
    android|system|com.android.systemui|com.android.phone|com.android.settings|com.android.bluetooth|com.google.android.gms|com.android.providers.*|com.android.shell)
      return 0 ;;
  esac
  return 1
}

case "$act" in
  clearcache)
    freed=0
    for c in "/data/data/$pkg/cache" "/data/data/$pkg/code_cache" "/sdcard/Android/data/$pkg/cache"; do
      [ -d "$c" ] || continue
      freed=$((freed + $(size_kb "$c")))
      rm -rf "$c"/* 2>/dev/null
    done
    okn "Cleared cache for $pkg" "$freed" ;;
  cleardata)
    critical "$pkg" && fail "Refusing to wipe a critical component"
    pm clear "$pkg" >/dev/null 2>&1 && ok "Wiped all data for $pkg" || fail "pm clear failed" ;;
  forcestop)
    critical "$pkg" && fail "Refusing to stop a critical component"
    am force-stop "$pkg" >/dev/null 2>&1 && ok "Force-stopped $pkg" || fail "force-stop failed" ;;
  enable)
    pm enable "$pkg" >/dev/null 2>&1 && ok "Enabled $pkg" || fail "Could not enable" ;;
  disable)
    critical "$pkg" && fail "Refusing to disable a critical component"
    pm disable-user --user 0 "$pkg" >/dev/null 2>&1 && ok "Disabled $pkg" || fail "Could not disable" ;;
  uninstall)
    critical "$pkg" && fail "Refusing to uninstall a critical component"
    pm list packages -s 2>/dev/null | grep -qx "package:$pkg" && fail "System apps can't be uninstalled here"
    pm uninstall "$pkg" >/dev/null 2>&1 && ok "Uninstalled $pkg" || fail "Uninstall failed" ;;
  open)
    monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 && ok "Launched $pkg" || fail "Could not launch" ;;
  details)
    am start -a android.settings.APPLICATION_DETAILS_SETTINGS -d "package:$pkg" >/dev/null 2>&1 && ok "Opened App info" || fail "Could not open settings" ;;
  *) fail "Unknown action: $act" ;;
esac
