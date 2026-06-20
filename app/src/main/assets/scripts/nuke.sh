#!/system/bin/sh
# nuke.sh — Sweeper systemless system-app remover.
# Creates OverlayFS/magic-mount "whiteout" nodes in Sweeper's own module
# overlay so selected SYSTEM apps disappear from the filesystem view without
# ever modifying /system. Fully reversible (restore re-lists & re-installs).
#
# Whiteout technique adapted from System App Nuker / mountify
# (© ChiseWaguri & Contributors) — integrated into Sweeper by Ömer SÜSİN.
#
# Usage:
#   nuke.sh support              -> JSON {ok,whiteout,overlay,tmpfs_xattr,busybox}
#   nuke.sh list                 -> JSON {ok,items:[pkg,...]}
#   nuke.sh nuke <pkg> [pkg...]  -> add to nuke list + apply
#   nuke.sh restore <pkg> [pkg]  -> remove from list + reinstall + apply
#   nuke.sh apply                -> rebuild whiteouts from the current list
PATH=/data/adb/ap/bin:/data/adb/ksu/bin:/data/adb/magisk:$PATH
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

MODULE_UPDATE_DIR="/data/adb/modules_update/$MODID"
REMOVE_LIST="$DATADIR/nuke_list.txt"
RAW_LIST="$DATADIR/raw_whiteouts.txt"
[ -f "$REMOVE_LIST" ] || : > "$REMOVE_LIST"
[ -f "$RAW_LIST" ] || : > "$RAW_LIST"

ok()   { printf '{"ok":true,"detail":%s}\n' "$(jstr "$1")"; exit 0; }
fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }

BB=""
command -v busybox >/dev/null 2>&1 && BB="busybox"

# Vendor partitions handled via symlinks (same set SAN uses).
PARTS="mi_ext my_bigball my_carrier my_company my_engineering my_heytap my_manifest my_preload my_product my_region my_reserve my_stock"

# ---- capability detection ----
detect_support() {
  overlay=false; grep -q overlay /proc/filesystems 2>/dev/null && overlay=true
  has_bb=false; [ -n "$BB" ] && has_bb=true
  xattr=false
  MNT=""; [ -w /mnt ] && MNT=/mnt; [ -w /mnt/vendor ] && MNT=/mnt/vendor
  if [ -n "$MNT" ] && [ -n "$BB" ]; then
    tf="$MNT/.sweeper_xattr_test"
    rm -f "$tf" 2>/dev/null
    $BB mknod "$tf" c 0 0 2>/dev/null
    if $BB setfattr -n trusted.overlay.whiteout -v y "$tf" 2>/dev/null; then xattr=true; fi
    rm -f "$tf" 2>/dev/null
  fi
  # whiteout works if overlay manager OR tmpfs-xattr available, and we can mknod
  wo=false
  { [ "$overlay" = true ] || [ "$xattr" = true ]; } && [ -n "$BB" ] && wo=true
  printf '%s %s %s %s' "$wo" "$overlay" "$xattr" "$has_bb"
}

# ---- whiteout node creator (SAN-derived) ----
whiteout_create() {
  path="$1"
  case "$path" in /system/*) ;; *) path="/system$1" ;; esac
  d="$MODULE_UPDATE_DIR${path%/*}"
  mkdir -p "$d" 2>/dev/null
  chmod 0755 "$d" 2>/dev/null
  if [ -n "$BB" ]; then
    $BB mknod "$MODULE_UPDATE_DIR$path" c 0 0 2>/dev/null
    $BB chcon --reference="/system" "$MODULE_UPDATE_DIR$path" 2>/dev/null
    $BB setfattr -n trusted.overlay.whiteout -v y "$MODULE_UPDATE_DIR$path" 2>/dev/null
  else
    mknod "$MODULE_UPDATE_DIR$path" c 0 0 2>/dev/null
    chcon u:object_r:system_file:s0 "$MODULE_UPDATE_DIR$path" 2>/dev/null
  fi
  chmod 0644 "$MODULE_UPDATE_DIR$path" 2>/dev/null
}

# ---- rebuild the whole overlay from REMOVE_LIST ----
apply_nuke() {
  set -- $(detect_support); wo="$1"
  # Stage the module into modules_update and flag for update (persistence-safe).
  mkdir -p "$MODULE_UPDATE_DIR" 2>/dev/null
  [ -n "$BB" ] && $BB chcon --reference="/system" "$MODULE_UPDATE_DIR" 2>/dev/null
  if [ ! -f "$MODULE_UPDATE_DIR/module.prop" ]; then
    cp -Lrf "$MODDIR"/* "$MODULE_UPDATE_DIR" 2>/dev/null
  fi
  [ ! -f "$MODDIR/update" ] && touch "$MODDIR/update" 2>/dev/null
  # wipe previous overlay payload so de-listed apps come back
  for item in system system_ext vendor product $PARTS update; do
    rm -rf "$MODULE_UPDATE_DIR/$item" 2>/dev/null
  done

  processed=0
  IFS='
'
  for pkg in $(grep -Ev '^$|^#' "$REMOVE_LIST" 2>/dev/null | awk '{print $1}'); do
    [ -z "$pkg" ] && continue
    # drop OTA system updates first so the base APK path resolves to /system
    if pm list packages -s 2>/dev/null | grep -qx "package:$pkg" && pm path "$pkg" 2>/dev/null | grep -q "/data/app"; then
      pm uninstall-system-updates "$pkg" >/dev/null 2>&1 || true
    fi
    if [ "$wo" = "true" ]; then
      apk="$(pm path "$pkg" 2>/dev/null | head -n1 | sed 's/package://')"
      [ -n "$apk" ] && whiteout_create "$(dirname "$apk")" >/dev/null 2>&1
    else
      # fallback: reversible per-user uninstall
      pm uninstall --user 0 "$pkg" >/dev/null 2>&1 || true
    fi
    processed=$((processed+1))
  done
  unset IFS

  # raw path whiteouts (advanced)
  for line in $(sed '/#/d' "$RAW_LIST" 2>/dev/null); do
    [ -n "$line" ] && whiteout_create "$line" >/dev/null 2>&1
  done

  # vendor partition symlink handling
  for part in $PARTS; do
    if [ -d "$MODULE_UPDATE_DIR/system/$part" ] && [ ! -L "/$part" ]; then
      mv -f "$MODULE_UPDATE_DIR/system/$part" "$MODULE_UPDATE_DIR/$part" 2>/dev/null
      ln -sf "../$part" "$MODULE_UPDATE_DIR/system/$part" 2>/dev/null
    fi
  done
  echo "$processed"
}

list_add() { # add pkgs to REMOVE_LIST (deduped)
  for p in "$@"; do
    case "$p" in *.*) ;; *) continue ;; esac
    grep -qx "$p" "$REMOVE_LIST" || echo "$p" >> "$REMOVE_LIST"
  done
}
list_del() {
  for p in "$@"; do
    grep -vx "$p" "$REMOVE_LIST" > "$REMOVE_LIST.tmp" 2>/dev/null
    mv "$REMOVE_LIST.tmp" "$REMOVE_LIST" 2>/dev/null
  done
}

case "$1" in
  support)
    set -- $(detect_support)
    printf '{"ok":true,"whiteout":%s,"overlay":%s,"tmpfs_xattr":%s,"busybox":%s}\n' "$1" "$2" "$3" "$4" ;;

  list)
    first=1; out=""
    for p in $(grep -Ev '^$|^#' "$REMOVE_LIST" 2>/dev/null | awk '{print $1}'); do
      [ "$first" -eq 1 ] && first=0 || out="$out,"
      out="$out$(jstr "$p")"
    done
    printf '{"ok":true,"items":[%s]}\n' "$out" ;;

  nuke)
    shift
    [ -z "$1" ] && fail "No packages given"
    # never nuke ourselves or obvious criticals
    for p in "$@"; do
      [ "$p" = "$MODID" ] && continue
      case "$p" in android|com.android.systemui|com.android.settings|com.android.phone|com.google.android.gms) fail "Refusing to nuke critical: $p" ;; esac
    done
    list_add "$@"
    n="$(apply_nuke)"
    ok "Nuked $# app(s) — staged $n whiteout(s). Reboot to apply. Reversible from the Nuked list." ;;

  restore)
    shift
    [ -z "$1" ] && fail "No packages given"
    list_del "$@"
    for p in "$@"; do pm install-existing "$p" >/dev/null 2>&1 || true; done
    apply_nuke >/dev/null
    ok "Restored $# app(s). Reboot to fully apply." ;;

  apply)
    n="$(apply_nuke)"
    ok "Applied — $n whiteout(s) staged. Reboot to take effect." ;;

  *) fail "Unknown action: $1" ;;
esac
