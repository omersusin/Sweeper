#!/system/bin/sh
# Live process monitor (btop-style) + safe kill.
# Usage:
#   processes.sh list            -> JSON {ok,cpu_pct,mem_used_pct,procs:[{pid,user,name,cpu,mem,rss_kb}]}
#   processes.sh kill <pid>      -> SIGTERM (graceful)
#   processes.sh force <pid>     -> SIGKILL
# Output: JSON
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

act="${1:-list}"; arg="$2"
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

# ---- kill / force ----
case "$act" in
  kill|force)
    case "$arg" in ''|*[!0-9]*) fail "Invalid PID" ;; esac
    [ "$arg" -le 2 ] && fail "Refusing to signal kernel PID $arg"
    nm="$(cat /proc/$arg/comm 2>/dev/null)"
    case "$nm" in
      init|zygote|zygote64|system_server|servicemanager|surfaceflinger|vold|logd|netd|ueventd)
        fail "Refusing to kill critical process: $nm" ;;
    esac
    sig=15; [ "$act" = "force" ] && sig=9
    if kill -"$sig" "$arg" 2>/dev/null; then
      printf '{"ok":true,"detail":%s}\n' "$(jstr "Sent signal to $nm (PID $arg)")"
    else
      fail "Could not signal PID $arg"
    fi
    exit 0 ;;
esac

# ---- list ----
# Overall CPU usage from two /proc/stat samples.
read_cpu() { awk '/^cpu /{t=0;for(i=2;i<=NF;i++)t+=$i; print t" "($5+0)}' /proc/stat 2>/dev/null; }
s1="$(read_cpu)"; t1="${s1% *}"; i1="${s1#* }"
sleep 1
s2="$(read_cpu)"; t2="${s2% *}"; i2="${s2#* }"
cpu_pct="$(awk -v t1="$t1" -v t2="$t2" -v i1="$i1" -v i2="$i2" 'BEGIN{
  dt=t2-t1; di=i2-i1; if(dt<=0){print "null";exit}
  p=(1-di/dt)*100; if(p<0)p=0; if(p>100)p=100; printf "%.0f",p}')"

# Memory usage %.
mem_used_pct="$(awk '/^MemTotal:/{tot=$2}/^MemAvailable:/{av=$2}END{if(tot>0)printf "%.0f",(tot-av)/tot*100; else print "null"}' /proc/meminfo 2>/dev/null)"

# Per-process: PID, USER, RSS(kb), %CPU, NAME via toybox ps. Sort by CPU desc, top 80.
rows="$(ps -A -o PID,USER,RSS,%CPU,NAME 2>/dev/null | sed 1d | sort -k4 -rn | head -n 80)"
[ -z "$rows" ] && rows="$(ps -A -o PID,USER,RSS,NAME 2>/dev/null | sed 1d | head -n 80)"

first=1; out=""; oldIFS="$IFS"; IFS='
'
if [ -n "$rows" ]; then
  for line in $rows; do
    set -- $line
    pid="$1"; user="$2"; rss="$3"; cpu="$4"; shift 4 2>/dev/null
    name="$*"
    case "$cpu" in ''|*[!0-9.]*) name="$cpu $name"; cpu="0" ;; esac
    case "$rss" in ''|*[!0-9]*) rss=0 ;; esac
    case "$pid" in ''|*[!0-9]*) continue ;; esac
    [ -z "$name" ] && name="$user"
    [ "$first" -eq 1 ] && first=0 || out="$out,"
    out="$out{\"pid\":$pid,\"user\":$(jstr "$user"),\"rss_kb\":$rss,\"cpu\":$(jnum "$cpu"),\"name\":$(jstr "$name")}"
  done
else
  # Fallback: read straight from /proc (RSS from statm, name from comm). No CPU%.
  pgsz="$(getconf PAGESIZE 2>/dev/null)"; case "$pgsz" in ''|*[!0-9]*) pgsz=4096 ;; esac
  for d in /proc/[0-9]*; do
    pid="${d#/proc/}"
    nm="$(cat "$d/comm" 2>/dev/null)"; [ -z "$nm" ] && continue
    pages="$(awk '{print $2; exit}' "$d/statm" 2>/dev/null)"; case "$pages" in ''|*[!0-9]*) pages=0 ;; esac
    rss=$(( pages * pgsz / 1024 ))
    [ "$first" -eq 1 ] && first=0 || out="$out,"
    out="$out{\"pid\":$pid,\"user\":\"\",\"rss_kb\":$rss,\"cpu\":0,\"name\":$(jstr "$nm")}"
  done
fi
IFS="$oldIFS"

printf '{"ok":true,"cpu_pct":%s,"mem_used_pct":%s,"procs":[%s]}\n' "$(jnum "$cpu_pct")" "$(jnum "$mem_used_pct")" "$out"
