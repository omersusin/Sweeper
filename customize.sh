#!/system/bin/sh
# Sweep — install-time customization.
# Runs under Magisk, KernelSU, KernelSU Next, SukiSU and APatch.

SKIPUNZIP=0

ui_print " "
ui_print "  ============================================"
ui_print "    Sweeper — System Cleanup & Toolbox v4.2.0"
ui_print "    by Ömer SÜSİN"
ui_print "  ============================================"
ui_print " "

# ---- Detect root environment -------------------------------------------------
ROOT_ENV="Magisk"
[ -n "$KSU" ] && ROOT_ENV="KernelSU"
[ -n "$KSU_NEXT" ] && ROOT_ENV="KernelSU Next"
[ -n "$APATCH" ] && ROOT_ENV="APatch"
ui_print "- Root environment : $ROOT_ENV"
ui_print "- Installing to    : $MODPATH"

# ---- WebUI sanity ------------------------------------------------------------
if [ -d "$MODPATH/webroot" ]; then
  ui_print "- WebUI            : enabled"
else
  ui_print "! WebUI directory missing — the UI will not be available."
fi

# ---- Android version note ----------------------------------------------------
API="$(getprop ro.build.version.sdk 2>/dev/null)"
[ -n "$API" ] && ui_print "- Android API      : $API"

# ---- Permissions: everything 0755/0644, scripts executable -------------------
ui_print "- Setting permissions..."
set_perm_recursive "$MODPATH" 0 0 0755 0644
set_perm_recursive "$MODPATH/scripts" 0 0 0755 0755
[ -f "$MODPATH/service.sh" ] && set_perm "$MODPATH/service.sh" 0 0 0755
[ -f "$MODPATH/post-fs-data.sh" ] && set_perm "$MODPATH/post-fs-data.sh" 0 0 0755
[ -f "$MODPATH/uninstall.sh" ] && set_perm "$MODPATH/uninstall.sh" 0 0 0755
# NOTE: the root manager assigns the SELinux context for webroot on install.

# ---- Writable data dir for reports / settings (survives reboots) -------------
DATADIR="/data/adb/sweeper"
mkdir -p "$DATADIR" 2>/dev/null
# Seed default settings if none exist yet.
if [ ! -f "$DATADIR/settings.conf" ]; then
  cat > "$DATADIR/settings.conf" <<EOF
theme=system
accent=teal
temp_unit=c
ask_first=1
auto_refresh=0
autoclean_boot=0
haptics=1
dynamic_colors=0
high_contrast=0
adv_tools=1
custom_hue=200
adblock_enabled=0
EOF
fi
set_perm_recursive "$DATADIR" 0 0 0755 0644 2>/dev/null

ui_print " "
ui_print "- Done. Reboot is NOT required."
ui_print "- Open Sweep from the WebUI button of your"
ui_print "  root manager (KernelSU / APatch / MMRL / WebUI-X)."
ui_print " "
