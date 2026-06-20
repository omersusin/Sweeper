#!/system/bin/sh
# Detailed info for one app (sizes computed on demand). 
# Usage: app_info.sh "<package>"
# Output: JSON {pkg,version,vcode,target_sdk,min_sdk,installer,first_install,
#               last_update,data_kb,cache_kb,external_kb,uid,system,enabled}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

pkg="$1"
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }
[ -z "$pkg" ] && fail "No package given"
case "$pkg" in *" "*|*/*) fail "Invalid package" ;; esac
case "$pkg" in *.*) ;; *) fail "Not a package name" ;; esac

D="$(dumpsys package "$pkg" 2>/dev/null)"
[ -z "$D" ] && fail "Package not found"

ver="$(printf '%s\n' "$D"  | sed -n 's/.*versionName=\([^ ]*\).*/\1/p' | head -n1)"
vcode="$(printf '%s\n' "$D"| sed -n 's/.*versionCode=\([0-9]*\).*/\1/p' | head -n1)"
tsdk="$(printf '%s\n' "$D" | sed -n 's/.*targetSdk=\([0-9]*\).*/\1/p' | head -n1)"
msdk="$(printf '%s\n' "$D" | sed -n 's/.*minSdk=\([0-9]*\).*/\1/p' | head -n1)"
inst="$(printf '%s\n' "$D" | sed -n 's/.*installerPackageName=\([^ ]*\).*/\1/p' | head -n1)"
fitime="$(printf '%s\n' "$D"| sed -n 's/.*firstInstallTime=\(.*\)/\1/p' | head -n1)"
lutime="$(printf '%s\n' "$D"| sed -n 's/.*lastUpdateTime=\(.*\)/\1/p' | head -n1)"
uid="$(printf '%s\n' "$D"   | sed -n 's/.*userId=\([0-9]*\).*/\1/p' | head -n1)"
case "$uid" in ''|*[!0-9]*) uid="null" ;; esac
[ -z "$ver" ] && ver="—"; [ -z "$vcode" ] && vcode="null"
[ -z "$tsdk" ] && tsdk="null"; [ -z "$msdk" ] && msdk="null"
[ -z "$inst" ] && inst="—"

# enabled / system
enabled=true; pm list packages -d 2>/dev/null | grep -qx "package:$pkg" && enabled=false
system=false; pm list packages -s 2>/dev/null | grep -qx "package:$pkg" && system=true

# sizes (on demand)
data_kb="$(size_kb "/data/data/$pkg")"
cache_kb=0
for c in "/data/data/$pkg/cache" "/data/data/$pkg/code_cache"; do
  [ -d "$c" ] && cache_kb=$((cache_kb + $(size_kb "$c")))
done
ext_kb=0
for e in "/sdcard/Android/data/$pkg" "/sdcard/Android/obb/$pkg" "/sdcard/Android/media/$pkg"; do
  [ -d "$e" ] && ext_kb=$((ext_kb + $(size_kb "$e")))
done

printf '{"ok":true,"pkg":%s,"version":%s,"vcode":%s,"target_sdk":%s,"min_sdk":%s,"installer":%s,"first_install":%s,"last_update":%s,"data_kb":%s,"cache_kb":%s,"external_kb":%s,"uid":%s,"system":%s,"enabled":%s}\n' \
  "$(jstr "$pkg")" "$(jstr "$ver")" "$vcode" "$tsdk" "$msdk" "$(jstr "$inst")" "$(jstr "$fitime")" "$(jstr "$lutime")" \
  "$data_kb" "$cache_kb" "$ext_kb" "$uid" "$system" "$enabled"
