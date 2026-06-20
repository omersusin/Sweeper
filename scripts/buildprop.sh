#!/system/bin/sh
# Systemless build.prop editor.
# Live changes via resetprop; persisted across reboots via the module's
# system.prop (applied automatically by Magisk / KernelSU / APatch).
#
# Usage:
#   buildprop.sh common            -> JSON of curated props + current values
#   buildprop.sh search <query>    -> JSON of matching getprop entries
#   buildprop.sh set <key> <value> -> resetprop + persist
#   buildprop.sh reset <key>       -> remove persisted override (reboot to fully revert)
#   buildprop.sh custom            -> JSON of persisted overrides
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

SP="$MODDIR/system.prop"
mkdir -p "$MODDIR" 2>/dev/null
[ -f "$SP" ] || : > "$SP" 2>/dev/null
ok()   { printf '{"ok":true,"detail":%s}\n' "$(jstr "$1")"; exit 0; }
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

have_resetprop() { command -v resetprop >/dev/null 2>&1; }

case "$1" in
  common)
    # key|label|hint
    defs="ro.sf.lcd_density|LCD density|Smaller = more content
debug.hwui.renderer|HWUI renderer|skiagl / skiavk
ro.config.media_vol_steps|Media volume steps|e.g. 30
persist.sys.usb.config|USB default|mtp / adb
ro.build.version.release|Android version|read-only display
ro.product.model|Model|read-only display
dalvik.vm.heapsize|Dalvik heap size|e.g. 512m
debug.sf.latch_unsignaled|Reduce frame latency|1 = on
ro.min_freq_0|Min CPU0 freq|kHz"
    first=1; out=""; oldIFS="$IFS"; IFS='
'
    for line in $defs; do
      k="${line%%|*}"; rest="${line#*|}"; label="${rest%%|*}"; hint="${rest#*|}"
      cur="$(getprop "$k" 2>/dev/null)"; [ -z "$cur" ] && cur="—"
      [ "$first" -eq 1 ] && first=0 || out="$out,"
      out="$out{\"key\":$(jstr "$k"),\"label\":$(jstr "$label"),\"hint\":$(jstr "$hint"),\"value\":$(jstr "$cur")}"
    done
    IFS="$oldIFS"
    printf '{"ok":true,"resetprop":%s,"props":[%s]}\n' "$(have_resetprop && echo true || echo false)" "$out" ;;

  search)
    q="$2"; [ -z "$q" ] && q="."
    rows="$(getprop 2>/dev/null | grep -i -- "$q" | head -n 120 | sed -e 's/^\[//' -e 's/\]: \[/\t/' -e 's/\]$//')"
    first=1; out=""; oldIFS="$IFS"; IFS='
'
    for line in $rows; do
      k="${line%%	*}"; v="${line#*	}"
      [ "$first" -eq 1 ] && first=0 || out="$out,"
      out="$out{\"key\":$(jstr "$k"),\"val\":$(jstr "$v")}"
    done
    IFS="$oldIFS"
    printf '{"ok":true,"props":[%s]}\n' "$out" ;;

  set)
    k="$2"; v="$3"
    case "$k" in ''|*[!a-zA-Z0-9._-]*) fail "Invalid property key" ;; esac
    # live
    if have_resetprop; then resetprop "$k" "$v" >/dev/null 2>&1; fi
    # persist (replace existing line)
    grep -v "^$k=" "$SP" > "$SP.tmp" 2>/dev/null; mv "$SP.tmp" "$SP" 2>/dev/null
    printf '%s=%s\n' "$k" "$v" >> "$SP"
    ok "Set $k = $v (persisted)" ;;

  reset)
    k="$2"; case "$k" in ''|*[!a-zA-Z0-9._-]*) fail "Invalid key" ;; esac
    grep -v "^$k=" "$SP" > "$SP.tmp" 2>/dev/null; mv "$SP.tmp" "$SP" 2>/dev/null
    if have_resetprop; then resetprop --delete "$k" >/dev/null 2>&1; fi
    ok "Removed override for $k (reboot to fully revert)" ;;

  custom)
    first=1; out=""; oldIFS="$IFS"; IFS='
'
    for line in $(grep -E '^[a-zA-Z0-9._-]+=' "$SP" 2>/dev/null); do
      k="${line%%=*}"; v="${line#*=}"
      [ "$first" -eq 1 ] && first=0 || out="$out,"
      out="$out{\"key\":$(jstr "$k"),\"val\":$(jstr "$v")}"
    done
    IFS="$oldIFS"
    printf '{"ok":true,"props":[%s]}\n' "$out" ;;

  *) fail "Unknown action: $1" ;;
esac
