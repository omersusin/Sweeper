#!/system/bin/sh
# One-tap optimize: trim caches, fstrim, drop kernel caches, compact memory,
# and stop cached background processes. Output JSON {steps:[{step,detail,ok}]}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

steps=""; first=1
step() {
  ok="$1"
  if [ "$first" -eq 1 ]; then first=0; else steps="$steps,"; fi
  steps="$steps{\"step\":$(jstr "$2"),\"detail\":$(jstr "$3"),\"ok\":$ok}"
}

# 1) Trim app caches
if pm trim-caches 9999999999G >/dev/null 2>&1 || pm trim-caches 9999999999 >/dev/null 2>&1; then
  step 1 "Trim app caches" "Requested framework cache trim"
else
  step 0 "Trim app caches" "Skipped (pm unavailable)"
fi

# 2) fstrim mounted filesystems
sync
ftout=""; ftok=0
for mp in /data /cache /system; do
  r="$(fstrim -v "$mp" 2>&1)"
  [ -n "$r" ] && { ftout="$ftout$mp "; ftok=1; }
done
[ -z "$ftout" ] && ftout="fstrim not available"
step "$ftok" "fstrim filesystems" "${ftout}"

# 3) Drop kernel page/dentry/inode caches
if [ -w /proc/sys/vm/drop_caches ]; then
  sync; echo 3 > /proc/sys/vm/drop_caches 2>/dev/null
  step 1 "Drop kernel caches" "Freed page/dentry/inode caches"
else
  step 0 "Drop kernel caches" "Not permitted"
fi

# 4) Compact memory
if [ -w /proc/sys/vm/compact_memory ]; then
  echo 1 > /proc/sys/vm/compact_memory 2>/dev/null
  step 1 "Compact memory" "Defragmented free memory"
else
  step 0 "Compact memory" "Not available"
fi

# 5) Stop cached background processes
if am kill-all >/dev/null 2>&1; then
  step 1 "Stop background apps" "Killed cached background processes"
else
  step 0 "Stop background apps" "Skipped (am unavailable)"
fi

printf '{"steps":[%s]}\n' "$steps"
