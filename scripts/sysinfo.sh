#!/system/bin/sh
# Detailed device / system information for the Tools tab and About dialog.
# Output: JSON object of read-only facts.
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

gp() { getprop "$1" 2>/dev/null; }

model="$(gp ro.product.model)"; [ -z "$model" ] && model="?"
brand="$(gp ro.product.brand)"
device="$(gp ro.product.device)"
android="$(gp ro.build.version.release)"; [ -z "$android" ] && android="?"
sdk="$(gp ro.build.version.sdk)"
fingerprint="$(gp ro.build.fingerprint)"
kernel="$(uname -r 2>/dev/null)"
arch="$(uname -m 2>/dev/null)"
abi="$(gp ro.product.cpu.abi)"
selinux="$(getenforce 2>/dev/null)"; [ -z "$selinux" ] && selinux="?"
impl="$(root_impl)"

# CPU core count + max freq
cores="$(grep -c ^processor /proc/cpuinfo 2>/dev/null)"; case "$cores" in ''|*[!0-9]*) cores=0 ;; esac
maxf=0
for f in /sys/devices/system/cpu/cpu*/cpufreq/cpuinfo_max_freq; do
  v="$(cat "$f" 2>/dev/null)"; case "$v" in ''|*[!0-9]*) continue ;; esac
  [ "$v" -gt "$maxf" ] && maxf="$v"
done
maxmhz=$((maxf/1000))

# Memory + storage
mt="$(awk '/^MemTotal:/{print $2; exit}' /proc/meminfo 2>/dev/null)"; case "$mt" in ''|*[!0-9]*) mt=0 ;; esac
ma="$(awk '/^MemAvailable:/{print $2; exit}' /proc/meminfo 2>/dev/null)"; case "$ma" in ''|*[!0-9]*) ma=0 ;; esac
swt="$(awk '/^SwapTotal:/{print $2; exit}' /proc/meminfo 2>/dev/null)"; case "$swt" in ''|*[!0-9]*) swt=0 ;; esac
dft="$(df -k /data 2>/dev/null | awk 'NR==2{print $2; exit}')"; case "$dft" in ''|*[!0-9]*) dft=0 ;; esac
dff="$(df -k /data 2>/dev/null | awk 'NR==2{print $4; exit}')"; case "$dff" in ''|*[!0-9]*) dff=0 ;; esac

# Uptime + swappiness
up="$(cut -d' ' -f1 /proc/uptime 2>/dev/null)"; up="${up%%.*}"; case "$up" in ''|*[!0-9]*) up=0 ;; esac
swp="$(cat /proc/sys/vm/swappiness 2>/dev/null)"; case "$swp" in ''|*[!0-9]*) swp="null" ;; esac

printf '{"model":%s,"brand":%s,"device":%s,"android":%s,"sdk":%s,"fingerprint":%s,"kernel":%s,"arch":%s,"abi":%s,"selinux":%s,"root_impl":%s,"cores":%s,"max_mhz":%s,"mem_total_kb":%s,"mem_avail_kb":%s,"swap_total_kb":%s,"data_total_kb":%s,"data_free_kb":%s,"uptime":%s,"swappiness":%s}\n' \
  "$(jstr "$model")" "$(jstr "$brand")" "$(jstr "$device")" "$(jstr "$android")" "$(jnum "$sdk")" \
  "$(jstr "$fingerprint")" "$(jstr "$kernel")" "$(jstr "$arch")" "$(jstr "$abi")" "$(jstr "$selinux")" \
  "$(jstr "$impl")" "$cores" "$maxmhz" "$mt" "$ma" "$swt" "$dft" "$dff" "$up" "$swp"
