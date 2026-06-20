#!/system/bin/sh
# CPU governor get/set. 
# Usage: governor.sh get
#        governor.sh set <governor>
# Output: get  -> JSON {ok,available:[...],current,policies:[{policy,cpu,governor,min_mhz,max_mhz}]}
#         set  -> JSON {ok,detail}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
act="${1:-get}"; arg="$2"
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

POL0="/sys/devices/system/cpu/cpu0/cpufreq"

if [ "$act" = "get" ]; then
  avail="$(cat "$POL0/scaling_available_governors" 2>/dev/null)"
  cur="$(cat "$POL0/scaling_governor" 2>/dev/null)"; [ -z "$cur" ] && cur="unknown"
  # build available array
  aj=""; first=1
  for g in $avail; do
    if [ "$first" -eq 1 ]; then first=0; else aj="$aj,"; fi
    aj="$aj$(jstr "$g")"
  done
  # per-policy details
  pj=""; pfirst=1
  for p in /sys/devices/system/cpu/cpufreq/policy*; do
    [ -d "$p" ] || continue
    cpu="$(cat "$p/affected_cpus" 2>/dev/null | awk '{print $1; exit}')"
    [ -z "$cpu" ] && cpu="$(basename "$p" | sed 's/policy//')"
    g="$(cat "$p/scaling_governor" 2>/dev/null)"; [ -z "$g" ] && g="?"
    mn="$(cat "$p/scaling_min_freq" 2>/dev/null)"; case "$mn" in ''|*[!0-9]*) mn=0 ;; esac
    mx="$(cat "$p/scaling_max_freq" 2>/dev/null)"; case "$mx" in ''|*[!0-9]*) mx=0 ;; esac
    if [ "$pfirst" -eq 1 ]; then pfirst=0; else pj="$pj,"; fi
    pj="$pj{\"policy\":$(jstr "$(basename "$p")"),\"cpu\":$(jstr "cpu$cpu"),\"governor\":$(jstr "$g"),\"min_mhz\":$((mn/1000)),\"max_mhz\":$((mx/1000))}"
  done
  printf '{"ok":true,"available":[%s],"current":%s,"policies":[%s]}\n' "$aj" "$(jstr "$cur")" "$pj"
  exit 0
fi

if [ "$act" = "set" ]; then
  [ -z "$arg" ] && fail "No governor given"
  case "$arg" in *[!a-zA-Z0-9_-]*) fail "Invalid governor name" ;; esac
  # validate against available list
  avail="$(cat "$POL0/scaling_available_governors" 2>/dev/null)"
  ok=0; for g in $avail; do [ "$g" = "$arg" ] && ok=1; done
  [ "$ok" -eq 1 ] || fail "Governor '$arg' not available on this kernel"
  applied=0
  for p in /sys/devices/system/cpu/cpufreq/policy*/scaling_governor \
           /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor; do
    [ -w "$p" ] || continue
    echo "$arg" > "$p" 2>/dev/null && applied=$((applied+1))
  done
  [ "$applied" -gt 0 ] || fail "Could not write governor (permission?)"
  printf '{"ok":true,"detail":%s}\n' "$(jstr "Governor set to $arg on $applied policy/policies")"
  exit 0
fi

fail "Unknown action"
