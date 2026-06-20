#!/system/bin/sh
# Fast device-health summary for the Home dashboard (no slow 'du' scans).
# Output: a single JSON object incl. a computed 0-100 health score.
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

# Battery temp + level + status + voltage + current
batt_c="$(norm_batt_c "$(batt_read temp)")"
batt_lvl="$(batt_read capacity)"; case "$batt_lvl" in ''|*[!0-9]*) batt_lvl="null" ;; esac
batt_status="$(batt_read status)"; [ -z "$batt_status" ] && batt_status="Unknown"
# voltage in uV or mV -> mV
vraw="$(batt_read voltage_now voltage_avg)"
volt_mv="null"
case "$vraw" in
  ''|*[!0-9-]*) ;;
  *) volt_mv="$(awk -v v="$vraw" 'BEGIN{ if(v>100000) printf "%d", v/1000; else printf "%d", v }')" ;;
esac
# current in uA -> mA (sign varies by vendor)
craw="$(batt_read current_now)"
cur_ma="null"
case "$craw" in
  ''|*[!0-9-]*) ;;
  *) cur_ma="$(awk -v v="$craw" 'BEGIN{ a=v; if(a<0)a=-a; if(a>100000) printf "%d", v/1000; else printf "%d", v }')" ;;
esac

# Hottest thermal zone (normalized)
hot="-100000"
for z in /sys/class/thermal/thermal_zone*/temp; do
  v="$(cat "$z" 2>/dev/null)"; case "$v" in ''|*[!0-9-]*) continue ;; esac
  [ "$v" -gt "$hot" ] 2>/dev/null && hot="$v"
done
hot_c="null"; [ "$hot" != "-100000" ] && hot_c="$(norm_zone_c "$hot")"

# Memory (kB from /proc/meminfo)
mt="$(awk '/^MemTotal:/{print $2; exit}' /proc/meminfo 2>/dev/null)"
ma="$(awk '/^MemAvailable:/{print $2; exit}' /proc/meminfo 2>/dev/null)"
case "$mt" in ''|*[!0-9]*) mt=0 ;; esac
case "$ma" in ''|*[!0-9]*) ma=0 ;; esac
mem_used_pct="null"
[ "$mt" -gt 0 ] && mem_used_pct="$(awk -v t="$mt" -v a="$ma" 'BEGIN{printf "%d", (t-a)*100/t}')"

# Storage on /data (kB)
ddf="$(df -k /data 2>/dev/null | awk 'NR==2{print $4; exit}')"
ddt="$(df -k /data 2>/dev/null | awk 'NR==2{print $2; exit}')"
case "$ddf" in ''|*[!0-9]*) ddf=0 ;; esac
case "$ddt" in ''|*[!0-9]*) ddt=0 ;; esac
data_used_pct="null"
[ "$ddt" -gt 0 ] && data_used_pct="$(awk -v t="$ddt" -v f="$ddf" 'BEGIN{printf "%d", (t-f)*100/t}')"

# Dead modules (disabled / pending-removal / stale staging)
dead=0
for m in /data/adb/modules/*; do
  [ -d "$m" ] || continue
  { [ -f "$m/disable" ] || [ -f "$m/remove" ]; } && dead=$((dead+1))
done
for m in /data/adb/modules_update/*; do [ -d "$m" ] && dead=$((dead+1)); done

# Orphan app-data dirs (light count, no sizing)
load_pkgs
orph=0
for d in /data/data/*; do
  [ -d "$d" ] || continue
  n="$(basename "$d")"
  case "$n" in *.*) ;; *) continue ;; esac
  printf '%s\n' "$PKG_CACHE" | grep -qx "$n" || orph=$((orph+1))
done

# Currently held wakelocks
held="$(dumpsys power 2>/dev/null | awk '/Wake Locks: size=/{n=$0; sub(/.*size=/,"",n); sub(/[^0-9].*/,"",n); print n; exit}')"
case "$held" in ''|*[!0-9]*) held=0 ;; esac

# Uptime (seconds) + load average
up="$(cut -d' ' -f1 /proc/uptime 2>/dev/null)"; up="${up%%.*}"; case "$up" in ''|*[!0-9]*) up=0 ;; esac
load1="$(cut -d' ' -f1 /proc/loadavg 2>/dev/null)"; case "$load1" in ''|*[!0-9.]*) load1="null" ;; esac

# CPU governor + root impl + android version + model
gov="$(cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null)"; [ -z "$gov" ] && gov="unknown"
impl="$(root_impl)"
av="$(getprop ro.build.version.release 2>/dev/null)"; [ -z "$av" ] && av="?"
model="$(getprop ro.product.model 2>/dev/null)"; [ -z "$model" ] && model="Android device"
brand="$(getprop ro.product.brand 2>/dev/null)"

# ---- Health score (0-100) -------------------------------------------------
score=100
# temperature penalty
[ "$batt_c" != "null" ] && score="$(awk -v s="$score" -v t="$batt_c" 'BEGIN{ if(t>=45)s-=25; else if(t>=40)s-=12; else if(t>=37)s-=5; printf "%d", s}')"
[ "$hot_c" != "null" ] && score="$(awk -v s="$score" -v t="$hot_c" 'BEGIN{ if(t>=75)s-=15; else if(t>=60)s-=7; printf "%d", s}')"
# memory penalty
[ "$mem_used_pct" != "null" ] && score="$(awk -v s="$score" -v p="$mem_used_pct" 'BEGIN{ if(p>=92)s-=15; else if(p>=82)s-=7; printf "%d", s}')"
# storage penalty
[ "$data_used_pct" != "null" ] && score="$(awk -v s="$score" -v p="$data_used_pct" 'BEGIN{ if(p>=95)s-=12; else if(p>=88)s-=5; printf "%d", s}')"
# clutter penalties
[ "$dead" -gt 0 ] && score=$((score - (dead>5?10:dead*2)))
[ "$orph" -gt 0 ] && score=$((score - (orph>10?10:orph)))
[ "$held" -gt 8 ] && score=$((score - 8))
[ "$score" -lt 0 ] && score=0
[ "$score" -gt 100 ] && score=100

printf '{"battery_temp_c":%s,"battery_level":%s,"battery_status":%s,"battery_mv":%s,"battery_ma":%s,"hottest_zone_c":%s,"mem_total_kb":%s,"mem_avail_kb":%s,"mem_used_pct":%s,"data_free_kb":%s,"data_total_kb":%s,"data_used_pct":%s,"dead_modules":%s,"orphans":%s,"held_wakelocks":%s,"uptime":%s,"load1":%s,"governor":%s,"root_impl":%s,"android":%s,"model":%s,"brand":%s,"health_score":%s}\n' \
  "$batt_c" "$batt_lvl" "$(jstr "$batt_status")" "$volt_mv" "$cur_ma" "$hot_c" "$mt" "$ma" "$mem_used_pct" "$ddf" "$ddt" "$data_used_pct" \
  "$dead" "$orph" "$held" "$up" "$load1" "$(jstr "$gov")" "$(jstr "$impl")" "$(jstr "$av")" "$(jstr "$model")" "$(jstr "$brand")" "$score"
