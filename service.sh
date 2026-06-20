#!/system/bin/sh
# Sweeper — late_start service. Runs on every boot (after the system is up).
#   1) Re-applies the systemless hosts ad-blocker if it was enabled.
#   2) Trims app & kernel caches if "Auto-clean on boot" is enabled.
MODDIR="${0%/*}"
DATADIR="/data/adb/sweeper"
CONF="$DATADIR/settings.conf"
LOG="$DATADIR/boot.log"

# Wait until the framework is ready so pm/am/settings are usable.
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 2; done
sleep 8

mkdir -p "$DATADIR" 2>/dev/null
get() { grep "^$1=" "$CONF" 2>/dev/null | head -n1 | cut -d= -f2-; }
ts="$(date '+%Y-%m-%d %H:%M:%S' 2>/dev/null)"

# ---- 1) Re-apply ad-blocker hosts bind-mount ----
if [ "$(get adblock_enabled)" = "1" ]; then
  GEN="$DATADIR/adblock/hosts"
  if [ -s "$GEN" ]; then
    mount 2>/dev/null | grep -q " /system/etc/hosts " && umount /system/etc/hosts 2>/dev/null
    mount --bind "$GEN" /system/etc/hosts 2>/dev/null \
      && echo "[$ts] Ad-blocker hosts re-applied" >> "$LOG" 2>&1
  fi
fi

# ---- 2) Auto-clean caches on boot ----
if [ "$(get autoclean_boot)" = "1" ]; then
  {
    echo "[$ts] Sweeper auto-clean on boot starting"
    freed=0
    for d in /data/data/*/cache /data/data/*/code_cache; do
      [ -d "$d" ] || continue
      s="$(du -sk "$d" 2>/dev/null | awk '{print $1}')"
      case "$s" in ''|*[!0-9]*) s=0 ;; esac
      freed=$((freed + s))
      rm -rf "$d"/* 2>/dev/null
    done
    pm trim-caches 9999999999G >/dev/null 2>&1 || pm trim-caches 9999999999 >/dev/null 2>&1
    sync
    [ -w /proc/sys/vm/drop_caches ] && echo 3 > /proc/sys/vm/drop_caches 2>/dev/null
    echo "[$ts] Auto-clean done — approx ${freed} KB of cache reclaimed"
  } >> "$LOG" 2>&1
fi

# Keep the boot log small.
tail -n 200 "$LOG" > "$LOG.tmp" 2>/dev/null && mv "$LOG.tmp" "$LOG" 2>/dev/null
exit 0
