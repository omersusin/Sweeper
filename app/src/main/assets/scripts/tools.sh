#!/system/bin/sh
# Toolbox dispatcher. Usage: tools.sh <action> [arg]
# Read-only and safe actions plus a few advanced ones (always confirmed in UI).
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

act="$1"; arg="$2"
ok()   { printf '{"ok":true,"detail":%s}\n' "$(jstr "$1")"; exit 0; }
okn()  { printf '{"ok":true,"detail":%s,"value":%s}\n' "$(jstr "$1")" "$2"; exit 0; }
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

case "$act" in

  # ---- Free RAM: compact + drop caches + stop cached apps ----
  freeram)
    before="$(awk '/^MemAvailable:/{print $2; exit}' /proc/meminfo 2>/dev/null)"
    case "$before" in ''|*[!0-9]*) before=0 ;; esac
    sync
    [ -w /proc/sys/vm/drop_caches ] && echo 3 > /proc/sys/vm/drop_caches 2>/dev/null
    [ -w /proc/sys/vm/compact_memory ] && echo 1 > /proc/sys/vm/compact_memory 2>/dev/null
    am kill-all >/dev/null 2>&1
    sleep 1
    after="$(awk '/^MemAvailable:/{print $2; exit}' /proc/meminfo 2>/dev/null)"
    case "$after" in ''|*[!0-9]*) after=0 ;; esac
    diff=$((after - before)); [ "$diff" -lt 0 ] && diff=0
    okn "Freed memory and stopped cached apps" "$diff"
    ;;

  # ---- fstrim filesystems ----
  fstrim)
    sync; out=""
    for mp in /data /cache /system /vendor /product; do
      r="$(fstrim -v "$mp" 2>/dev/null)" && [ -n "$r" ] && out="$out$mp "
    done
    [ -z "$out" ] && fail "fstrim not available on this kernel"
    ok "Trimmed: $out"
    ;;

  # ---- Doze: force the device into deep idle now ----
  doze)
    dumpsys deviceidle enable >/dev/null 2>&1
    dumpsys deviceidle force-idle >/dev/null 2>&1 && ok "Forced deep Doze. The screen-off device will now aggressively sleep." || fail "Could not enter Doze"
    ;;
  undoze)
    dumpsys deviceidle unforce >/dev/null 2>&1
    dumpsys deviceidle step >/dev/null 2>&1
    ok "Left forced Doze (normal idle resumed)"
    ;;

  # ---- Property search (read-only) ----
  getprop)
    [ -z "$arg" ] && arg="."
    rows="$(getprop 2>/dev/null | grep -i -- "$arg" | head -n 120 | sed -e 's/^\[//' -e 's/\]: \[/\t/' -e 's/\]$//')"
    first=1; out=""
    OLDIFS="$IFS"; IFS='
'
    for line in $rows; do
      k="${line%%	*}"; v="${line#*	}"
      [ "$first" -eq 1 ] && first=0 || out="$out,"
      out="$out{\"key\":$(jstr "$k"),\"val\":$(jstr "$v")}"
    done
    IFS="$OLDIFS"
    printf '{"ok":true,"props":[%s]}\n' "$out"
    ;;

  # ---- Live logcat tail (recent N lines, default 200) ----
  logcat)
    n="$arg"; case "$n" in ''|*[!0-9]*) n=200 ;; esac
    [ "$n" -gt 600 ] && n=600
    lines="$(logcat -d -v brief 2>/dev/null | tail -n "$n")"
    first=1; out=""
    OLDIFS="$IFS"; IFS='
'
    for line in $lines; do
      lvl="$(printf '%s' "$line" | cut -c1)"
      [ "$first" -eq 1 ] && first=0 || out="$out,"
      out="$out{\"lvl\":$(jstr "$lvl"),\"text\":$(jstr "$line")}"
    done
    IFS="$OLDIFS"
    printf '{"ok":true,"lines":[%s]}\n' "$out"
    ;;

  # ---- Swappiness get / set ----
  swappiness_get)
    v="$(cat /proc/sys/vm/swappiness 2>/dev/null)"; case "$v" in ''|*[!0-9]*) fail "Unavailable" ;; esac
    okn "Current swappiness" "$v" ;;
  swappiness_set)
    case "$arg" in ''|*[!0-9]*) fail "Value must be 0-100" ;; esac
    [ "$arg" -gt 100 ] && fail "Value must be 0-100"
    [ -w /proc/sys/vm/swappiness ] || fail "Not permitted"
    echo "$arg" > /proc/sys/vm/swappiness 2>/dev/null
    nv="$(cat /proc/sys/vm/swappiness 2>/dev/null)"
    okn "Swappiness set to $nv" "$nv" ;;

  # ---- Private DNS get / set ----
  dns_get)
    mode="$(settings get global private_dns_mode 2>/dev/null)"; [ -z "$mode" ] && mode="—"
    host="$(settings get global private_dns_specifier 2>/dev/null)"; { [ -z "$host" ] || [ "$host" = "null" ]; } && host="—"
    printf '{"ok":true,"mode":%s,"host":%s}\n' "$(jstr "$mode")" "$(jstr "$host")" ;;
  dns_set)
    case "$arg" in
      off)  settings put global private_dns_mode off >/dev/null 2>&1 && ok "Private DNS turned off" || fail "Could not change DNS" ;;
      auto) settings put global private_dns_mode opportunistic >/dev/null 2>&1 && ok "Private DNS set to Automatic" || fail "Could not change DNS" ;;
      *)
        host="$arg"
        case "$host" in *[!a-zA-Z0-9.-]*) fail "Invalid hostname" ;; esac
        settings put global private_dns_mode hostname >/dev/null 2>&1
        settings put global private_dns_specifier "$host" >/dev/null 2>&1 && ok "Private DNS set to $host" || fail "Could not set DNS host" ;;
    esac ;;

  # ---- SELinux get / set (advanced) ----
  selinux_get)
    v="$(getenforce 2>/dev/null)"; [ -z "$v" ] && fail "Unavailable"
    ok "$v" ;;
  selinux_set)
    case "$arg" in
      enforcing|1) setenforce 1 2>/dev/null && ok "SELinux: Enforcing" || fail "Could not change SELinux" ;;
      permissive|0) setenforce 0 2>/dev/null && ok "SELinux: Permissive" || fail "Could not change SELinux" ;;
      *) fail "Unknown mode" ;;
    esac ;;

  # ---- Auto-clean on boot toggle (persisted) ----
  autoclean_get)
    okn "Auto-clean on boot" "$([ "$(setting_get autoclean_boot 0)" = "1" ] && echo true || echo false)" ;;
  autoclean_set)
    case "$arg" in 1|on|true) setting_set autoclean_boot 1; ok "Auto-clean on boot: ON" ;;
                   *)         setting_set autoclean_boot 0; ok "Auto-clean on boot: OFF" ;; esac ;;

  # ---- Save a diagnostic log bundle to internal storage ----
  savelog)
    ts="$(date +%Y%m%d-%H%M%S 2>/dev/null)"; [ -z "$ts" ] && ts="log"
    base="/sdcard/Sweeper-logs"; mkdir -p "$base" 2>/dev/null
    f="$base/sweeper-$ts"
    { echo "=== logcat ==="; logcat -d -v time 2>/dev/null | tail -n 4000; } > "$f.log" 2>/dev/null
    { echo "=== dmesg ==="; dmesg 2>/dev/null | tail -n 2000; } >> "$f.log" 2>/dev/null
    [ -s "$f.log" ] || fail "Could not capture logs"
    ok "Saved to $f.log" ;;

  # ---- Reboot variants ----
  reboot)
    case "$arg" in
      system|"") (sleep 1; svc power reboot 2>/dev/null || reboot) >/dev/null 2>&1 & ok "Rebooting…" ;;
      recovery)  (sleep 1; reboot recovery) >/dev/null 2>&1 & ok "Rebooting to recovery…" ;;
      bootloader)(sleep 1; reboot bootloader) >/dev/null 2>&1 & ok "Rebooting to bootloader…" ;;
      edl)       (sleep 1; reboot edl) >/dev/null 2>&1 & ok "Rebooting to EDL…" ;;
      soft)      (sleep 1; setprop ctl.restart zygote 2>/dev/null) >/dev/null 2>&1 & ok "Restarting system UI…" ;;
      *) fail "Unknown reboot target" ;;
    esac ;;

  *) fail "Unknown tool action: $act" ;;
esac
