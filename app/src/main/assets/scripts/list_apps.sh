#!/system/bin/sh
# List installed apps with metadata. Real data, no sizing here (fast).
# Usage: list_apps.sh [user|system|all]   (default: all)
# Output: JSON [{pkg,uid,system,enabled,apk}]
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
NL='
'
filter="${1:-all}"

# enabled vs disabled sets
dis="$(pm list packages -d 2>/dev/null | sed 's/^package://')"
# system set
sys="$(pm list packages -s 2>/dev/null | sed 's/^package://')"

case "$filter" in
  user)   raw="$(pm list packages -3 -U -f 2>/dev/null)" ;;
  system) raw="$(pm list packages -s -U -f 2>/dev/null)" ;;
  *)      raw="$(pm list packages -U -f 2>/dev/null)" ;;
esac

first=1; out=""; oldIFS="$IFS"; IFS="$NL"
for line in $raw; do
  [ -z "$line" ] && continue
  l="${line#package:}"
  # Format: <apkpath>=<pkg> uid:N    (apkpath may contain '=' on modern Android,
  # e.g. /data/app/~~AbC==/com.foo-Xy==/base.apk -> split on the LAST '=', not first)
  uid="$(printf '%s' "$l" | sed -n 's/.* uid:\([0-9][0-9]*\).*/\1/p')"
  body="${l% uid:*}"           # strip trailing ' uid:N' if present
  [ "$body" = "$l" ] && body="${l%% *}"   # no uid token: take field before first space
  pkg="${body##*=}"            # package = text after the LAST '='
  apk="${body%=*}"             # apk path = everything before the LAST '='
  [ "$apk" = "$pkg" ] && apk=""
  # guard: a real package id has no slash/space and contains a dot
  case "$pkg" in *" "*|*/*) pkg="${pkg##*/}"; pkg="${pkg%% *}" ;; esac
  [ -z "$pkg" ] && continue
  case "$pkg" in *.*) ;; *) continue ;; esac
  isSys=false; printf '%s\n' "$sys" | grep -qx "$pkg" && isSys=true
  en=true; printf '%s\n' "$dis" | grep -qx "$pkg" && en=false
  case "$uid" in ''|*[!0-9]*) uid="null" ;; esac
  if [ "$first" -eq 1 ]; then first=0; else out="$out,"; fi
  out="$out{\"pkg\":$(jstr "$pkg"),\"uid\":$([ "$uid" = null ] && echo null || echo "$uid"),\"system\":$isSys,\"enabled\":$en,\"apk\":$(jstr "$apk")}"
done
IFS="$oldIFS"

# Fallback: some ROMs / toybox builds don't honor "-U -f" together and the
# parse above yields nothing -> the Debloat screen would look blank. Rebuild
# from a plain package listing so we ALWAYS list every package (Canta-style).
if [ -z "$out" ]; then
  case "$filter" in
    user)   names="$(pm list packages -3 2>/dev/null | sed 's/^package://')" ;;
    system) names="$(pm list packages -s 2>/dev/null | sed 's/^package://')" ;;
    *)      names="$(pm list packages 2>/dev/null | sed 's/^package://')" ;;
  esac
  first=1; oldIFS="$IFS"; IFS="$NL"
  for pkg in $names; do
    [ -z "$pkg" ] && continue
    case "$pkg" in *.*) ;; *) continue ;; esac
    isSys=false; printf '%s\n' "$sys" | grep -qx "$pkg" && isSys=true
    en=true;  printf '%s\n' "$dis" | grep -qx "$pkg" && en=false
    uid="$(stat -c '%u' "$(pm path "$pkg" 2>/dev/null | head -n1 | sed 's/^package://')" 2>/dev/null)"
    case "$uid" in ''|*[!0-9]*) uid="null" ;; esac
    if [ "$first" -eq 1 ]; then first=0; else out="$out,"; fi
    out="$out{\"pkg\":$(jstr "$pkg"),\"uid\":$([ "$uid" = null ] && echo null || echo "$uid"),\"system\":$isSys,\"enabled\":$en,\"apk\":\"\"}"
  done
  IFS="$oldIFS"
fi

printf '[%s]\n' "$out"
