#!/system/bin/sh
# Sweeper — shared helpers. POSIX sh / toybox safe. No bashisms.
# Sourced by every backend script. Provides JSON escaping, sizing,
# temperature normalization, a cached UID->package map, settings I/O
# and small utilities.

MODID="sweeper"
MODDIR="/data/adb/modules/$MODID"
DATADIR="/data/adb/sweeper"
CONF="$DATADIR/settings.conf"
mkdir -p "$DATADIR" 2>/dev/null

# ---- JSON helpers ---------------------------------------------------------

# Escape a string so it is safe inside a JSON double-quoted value.
json_escape() {
  printf '%s' "$1" | sed \
    -e 's/\\/\\\\/g' \
    -e 's/"/\\"/g' \
    -e 's/\t/\\t/g' \
    | tr -d '\r\n'
}

# Quote a value as a JSON string ("...").
jstr() { printf '"%s"' "$(json_escape "$1")"; }

# Multiline-safe JSON string: preserves newlines as \n (for terminal/log output).
jstr_ml() {
  printf '"'
  printf '%s' "$1" | sed \
    -e 's/\\/\\\\/g' \
    -e 's/"/\\"/g' \
    -e 's/\t/\\t/g' \
    -e 's/\r//g' \
    | awk 'BEGIN{ORS=""} {if(NR>1)printf "\\n"; printf "%s",$0}'
  printf '"'
}

# Emit a JSON number, or null when empty / non-numeric.
jnum() {
  case "$1" in
    ''|*[!0-9.-]*) printf 'null' ;;
    *) printf '%s' "$1" ;;
  esac
}

# Emit a JSON boolean from 1/0/true/false.
jbool() { case "$1" in 1|true|yes) printf 'true' ;; *) printf 'false' ;; esac; }

# ---- Settings (key=value file at $CONF) -----------------------------------

setting_get() {
  k="$1"; def="$2"
  v="$(grep "^$k=" "$CONF" 2>/dev/null | head -n1 | cut -d= -f2-)"
  [ -z "$v" ] && v="$def"
  printf '%s' "$v"
}

setting_set() {
  k="$1"; v="$2"
  mkdir -p "$DATADIR" 2>/dev/null
  [ -f "$CONF" ] || : > "$CONF"
  if grep -q "^$k=" "$CONF" 2>/dev/null; then
    # in-place replace using a temp file (sed -i not always available)
    grep -v "^$k=" "$CONF" > "$CONF.tmp" 2>/dev/null
    printf '%s=%s\n' "$k" "$v" >> "$CONF.tmp"
    mv "$CONF.tmp" "$CONF" 2>/dev/null
  else
    printf '%s=%s\n' "$k" "$v" >> "$CONF"
  fi
}

# ---- Sizing ---------------------------------------------------------------

# Human readable size from kilobytes.
human_kb() {
  kb="$1"
  [ -z "$kb" ] && kb=0
  awk -v k="$kb" 'BEGIN{
    b=k*1024;
    split("B KB MB GB TB",u," ");
    i=1; s=b;
    while(s>=1024 && i<5){s/=1024;i++}
    if(i==1) printf "%d %s", s, u[i];
    else printf "%.1f %s", s, u[i];
  }'
}

# Size of a path in kilobytes (0 on error).
size_kb() {
  s="$(du -sk "$1" 2>/dev/null | awk '{print $1; exit}')"
  case "$s" in ''|*[!0-9]*) s=0 ;; esac
  echo "$s"
}

# ---- Temperature ----------------------------------------------------------

# Normalize a raw thermal-zone reading to degrees Celsius (1 decimal).
# Handles milli (45000), centi (4500) and plain (45) degree encodings.
norm_zone_c() {
  awk -v t="$1" 'BEGIN{
    if (t=="" ) { print "null"; exit }
    a=t; if (a<0) a=-a;
    if (a>=1000)      printf "%.1f", t/1000;   # millidegrees
    else if (a>=200)  printf "%.1f", t/100;    # centidegrees
    else              printf "%.1f", t;        # already degrees
  }'
}

# Battery temp is reported in tenths of a degree on virtually all devices.
norm_batt_c() {
  case "$1" in
    ''|*[!0-9-]*) printf 'null' ;;
    *) awk -v t="$1" 'BEGIN{printf "%.1f", t/10}' ;;
  esac
}

# ---- Package / UID resolution --------------------------------------------

# Cache the list of installed packages for the lifetime of one script run.
PKG_CACHE=""
load_pkgs() {
  [ -n "$PKG_CACHE" ] && return
  PKG_CACHE="$(pm list packages 2>/dev/null | sed 's/^package://')"
  [ -z "$PKG_CACHE" ] && PKG_CACHE="__none__"
}
is_installed() {
  load_pkgs
  printf '%s\n' "$PKG_CACHE" | grep -qx "$1"
}

# Build a "uid pkg" map file once; reused by uid2name.
UIDMAP="$DATADIR/uidmap.tmp"
build_uidmap() {
  [ -s "$UIDMAP" ] && return
  pm list packages -U 2>/dev/null | sed 's/^package://' | awk '{
    pkg=$1; uid="";
    for(i=1;i<=NF;i++){ if($i ~ /^uid:/){ uid=substr($i,5) } }
    if(uid!="") print uid" "pkg
  }' > "$UIDMAP" 2>/dev/null
}

# Translate a batterystats uid token (e.g. u0a123 or a plain number) to a name.
uid2name() {
  u="$1"; n="$u"
  case "$u" in
    u*a*)
      _oi="$IFS"; IFS=' '
      set -- $(printf '%s' "$u" | sed 's/^u\([0-9]*\)a\([0-9]*\)$/\1 \2/')
      IFS="$_oi"
      n=$(( ${1:-0} * 100000 + 10000 + ${2:-0} )) ;;
  esac
  name="$(awk -v id="$n" '$1==id{print $2; exit}' "$UIDMAP" 2>/dev/null)"
  [ -z "$name" ] && name="uid $u"
  printf '%s' "$name"
}

# Reverse: best-effort package -> uid token usable for nothing critical.
pkg2label() {
  # human label fallback = package name (kept simple & offline)
  printf '%s' "$1"
}

# ---- Misc -----------------------------------------------------------------

# Detect the root implementation (best effort).
root_impl() {
  if [ -n "$KSU_NEXT" ]; then echo "KernelSU Next"
  elif [ -n "$KSU" ] || [ -d /data/adb/ksu ]; then echo "KernelSU"
  elif [ -n "$APATCH" ] || [ -d /data/adb/ap ]; then echo "APatch"
  elif [ -d /data/adb/magisk ]; then echo "Magisk"
  else echo "Unknown"; fi
}

# Read a battery sysfs value with fallbacks across common node names.
batt_read() {
  for n in "$@"; do
    v="$(cat "/sys/class/power_supply/battery/$n" 2>/dev/null)"
    [ -n "$v" ] && { printf '%s' "$v"; return; }
  done
}
