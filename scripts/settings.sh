#!/system/bin/sh
# Settings get/set bridge for the WebUI.
# Usage: settings.sh get            -> JSON of all settings
#        settings.sh set <key> <val>
DIR="$(dirname "$0")"
. "$DIR/lib.sh"
act="${1:-get}"; key="$2"; val="$3"

if [ "$act" = "get" ]; then
  printf '{"theme":%s,"accent":%s,"temp_unit":%s,"ask_first":%s,"auto_refresh":%s,"autoclean_boot":%s,"landing":%s,"haptics":%s,"dynamic_colors":%s,"high_contrast":%s,"adv_tools":%s,"custom_hue":%s}\n' \
    "$(jstr "$(setting_get theme system)")" \
    "$(jstr "$(setting_get accent teal)")" \
    "$(jstr "$(setting_get temp_unit c)")" \
    "$(jbool "$(setting_get ask_first 1)")" \
    "$(jbool "$(setting_get auto_refresh 0)")" \
    "$(jbool "$(setting_get autoclean_boot 0)")" \
    "$(jstr "$(setting_get landing home)")" \
    "$(jbool "$(setting_get haptics 1)")" \
    "$(jbool "$(setting_get dynamic_colors 0)")" \
    "$(jbool "$(setting_get high_contrast 0)")" \
    "$(jbool "$(setting_get adv_tools 1)")" \
    "$(jnum "$(setting_get custom_hue 200)")"
  exit 0
fi

if [ "$act" = "monet" ]; then
  # Pull the Material You seed color the system derived from the wallpaper.
  raw="$(settings get secure theme_customization_overlay_packages 2>/dev/null)"
  hex="$(printf '%s' "$raw" | sed -n 's/.*system_palette[^0-9A-Fa-f]*\([0-9A-Fa-f]\{6,8\}\).*/\1/p' | head -n1)"
  [ -z "$hex" ] && hex="$(printf '%s' "$raw" | sed -n 's/.*source_color[^0-9A-Fa-f]*\([0-9A-Fa-f]\{6,8\}\).*/\1/p' | head -n1)"
  printf '{"ok":true,"seed":%s}\n' "$(jstr "$hex")"
  exit 0
fi

if [ "$act" = "set" ]; then
  [ -z "$key" ] && { printf '{"ok":false,"error":"no key"}\n'; exit 0; }
  case "$key" in *[!a-z_]*) printf '{"ok":false,"error":"bad key"}\n'; exit 0 ;; esac
  setting_set "$key" "$val"
  printf '{"ok":true,"detail":"saved"}\n'
  exit 0
fi
printf '{"ok":false,"error":"unknown action"}\n'
