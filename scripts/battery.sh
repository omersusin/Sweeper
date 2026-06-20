#!/system/bin/sh
# Analyze battery drainers, wakeups, held wakelocks and rich battery info.
# Output: JSON {
#   power:[{name,pkg,uid,mah,stoppable}],
#   wakelocks:[{name,pkg,uid,count,stoppable}],
#   held:[{type,tag,uid}],
#   info:{level,status,health,health_pct,plugged,mv,ma,temp_c,tech,cycles,
#         charge_full,charge_full_design,uah,screen_on_s,screen_off_s} }
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
build_uidmap
NL='
'

# Set of system packages, used to flag drainers that are system apps so the
# UI can offer Freeze / Nuke straight from the battery screen.
SYS_SET="$(pm list packages -s 2>/dev/null | sed 's/^package://')"
is_sys() { [ -n "$1" ] && printf '%s\n' "$SYS_SET" | grep -qx "$1"; }

# A name is force-stoppable only if it looks like a real package id.
stoppable() {
  case "$1" in *" "*|*/*) echo 0; return ;; esac
  case "$1" in *.*) echo 1 ;; *) echo 0 ;; esac
}
# Echo pkg field if it's a real package id, else empty string.
pkgof() {
  case "$1" in *" "*|*/*) printf '' ; return ;; esac
  case "$1" in *.*) printf '%s' "$1" ;; *) printf '' ;; esac
}

# Pull the most complete stats we can. --charged is most accurate but is empty
# right after a full charge; fall back to the running buffer if needed.
BS="$(dumpsys batterystats --charged 2>/dev/null)"
printf '%s\n' "$BS" | grep -q 'Estimated power use' || BS="$(dumpsys batterystats 2>/dev/null)"

# ---- Estimated power use (mAh) : top 16 ----
# Strategy 1: the "Estimated power use (mAh)" block (preferred, real mAh).
power_rows="$(printf '%s\n' "$BS" | awk '
  /Estimated power use/ {inpow=1; next}
  inpow && /^[[:space:]]*$/ {inpow=0}
  inpow {
    line=$0; sub(/^[[:space:]]+/,"",line)
    if (line ~ /^Uid (u[0-9a-z]+|[0-9]+):/) {
      split(line, a, ":"); uid=a[1]; sub(/^Uid /,"",uid)
      rest=a[2]; sub(/^[[:space:]]+/,"",rest); split(rest, b, " ")
      print uid"|"b[1]"|mah"
    }
  }
' | sort -t'|' -k2 -rn | head -n 16)"

# Strategy 2 (fallback): if no mAh block exists (some OEMs / right after a full
# charge), rank UIDs by total CPU time in ms parsed from the per-UID summary.
# Reported as a relative score so the UI can still surface the worst offenders.
# POSIX / toybox-awk safe: uses RSTART/RLENGTH + substr, no gawk array capture.
if [ -z "$power_rows" ]; then
  power_rows="$(printf '%s\n' "$BS" | awk '
    {
      line=$0; sub(/^[[:space:]]+/,"",line)
      # find a leading uid token: u<digits>a<digits> or a bare numeric uid
      uid=""
      if (match(line, /^u[0-9]+a[0-9]+/)) uid=substr(line,RSTART,RLENGTH)
      else if (match(line, /^[0-9]+:/))  { uid=substr(line,RSTART,RLENGTH); sub(/:/,"",uid) }
      if (uid=="") next
      # find a cpu time expressed in ms, e.g. "cpu=12345ms" or "Cpu time: 999ms"
      ms=0
      if (match(line, /[Cc]pu[^0-9]*[0-9]+ms/)) {
        seg=substr(line,RSTART,RLENGTH); gsub(/[^0-9]/,"",seg); ms=seg+0
      }
      if (ms>0) print uid"|"ms"|ms"
    }
  ' | awk -F"|" '{a[$1]+=$2} END{for(k in a) print k"|"a[k]"|ms"}' \
    | sort -t"|" -k2 -rn | head -n 16)"
fi

# Strategy 3 (live snapshot): if batterystats exposes nothing (common on heavily
# customised ROMs and right after charging), fall back to a *live* CPU snapshot
# from `dumpsys cpuinfo`. This guarantees the Drainers screen always answers the
# core question — "what is burning CPU / battery right now?" — including system
# apps the user may want to freeze or nuke.
if [ -z "$power_rows" ]; then
  power_rows="$(dumpsys cpuinfo 2>/dev/null | awk '
    {
      line=$0
      # leading "12.3% 1234/com.foo.bar: ..." or "12% 1234/system_server: ..."
      if (match(line, /^[[:space:]]*[0-9.]+%[[:space:]]+[0-9]+\//)) {
        pct=line; sub(/%.*/,"",pct); gsub(/[^0-9.]/,"",pct)
        rest=line; sub(/^[^\/]*\//,"",rest); sub(/:.*/,"",rest)
        # keep only real package-looking names (contain a dot)
        if (rest ~ /\./) { printf "%s|%d|pct\n", rest, (pct*100) }
      }
    }
  ' | awk -F'|' '{a[$1]+=$2} END{for(k in a) print k"|"a[k]"|pct"}' \
    | sort -t'|' -k2 -rn | head -n 16)"
fi

pj=""; first=1; oldIFS="$IFS"; IFS="$NL"
for row in $power_rows; do
  [ -z "$row" ] && continue
  uid="${row%%|*}"; rest="${row#*|}"; val="${rest%%|*}"; kind="${rest##*|}"
  case "$val" in ''|*[!0-9.]*) val="0" ;; esac
  # Strategy 3 emits a package name directly in the first field; use it verbatim.
  case "$uid" in
    *.*) nm="$uid" ;;
    *)   nm="$(uid2name "$uid")" ;;
  esac
  st="$(stoppable "$nm")"; pk="$(pkgof "$nm")"
  sysf=false; is_sys "$pk" && sysf=true
  # When the value is real mAh keep it; otherwise expose it as a relative score.
  if [ "$kind" = "mah" ]; then mfield="\"mah\":$val,\"unit\":\"mAh\""
  elif [ "$kind" = "pct" ]; then mfield="\"mah\":null,\"score\":$val,\"unit\":\"cpu-pct\""
  else mfield="\"mah\":null,\"score\":$val,\"unit\":\"cpu-ms\""; fi
  if [ "$first" -eq 1 ]; then first=0; else pj="$pj,"; fi
  pj="$pj{\"name\":$(jstr "$nm"),\"pkg\":$(jstr "$pk"),\"uid\":$(jstr "$uid"),$mfield,\"system\":$sysf,\"stoppable\":$st}"
done
IFS="$oldIFS"

# ---- Partial wakelocks acquired over time, grouped per uid : top 12 ----
wl_rows="$(printf '%s\n' "$BS" | awk '
  /All partial wake locks/ {inwl=1; next}
  inwl && /^[[:space:]]*$/ {inwl=0}
  inwl {
    line=$0; sub(/^[[:space:]]+/,"",line)
    if (match(line, /Wake lock (u[0-9a-z]+|[0-9]+)/)) {
      uid=substr(line, RSTART+10, RLENGTH-10); cnt=0
      if (match(line, /\([0-9]+ times\)/)) { c=substr(line,RSTART+1,RLENGTH-8); gsub(/[^0-9]/,"",c); cnt=c }
      print uid"|"cnt
    }
  }
' | awk -F'|' '{a[$1]+=$2} END{for(k in a) print k"|"a[k]}' | sort -t'|' -k2 -rn | head -n 12)"

wj=""; first=1; IFS="$NL"
for row in $wl_rows; do
  [ -z "$row" ] && continue
  uid="${row%%|*}"; cnt="${row##*|}"
  case "$cnt" in ''|*[!0-9]*) cnt="0" ;; esac
  nm="$(uid2name "$uid")"; st="$(stoppable "$nm")"; pk="$(pkgof "$nm")"
  sysf=false; is_sys "$pk" && sysf=true
  if [ "$first" -eq 1 ]; then first=0; else wj="$wj,"; fi
  wj="$wj{\"name\":$(jstr "$nm"),\"pkg\":$(jstr "$pk"),\"uid\":$(jstr "$uid"),\"count\":$cnt,\"system\":$sysf,\"stoppable\":$st}"
done
IFS="$oldIFS"

# ---- Currently held wakelocks (dumpsys power) ----
held_rows="$(dumpsys power 2>/dev/null | awk '
  /Wake Locks: size=/{inwl=1; next}
  inwl && /^[[:space:]]*$/{inwl=0}
  inwl && /WAKE_LOCK/ {
    t=$1; tag=""; uid=""
    if (match($0, /'\''[^'\'']+'\''/)) tag=substr($0,RSTART+1,RLENGTH-2)
    if (match($0, /uid=[0-9]+/)) uid=substr($0,RSTART+4,RLENGTH-4)
    gsub(/\\/,"",tag); gsub(/\|/,"-",tag)
    print t"|"tag"|"uid
  }
')"

hj=""; first=1; IFS="$NL"
for row in $held_rows; do
  [ -z "$row" ] && continue
  t="${row%%|*}"; rest="${row#*|}"; tag="${rest%%|*}"; uid="${rest##*|}"
  if [ "$first" -eq 1 ]; then first=0; else hj="$hj,"; fi
  hj="$hj{\"type\":$(jstr "$t"),\"tag\":$(jstr "$tag"),\"uid\":$(jstr "$uid")}"
done
IFS="$oldIFS"

# ---- Rich battery info ----
lvl="$(batt_read capacity)"; case "$lvl" in ''|*[!0-9]*) lvl="null" ;; esac
status="$(batt_read status)"; [ -z "$status" ] && status="Unknown"
health="$(batt_read health)"; [ -z "$health" ] && health="Unknown"
tech="$(batt_read technology)"; [ -z "$tech" ] && tech="—"
temp_c="$(norm_batt_c "$(batt_read temp)")"

vraw="$(batt_read voltage_now voltage_avg)"; mv="null"
case "$vraw" in ''|*[!0-9-]*) ;; *) mv="$(awk -v v="$vraw" 'BEGIN{ if(v>100000) printf "%d", v/1000; else printf "%d", v }')" ;; esac
craw="$(batt_read current_now)"; ma="null"
case "$craw" in ''|*[!0-9-]*) ;; *) ma="$(awk -v v="$vraw" -v c="$craw" 'BEGIN{ a=c; if(a<0)a=-a; if(a>100000) printf "%d", c/1000; else printf "%d", c }')" ;; esac

plugged="$(dumpsys battery 2>/dev/null | awk -F': ' '/AC powered/{ac=$2} /USB powered/{usb=$2} /Wireless powered/{w=$2} END{ if(ac=="true")print "AC"; else if(usb=="true")print "USB"; else if(w=="true")print "Wireless"; else print "Unplugged"}')"
[ -z "$plugged" ] && plugged="Unknown"

cycles="$(batt_read cycle_count)"; case "$cycles" in ''|*[!0-9]*) cycles="null" ;; esac
cfull="$(batt_read charge_full)"; case "$cfull" in ''|*[!0-9]*) cfull="null" ;; esac
cfulld="$(batt_read charge_full_design)"; case "$cfulld" in ''|*[!0-9]*) cfulld="null" ;; esac
uah="$(batt_read charge_counter)"; case "$uah" in ''|*[!0-9]*) uah="null" ;; esac
# health percentage from charge_full / charge_full_design
hpct="null"
if [ "$cfull" != "null" ] && [ "$cfulld" != "null" ] && [ "$cfulld" -gt 0 ] 2>/dev/null; then
  hpct="$(awk -v a="$cfull" -v b="$cfulld" 'BEGIN{p=a*100/b; if(p>100)p=100; printf "%d", p}')"
fi

# screen on/off time (ms->s) from batterystats
son="$(printf '%s\n' "$BS" | awk '/Screen on:/{for(i=1;i<=NF;i++) if($i=="on:"){print $(i+1); exit}}')"
son_s="null"
# fall back: leave null if not parseable cleanly (varies a lot per device)

rm -f "$UIDMAP" 2>/dev/null
printf '{"power":[%s],"wakelocks":[%s],"held":[%s],"info":{"level":%s,"status":%s,"health":%s,"health_pct":%s,"plugged":%s,"mv":%s,"ma":%s,"temp_c":%s,"tech":%s,"cycles":%s,"charge_full":%s,"charge_full_design":%s,"uah":%s}}\n' \
  "$pj" "$wj" "$hj" "$lvl" "$(jstr "$status")" "$(jstr "$health")" "$hpct" "$(jstr "$plugged")" "$mv" "$ma" "$temp_c" "$(jstr "$tech")" "$cycles" "$cfull" "$cfulld" "$uah"
