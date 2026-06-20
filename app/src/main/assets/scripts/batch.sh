#!/system/bin/sh
# Batch per-app actions for the Debloater & App-manager multi-select.
# Usage: batch.sh <action> <pkg> [pkg ...]
#   freeze    : pm disable-user --user 0   (reversible, keeps data)
#   defreeze  : pm enable
#   disable   : alias of freeze
#   enable    : alias of defreeze
#   uninstall : pm uninstall -k --user 0   (systemless: removes for user, keeps data, restorable)
#   forcestop : am force-stop
#   clearcache: delete cache + code_cache
# Output: JSON {ok,total,done,failed,results:[{pkg,ok,detail}]}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

act="$1"; shift 2>/dev/null
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }
[ -z "$act" ] && fail "No action given"
[ -z "$1" ] && fail "No packages given"

# Critical components we never touch destructively.
critical() {
  case "$1" in
    android|system|com.android.systemui|com.android.phone|com.android.settings|\
    com.android.bluetooth|com.android.nfc|com.android.shell|com.android.providers.*|\
    com.android.server.*|com.google.android.gms|com.google.android.gsf|\
    com.android.permissioncontroller|com.android.systemui.*) return 0 ;;
  esac
  return 1
}

results=""; first=1; done=0; failed=0
addr() {
  pk="$1"; okv="$2"; det="$3"
  [ "$first" -eq 1 ] && first=0 || results="$results,"
  results="$results{\"pkg\":$(jstr "$pk"),\"ok\":$okv,\"detail\":$(jstr "$det")}"
  if [ "$okv" = "true" ]; then done=$((done+1)); else failed=$((failed+1)); fi
}

for pkg in "$@"; do
  case "$pkg" in *" "*|*/*) addr "$pkg" false "Invalid name"; continue ;; esac
  case "$pkg" in *.*) ;; *) addr "$pkg" false "Not a package"; continue ;; esac
  case "$act" in
    freeze|disable)
      critical "$pkg" && { addr "$pkg" false "Protected component"; continue; }
      if pm disable-user --user 0 "$pkg" >/dev/null 2>&1; then addr "$pkg" true "Frozen"; else addr "$pkg" false "Could not freeze"; fi ;;
    defreeze|enable)
      if pm enable "$pkg" >/dev/null 2>&1; then addr "$pkg" true "Enabled"; else addr "$pkg" false "Could not enable"; fi ;;
    uninstall)
      critical "$pkg" && { addr "$pkg" false "Protected component"; continue; }
      if pm uninstall -k --user 0 "$pkg" >/dev/null 2>&1; then addr "$pkg" true "Removed (restorable)"; else addr "$pkg" false "Uninstall failed"; fi ;;
    reinstall)
      if pm install-existing "$pkg" >/dev/null 2>&1; then addr "$pkg" true "Reinstalled"; else addr "$pkg" false "Could not reinstall"; fi ;;
    forcestop)
      critical "$pkg" && { addr "$pkg" false "Protected component"; continue; }
      if am force-stop "$pkg" >/dev/null 2>&1; then addr "$pkg" true "Stopped"; else addr "$pkg" false "Failed"; fi ;;
    clearcache)
      f=0
      for c in "/data/data/$pkg/cache" "/data/data/$pkg/code_cache" "/sdcard/Android/data/$pkg/cache"; do
        [ -d "$c" ] && { f=$((f + $(size_kb "$c"))); rm -rf "$c"/* 2>/dev/null; }
      done
      addr "$pkg" true "Cleared $(human_kb "$f")" ;;
    *) addr "$pkg" false "Unknown action" ;;
  esac
done

total=$(( done + failed ))
printf '{"ok":true,"total":%s,"done":%s,"failed":%s,"results":[%s]}\n' "$total" "$done" "$failed" "$results"
