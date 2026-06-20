#!/system/bin/sh
# Read thermal zones, CPU clusters (governor/freq) and battery temperature.
# Output: JSON { battery_temp_c, zones:[{type,temp_c}], hottest:{type,temp_c},
#                clusters:[{cpu,governor,cur_mhz,max_mhz}] }
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

batt_c="$(norm_batt_c "$(cat /sys/class/power_supply/battery/temp 2>/dev/null)")"

# Thermal zones
zones=""; first=1; hottest_type=""; hottest_c="null"; hottest_val=-100000
for z in /sys/class/thermal/thermal_zone*; do
  [ -d "$z" ] || continue
  ty="$(cat "$z/type" 2>/dev/null)"
  tv="$(cat "$z/temp" 2>/dev/null)"
  case "$tv" in ''|*[!0-9-]*) continue ;; esac
  c="$(norm_zone_c "$tv")"
  [ -z "$ty" ] && ty="zone-$(basename "$z")"
  if [ "$first" -eq 1 ]; then first=0; else zones="$zones,"; fi
  zones="$zones{\"type\":$(jstr "$ty"),\"temp_c\":$c}"
  ci="$(awk -v c="$c" 'BEGIN{printf "%d", c*10}')"
  if [ "$ci" -gt "$hottest_val" ] 2>/dev/null; then hottest_val="$ci"; hottest_type="$ty"; hottest_c="$c"; fi
done

# CPU clusters: one representative cpu per distinct max-freq policy.
clusters=""; cfirst=1; seen=""
for p in /sys/devices/system/cpu/cpufreq/policy*; do
  [ -d "$p" ] || continue
  cpu="$(cat "$p/affected_cpus" 2>/dev/null | awk '{print $1; exit}')"
  [ -z "$cpu" ] && cpu="$(basename "$p" | sed 's/policy//')"
  gov="$(cat "$p/scaling_governor" 2>/dev/null)"; [ -z "$gov" ] && gov="?"
  cur="$(cat "$p/scaling_cur_freq" 2>/dev/null)"; case "$cur" in ''|*[!0-9]*) cur=0 ;; esac
  max="$(cat "$p/cpuinfo_max_freq" 2>/dev/null)"; case "$max" in ''|*[!0-9]*) max=0 ;; esac
  curm=$((cur/1000)); maxm=$((max/1000))
  if [ "$cfirst" -eq 1 ]; then cfirst=0; else clusters="$clusters,"; fi
  clusters="$clusters{\"cpu\":$(jstr "cpu$cpu"),\"governor\":$(jstr "$gov"),\"cur_mhz\":$curm,\"max_mhz\":$maxm}"
done

hottest_json="null"
[ -n "$hottest_type" ] && hottest_json="{\"type\":$(jstr "$hottest_type"),\"temp_c\":$hottest_c}"

printf '{"battery_temp_c":%s,"zones":[%s],"hottest":%s,"clusters":[%s]}\n' \
  "$batt_c" "$zones" "$hottest_json" "$clusters"
