#!/system/bin/sh
# Live performance & FPS monitor snapshot.
# Reports display refresh rate, per-core CPU frequency/governor, GPU
# frequency/load, memory, and foreground-app frame jank (gfxinfo).
# Usage: perf.sh snapshot
# Output: JSON
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

# ---- Display refresh rate ----
hz=""
hz="$(dumpsys SurfaceFlinger 2>/dev/null | sed -n 's/.*refresh-rate *: *\([0-9.]*\).*/\1/p' | head -n1)"
[ -z "$hz" ] && hz="$(dumpsys display 2>/dev/null | sed -n 's/.*fps=\([0-9.]*\).*/\1/p' | head -n1)"
[ -z "$hz" ] && hz="$(dumpsys display 2>/dev/null | sed -n 's/.*renderFrameRate=\([0-9.]*\).*/\1/p' | head -n1)"

# ---- Supported refresh modes ----
modes="$(dumpsys display 2>/dev/null | grep -oE 'fps=[0-9.]+' | sed 's/fps=//' | sort -un | tr '\n' ' ')"

# ---- CPU per-core ----
gov="$(cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null)"
first=1; cores=""
for c in /sys/devices/system/cpu/cpu[0-9]*; do
  [ -d "$c/cpufreq" ] || continue
  n="${c##*cpu}"
  cur="$(cat "$c/cpufreq/scaling_cur_freq" 2>/dev/null)"
  mx="$(cat "$c/cpufreq/cpuinfo_max_freq" 2>/dev/null)"
  online=1; [ -f "$c/online" ] && online="$(cat "$c/online" 2>/dev/null)"
  case "$cur" in ''|*[!0-9]*) cur=0 ;; esac
  case "$mx" in ''|*[!0-9]*) mx=0 ;; esac
  [ "$first" -eq 1 ] && first=0 || cores="$cores,"
  cores="$cores{\"core\":$n,\"cur_mhz\":$((cur/1000)),\"max_mhz\":$((mx/1000)),\"online\":$([ "$online" = 1 ] && echo true || echo false)}"
done

# ---- GPU (best effort across vendors) ----
gpu_mhz="null"; gpu_load="null"; gpu_gov=""
for base in /sys/class/kgsl/kgsl-3d0 /sys/class/kgsl/kgsl-3d0/devfreq/*gpu* /sys/devices/platform/*.gpu/devfreq/*gpu* /sys/kernel/gpu; do
  [ -d "$base" ] || continue
  gc="$(cat "$base/gpuclk" 2>/dev/null || cat "$base/cur_freq" 2>/dev/null || cat "$base/gpu_clock" 2>/dev/null)"
  case "$gc" in
    ''|*[!0-9]*) : ;;
    *) if [ "$gc" -gt 100000000 ] 2>/dev/null; then gpu_mhz=$((gc/1000000)); elif [ "$gc" -gt 100000 ] 2>/dev/null; then gpu_mhz=$((gc/1000000)); else gpu_mhz="$gc"; fi ;;
  esac
  gl="$(cat "$base/gpu_busy_percentage" 2>/dev/null || cat "$base/gpubusy" 2>/dev/null | awk '{if($2>0)printf "%.0f",$1/$2*100}')"
  case "$gl" in *%*) gl="${gl%\%}" ;; esac
  case "$gl" in ''|*[!0-9]*) : ;; *) gpu_load="$gl" ;; esac
  gg="$(cat "$base/governor" 2>/dev/null)"; [ -n "$gg" ] && gpu_gov="$gg"
  [ "$gpu_mhz" != "null" ] && break
done

# ---- Memory ----
mem_used_pct="$(awk '/^MemTotal:/{t=$2}/^MemAvailable:/{a=$2}END{if(t>0)printf "%.0f",(t-a)/t*100; else print "null"}' /proc/meminfo 2>/dev/null)"

# ---- Load average ----
load1="$(awk '{print $1}' /proc/loadavg 2>/dev/null)"

# ---- Foreground app + frame jank ----
fg="$(dumpsys activity activities 2>/dev/null | sed -n 's/.*ResumedActivity.* \([a-zA-Z0-9_.]*\)\/.*/\1/p' | head -n1)"
[ -z "$fg" ] && fg="$(dumpsys window 2>/dev/null | sed -n 's/.*mCurrentFocus=.* \([a-zA-Z0-9_.]*\)\/.*/\1/p' | head -n1)"
total_frames="null"; janky="null"; janky_pct="null"
if [ -n "$fg" ]; then
  G="$(dumpsys gfxinfo "$fg" 2>/dev/null)"
  total_frames="$(printf '%s\n' "$G" | sed -n 's/.*Total frames rendered: \([0-9]*\).*/\1/p' | head -n1)"
  janky="$(printf '%s\n' "$G" | sed -n 's/.*Janky frames: \([0-9]*\) .*/\1/p' | head -n1)"
  jp="$(printf '%s\n' "$G" | sed -n 's/.*Janky frames: [0-9]* (\([0-9.]*\)%).*/\1/p' | head -n1)"
  case "$total_frames" in ''|*[!0-9]*) total_frames="null" ;; esac
  case "$janky" in ''|*[!0-9]*) janky="null" ;; esac
  case "$jp" in ''|*[!0-9.]*) janky_pct="null" ;; *) janky_pct="$jp" ;; esac
fi

printf '{"ok":true,"hz":%s,"modes":%s,"cpu_gov":%s,"cores":[%s],"gpu_mhz":%s,"gpu_load":%s,"gpu_gov":%s,"mem_used_pct":%s,"load1":%s,"fg_app":%s,"frames":%s,"janky":%s,"janky_pct":%s}\n' \
  "$(jnum "$hz")" "$(jstr "$(echo "$modes" | sed 's/ *$//')")" "$(jstr "${gov:-—}")" "$cores" \
  "$(jnum "$gpu_mhz")" "$(jnum "$gpu_load")" "$(jstr "${gpu_gov:-—}")" "$(jnum "$mem_used_pct")" "$(jnum "$load1")" \
  "$(jstr "${fg:-—}")" "$(jnum "$total_frames")" "$(jnum "$janky")" "$(jnum "$janky_pct")"
