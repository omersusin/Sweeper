#!/system/bin/sh
# Network information (read-only). Output: JSON object.
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
NL='
'

# Interfaces with IPv4
ifaces=""; first=1
ipout="$(ip -o addr show 2>/dev/null)"
oldIFS="$IFS"; IFS="$NL"
for line in $ipout; do
  case "$line" in *inet\ *) ;; *) continue ;; esac
  name="$(printf '%s' "$line" | awk '{print $2}')"
  addr="$(printf '%s' "$line" | awk '{for(i=1;i<=NF;i++) if($i=="inet"){print $(i+1); exit}}')"
  [ -z "$name" ] && continue
  case "$name" in lo) continue ;; esac
  if [ "$first" -eq 1 ]; then first=0; else ifaces="$ifaces,"; fi
  ifaces="$ifaces{\"name\":$(jstr "$name"),\"addr\":$(jstr "$addr")}"
done
IFS="$oldIFS"

# Wi-Fi SSID + link speed (best effort)
ssid="$(dumpsys wifi 2>/dev/null | sed -n 's/.*SSID: \(.*\), BSSID.*/\1/p' | head -n1)"
[ -z "$ssid" ] && ssid="$(dumpsys netstats 2>/dev/null | sed -n 's/.*networkId="\([^"]*\)".*/\1/p' | head -n1)"
[ -z "$ssid" ] && ssid="—"
linkspd="$(dumpsys wifi 2>/dev/null | sed -n 's/.*Link speed: \([0-9]*\).*/\1/p' | head -n1)"
case "$linkspd" in ''|*[!0-9]*) linkspd="null" ;; esac

# Mobile / radio type
nettype="$(getprop gsm.network.type 2>/dev/null)"; [ -z "$nettype" ] && nettype="—"
operator="$(getprop gsm.operator.alpha 2>/dev/null)"; [ -z "$operator" ] && operator="—"

# Private DNS mode + hostname
dnsmode="$(settings get global private_dns_mode 2>/dev/null)"; [ -z "$dnsmode" ] && dnsmode="—"
dnshost="$(settings get global private_dns_specifier 2>/dev/null)"
[ -z "$dnshost" ] || [ "$dnshost" = "null" ] && dnshost="—"

# Airplane mode
apm="$(settings get global airplane_mode_on 2>/dev/null)"
apm_b=false; [ "$apm" = "1" ] && apm_b=true

# Default gateway + dns servers
gw="$(ip route 2>/dev/null | awk '/default/{print $3; exit}')"; [ -z "$gw" ] && gw="—"
dns1="$(getprop net.dns1 2>/dev/null)"; [ -z "$dns1" ] && dns1="—"

# Public-facing? (no network calls — privacy). Provide local only.
printf '{"interfaces":[%s],"ssid":%s,"link_mbps":%s,"net_type":%s,"operator":%s,"private_dns_mode":%s,"private_dns_host":%s,"airplane":%s,"gateway":%s,"dns1":%s}\n' \
  "$ifaces" "$(jstr "$ssid")" "$linkspd" "$(jstr "$nettype")" "$(jstr "$operator")" \
  "$(jstr "$dnsmode")" "$(jstr "$dnshost")" "$apm_b" "$(jstr "$gw")" "$(jstr "$dns1")"
