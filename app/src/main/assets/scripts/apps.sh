#!/system/bin/sh
# Identify the heaviest processes by CPU and by memory (PSS).
# Output: JSON { cpu:[{name,pkg,pct,stoppable}], mem:[{name,pkg,pss_kb,stoppable}] }
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
NL='
'

stoppable() {
  case "$1" in *" "*|*/*) echo 0; return ;; esac
  case "$1" in *.*) echo 1 ;; *) echo 0 ;; esac
}
pkgof() {
  case "$1" in *" "*|*/*) printf '' ; return ;; esac
  case "$1" in *.*) printf '%s' "$1" ;; *) printf '' ;; esac
}

# ---- Top CPU consumers (dumpsys cpuinfo) ----
cpu_rows="$(dumpsys cpuinfo 2>/dev/null | awk '
  match($0, /^[[:space:]]*[0-9.]+% [0-9]+\//) {
    line=$0; sub(/^[[:space:]]+/,"",line)
    pct=line; sub(/%.*/,"",pct)
    rest=line; sub(/^[0-9.]+% [0-9]+\//,"",rest)
    name=rest; sub(/:.*/,"",name)
    if (name!="") print pct"|"name
  }
' | sort -t'|' -k1 -rn | head -n 12)"

cj=""; first=1; oldIFS="$IFS"; IFS="$NL"
for row in $cpu_rows; do
  [ -z "$row" ] && continue
  pct="${row%%|*}"; name="${row##*|}"
  case "$pct" in ''|*[!0-9.]*) pct="0" ;; esac
  st="$(stoppable "$name")"; pk="$(pkgof "$name")"
  if [ "$first" -eq 1 ]; then first=0; else cj="$cj,"; fi
  cj="$cj{\"name\":$(jstr "$name"),\"pkg\":$(jstr "$pk"),\"pct\":$pct,\"stoppable\":$st}"
done
IFS="$oldIFS"

# ---- Top memory consumers (dumpsys meminfo : Total PSS by process) ----
mem_rows="$(dumpsys meminfo 2>/dev/null | awk '
  /Total PSS by process/ {inm=1; next}
  inm && /^[[:space:]]*$/ {inm=0}
  inm {
    line=$0; sub(/^[[:space:]]+/,"",line)
    if (match(line, /^[0-9,]+K: /)) {
      kb=substr(line,1,RLENGTH-3); gsub(/[^0-9]/,"",kb)
      rest=line; sub(/^[0-9,]+K: /,"",rest)
      name=rest; sub(/ \(pid.*/,"",name)
      if (name!="" && kb!="") print kb"|"name
    }
  }
' | sort -t'|' -k1 -rn | head -n 12)"

mj=""; first=1; IFS="$NL"
for row in $mem_rows; do
  [ -z "$row" ] && continue
  kb="${row%%|*}"; name="${row##*|}"
  case "$kb" in ''|*[!0-9]*) kb="0" ;; esac
  st="$(stoppable "$name")"; pk="$(pkgof "$name")"
  if [ "$first" -eq 1 ]; then first=0; else mj="$mj,"; fi
  mj="$mj{\"name\":$(jstr "$name"),\"pkg\":$(jstr "$pk"),\"pss_kb\":$kb,\"stoppable\":$st}"
done
IFS="$oldIFS"

printf '{"cpu":[%s],"mem":[%s]}\n' "$cj" "$mj"
