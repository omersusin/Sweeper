#!/system/bin/sh
# Force-stop a single app package. Usage: force_stop.sh "<package>"
# Output: JSON {ok} or {ok:false,error}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

pkg="$1"
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }
[ -z "$pkg" ] && fail "No package given"
case "$pkg" in *" "*|*/*) fail "Invalid package name" ;; esac
case "$pkg" in *.*) ;; *) fail "Not a package name" ;; esac
# Don't let the user shoot critical system processes in the foot.
case "$pkg" in
  android|system|com.android.systemui|com.android.phone|com.android.settings|com.android.bluetooth|com.google.android.gms)
    fail "Refusing to stop a critical system component" ;;
esac
am force-stop "$pkg" >/dev/null 2>&1 && { printf '{"ok":true}\n'; exit 0; }
fail "force-stop failed"
