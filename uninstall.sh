#!/system/bin/sh
# Sweeper uninstall hook — restore any systemless-nuked apps so the device
# isn't left with missing system apps after the module is removed.
PERSIST_DIR="/data/adb/sweeper"
REMOVE_LIST="$PERSIST_DIR/nuke_list.txt"
MODULE_UPDATE_DIR="/data/adb/modules_update/sweeper"

if [ -f "$REMOVE_LIST" ]; then
  for pkg in $(grep -Ev '^$|^#' "$REMOVE_LIST" 2>/dev/null | awk '{print $1}'); do
    pm path "$pkg" >/dev/null 2>&1 || pm install-existing "$pkg" >/dev/null 2>&1 || true
  done
fi

[ -d "$MODULE_UPDATE_DIR" ] && rm -rf "$MODULE_UPDATE_DIR" 2>/dev/null
# Keep user reports/settings unless you want a full wipe; remove the nuke state.
rm -f "$REMOVE_LIST" "$REMOVE_LIST.tmp" 2>/dev/null
exit 0
