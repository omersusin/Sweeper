#!/system/bin/sh
# Disk usage breakdown for the major Android storage areas. Read-only.
# Output: JSON {mounts:[{mount,total_kb,free_kb,used_pct}],
#               areas:[{label,path,size_kb}]}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
NL='
'

# Filesystem mounts of interest
mounts=""; first=1
for mp in /data /sdcard /cache /system /vendor; do
  [ -d "$mp" ] || continue
  row="$(df -k "$mp" 2>/dev/null | awk 'NR==2{print $2"|"$4}')"
  [ -z "$row" ] && continue
  tot="${row%%|*}"; free="${row##*|}"
  case "$tot" in ''|*[!0-9]*) continue ;; esac
  case "$free" in ''|*[!0-9]*) free=0 ;; esac
  up="$(awk -v t="$tot" -v f="$free" 'BEGIN{ if(t>0) printf "%d",(t-f)*100/t; else print 0}')"
  if [ "$first" -eq 1 ]; then first=0; else mounts="$mounts,"; fi
  mounts="$mounts{\"mount\":$(jstr "$mp"),\"total_kb\":$tot,\"free_kb\":$free,\"used_pct\":$up}"
done

# Big storage areas (sized) — gives a real breakdown pie in the UI.
areas=""; afirst=1
emit_area() {
  label="$1"; p="$2"
  [ -e "$p" ] || return
  s="$(size_kb "$p")"
  [ "$s" -gt 0 ] 2>/dev/null || return
  if [ "$afirst" -eq 1 ]; then afirst=0; else areas="$areas,"; fi
  areas="$areas{\"label\":$(jstr "$label"),\"path\":$(jstr "$p"),\"size_kb\":$s}"
}
emit_area "Apps (data)" "/data/data"
emit_area "App APKs" "/data/app"
emit_area "Dalvik/ART" "/data/dalvik-cache"
emit_area "DCIM / Camera" "/sdcard/DCIM"
emit_area "Pictures" "/sdcard/Pictures"
emit_area "Downloads" "/sdcard/Download"
emit_area "Music" "/sdcard/Music"
emit_area "Movies" "/sdcard/Movies"
emit_area "WhatsApp" "/sdcard/Android/media/com.whatsapp"
emit_area "Android/data" "/sdcard/Android/data"
emit_area "Android/obb" "/sdcard/Android/obb"

printf '{"mounts":[%s],"areas":[%s]}\n' "$mounts" "$areas"
