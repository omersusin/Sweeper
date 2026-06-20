#!/system/bin/sh
# Systemless hosts-based ad/tracker blocker.
# Builds a merged hosts file from selectable blocklists and bind-mounts it
# over /system/etc/hosts (no permanent /system modification). Re-applied at
# boot by service.sh when enabled.
#
# Usage:
#   adblock.sh status                 -> JSON state
#   adblock.sh enable                 -> build + apply
#   adblock.sh disable                -> unmount + restore
#   adblock.sh update                 -> re-download lists + rebuild (if enabled)
#   adblock.sh sources                -> JSON of available lists + selection
#   adblock.sh toggle_source <id> <0|1>
#   adblock.sh allow_add <host> | allow_del <host> | allow_list
#   adblock.sh block_add <host> | block_del <host> | block_list
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

AB="$DATADIR/adblock"
SRCDIR="$AB/sources"
GEN="$AB/hosts"
ALLOW="$AB/allowlist.txt"
BLOCK="$AB/blocklist.txt"
SELCONF="$AB/sources.conf"
TARGET="/system/etc/hosts"
mkdir -p "$SRCDIR" 2>/dev/null
[ -f "$ALLOW" ] || : > "$ALLOW"
[ -f "$BLOCK" ] || : > "$BLOCK"

ok()   { printf '{"ok":true,"detail":%s}\n' "$(jstr "$1")"; exit 0; }
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

# Available blocklists: id|name|url . Defaults enabled marked in sources.conf.
list_defs() {
cat <<'EOF'
adaway|AdAway default|https://adaway.org/hosts.txt
stevenblack|StevenBlack unified|https://raw.githubusercontent.com/StevenBlack/hosts/master/hosts
oisd_small|OISD Small (light, low-breakage)|https://small.oisd.nl/
oisd_big|OISD Big (comprehensive)|https://big.oisd.nl/
hagezi_pro|HaGeZi Pro (balanced 2025)|https://raw.githubusercontent.com/hagezi/dns-blocklists/main/hosts/pro.txt
hagezi_tif|HaGeZi Threat Intelligence (malware/phishing)|https://raw.githubusercontent.com/hagezi/dns-blocklists/main/hosts/tif.txt
onehosts_lite|1Hosts (Lite)|https://raw.githubusercontent.com/badmojr/1Hosts/master/Lite/hosts.txt
adguard_dns|AdGuard DNS filter|https://raw.githubusercontent.com/AdguardTeam/cname-trackers/master/data/combined_disguised_ads_justdomains.txt
yoyo|Peter Lowe ad servers|https://pgl.yoyo.org/adservers/serverlist.php?hostformat=hosts&showintro=0&mimetype=plaintext
disconnect|Disconnect trackers|https://s3.amazonaws.com/lists.disconnect.me/simple_tracking.txt
frogeye|Frogeye first-party trackers|https://hostfiles.frogeye.fr/firstparty-trackers-hosts.txt
malware|StevenBlack + gambling/malware|https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/gambling/hosts
EOF
}

src_enabled() { grep -qx "$1=1" "$SELCONF" 2>/dev/null; }
default_sel() {
  [ -f "$SELCONF" ] && return
  { echo "adaway=1"; echo "stevenblack=1"; echo "oisd_small=1"; echo "hagezi_pro=0";
    echo "hagezi_tif=0"; echo "onehosts_lite=0"; echo "adguard_dns=0"; echo "yoyo=1";
    echo "disconnect=0"; echo "frogeye=0"; echo "malware=0"; echo "oisd_big=0"; } > "$SELCONF"
}
default_sel

dl() { # dl <url> <out>
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL --connect-timeout 12 -A "Sweeper-AdBlock" "$1" -o "$2" 2>/dev/null && return 0
  fi
  if command -v wget >/dev/null 2>&1; then
    wget -q -T 12 -U "Sweeper-AdBlock" -O "$2" "$1" 2>/dev/null && return 0
  fi
  if command -v busybox >/dev/null 2>&1; then
    busybox wget -q -T 12 -O "$2" "$1" 2>/dev/null && return 0
  fi
  return 1
}

is_applied() { mount 2>/dev/null | grep -q " $TARGET " || grep -q "Sweeper AdBlock" "$TARGET" 2>/dev/null; }

count_blocked() { grep -c '^0\.0\.0\.0 ' "$GEN" 2>/dev/null || echo 0; }

build_hosts() {
  tmp="$AB/hosts.tmp"
  {
    echo "# Sweeper AdBlock - generated $(date 2>/dev/null)"
    echo "127.0.0.1 localhost"
    echo "::1 localhost"
  } > "$tmp"
  # Merge selected source files, normalise to "0.0.0.0 host".
  list_defs | while IFS='|' read -r id name url; do
    [ -z "$id" ] && continue
    src_enabled "$id" || continue
    f="$SRCDIR/$id.txt"
    [ -s "$f" ] || continue
    grep -vE '^\s*#' "$f" 2>/dev/null \
      | sed -e 's/\r//' -e 's/#.*$//' \
      | awk '{for(i=1;i<=NF;i++){h=$i; if(h!="" && h!="0.0.0.0" && h!="127.0.0.1" && h!="localhost" && h ~ /\./) print "0.0.0.0 "h}}'
  done >> "$tmp"
  # Custom block entries.
  while IFS= read -r h; do [ -n "$h" ] && echo "0.0.0.0 $h"; done < "$BLOCK" >> "$tmp"
  # De-dup, then strip allowlisted hosts.
  sort -u "$tmp" -o "$tmp"
  if [ -s "$ALLOW" ]; then
    grep -vF -f "$ALLOW" "$tmp" > "$GEN" 2>/dev/null || cp "$tmp" "$GEN"
  else
    cp "$tmp" "$GEN"
  fi
  rm -f "$tmp" 2>/dev/null
}

apply() {
  [ -s "$GEN" ] || fail "No hosts generated yet - run update first"
  mount 2>/dev/null | grep -q " $TARGET " && umount "$TARGET" 2>/dev/null
  mount --bind "$GEN" "$TARGET" 2>/dev/null || fail "Could not bind hosts (mount --bind failed)"
  setting_set adblock_enabled 1
}

unapply() {
  mount 2>/dev/null | grep -q " $TARGET " && umount "$TARGET" 2>/dev/null
  setting_set adblock_enabled 0
}

case "$1" in
  status)
    en=false; is_applied && en=true
    printf '{"ok":true,"enabled":%s,"blocked":%s,"have_lists":%s}\n' \
      "$en" "$(count_blocked)" "$([ -s "$GEN" ] && echo true || echo false)" ;;

  sources)
    first=1; out=""
    oli="$IFS"
    list_defs | while IFS='|' read -r id name url; do
      [ -z "$id" ] && continue
      en=false; src_enabled "$id" && en=true
      f="$SRCDIR/$id.txt"; n=0; [ -s "$f" ] && n="$(grep -cE '\.' "$f" 2>/dev/null)"
      sep=","; [ "$first" = 1 ] && sep="" && first=0
      printf '%s{"id":%s,"name":%s,"enabled":%s,"entries":%s}' "$sep" "$(jstr "$id")" "$(jstr "$name")" "$en" "$n"
    done > "$AB/.srcjson"
    printf '{"ok":true,"sources":[%s]}\n' "$(cat "$AB/.srcjson" 2>/dev/null)" ;;

  toggle_source)
    id="$2"; v="$3"; case "$id" in ''|*[!a-z0-9_]*) fail "Bad id" ;; esac
    grep -v "^$id=" "$SELCONF" > "$SELCONF.tmp" 2>/dev/null; mv "$SELCONF.tmp" "$SELCONF" 2>/dev/null
    [ "$v" = "1" ] && echo "$id=1" >> "$SELCONF" || echo "$id=0" >> "$SELCONF"
    ok "Updated source $id" ;;

  enable)
    build_hosts; apply; ok "Ad blocking enabled - $(count_blocked) domains blocked" ;;

  defs)
    # Expose id|name|url|enabled so the app's native downloader can fetch each
    # selected list itself (works even without curl/wget on the device).
    first=1
    list_defs | while IFS='|' read -r id name url; do
      [ -z "$id" ] && continue
      en=false; src_enabled "$id" && en=true
      sep=","; [ "$first" = 1 ] && sep="" && first=0
      printf '%s{"id":%s,"name":%s,"url":%s,"enabled":%s}' \
        "$sep" "$(jstr "$id")" "$(jstr "$name")" "$(jstr "$url")" "$en"
    done > "$AB/.defjson"
    printf '{"ok":true,"sources":[%s],"dir":%s}\n' "$(cat "$AB/.defjson" 2>/dev/null)" "$(jstr "$SRCDIR")" ;;

  rebuild)
    # Rebuild the merged hosts from already-present source files (downloaded by
    # the app natively) and re-apply if currently active. No network needed.
    build_hosts
    is_applied && apply
    [ -s "$GEN" ] && ok "Rebuilt - $(count_blocked) domains blocked" || fail "No source lists present yet" ;;
  disable)
    unapply; ok "Ad blocking disabled" ;;
  update)
    got=0
    list_defs | while IFS='|' read -r id name url; do
      [ -z "$id" ] && continue
      src_enabled "$id" || continue
      dl "$url" "$SRCDIR/$id.txt" && echo x >> "$AB/.got"
    done
    [ -s "$AB/.got" ] && got="$(wc -l < "$AB/.got" 2>/dev/null)"; rm -f "$AB/.got" 2>/dev/null
    build_hosts
    is_applied && apply
    [ "$got" -gt 0 ] 2>/dev/null && ok "Updated $got list(s) - $(count_blocked) domains" || fail "Could not download lists (no network or tools)" ;;

  allow_add) h="$2"; case "$h" in *[!a-zA-Z0-9.-]*|"") fail "Invalid host" ;; esac
    grep -qx "$h" "$ALLOW" || echo "$h" >> "$ALLOW"; build_hosts; is_applied && apply; ok "Allowed $h" ;;
  allow_del) h="$2"; grep -vx "$h" "$ALLOW" > "$ALLOW.tmp" 2>/dev/null; mv "$ALLOW.tmp" "$ALLOW"; build_hosts; is_applied && apply; ok "Removed $h from allowlist" ;;
  allow_list) printf '{"ok":true,"items":['; awk 'NF{printf "%s%s",(NR>1?",":""),"\""$0"\""}' "$ALLOW" 2>/dev/null; printf ']}\n' ;;

  block_add) h="$2"; case "$h" in *[!a-zA-Z0-9.-]*|"") fail "Invalid host" ;; esac
    grep -qx "$h" "$BLOCK" || echo "$h" >> "$BLOCK"; build_hosts; is_applied && apply; ok "Blocking $h" ;;
  block_del) h="$2"; grep -vx "$h" "$BLOCK" > "$BLOCK.tmp" 2>/dev/null; mv "$BLOCK.tmp" "$BLOCK"; build_hosts; is_applied && apply; ok "Unblocked $h" ;;
  block_list) printf '{"ok":true,"items":['; awk 'NF{printf "%s%s",(NR>1?",":""),"\""$0"\""}' "$BLOCK" 2>/dev/null; printf ']}\n' ;;

  *) fail "Unknown action: $1" ;;
esac
