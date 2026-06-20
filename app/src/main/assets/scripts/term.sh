#!/system/bin/sh
# Minimal interactive root terminal backend for the WebUI.
# Usage: term.sh run "<cwd>" "<command>"
# Tracks working directory across calls (passed back to the UI).
# Output: JSON {ok,cwd,code,out}
DIR="$(dirname "$0")"
. "$DIR/lib.sh"

cwd="$2"; cmd="$3"
[ -z "$cwd" ] && cwd="/data/adb"
[ -d "$cwd" ] || cwd="/"

fail() { printf '{"ok":false,"error":%s}\n' "$(jstr "$1")"; exit 0; }
[ -z "$cmd" ] && { printf '{"ok":true,"cwd":%s,"code":0,"out":""}\n' "$(jstr "$cwd")"; exit 0; }

# Run inside the requested directory; capture combined output (cap size); report new cwd.
script="cd $(printf '%s' "$cwd" | sed "s/'/'\\\\''/g; s/^/'/; s/\$/'/") 2>/dev/null; $cmd"
runner="sh"
command -v timeout >/dev/null 2>&1 && runner="timeout 45 sh"

out="$($runner -c "$script" 2>&1)"
code=$?

# New cwd (only changes if the command was a cd-style command).
newcwd="$(sh -c "cd $(printf '%s' "$cwd" | sed "s/'/'\\\\''/g; s/^/'/; s/\$/'/") 2>/dev/null; $cmd >/dev/null 2>&1; pwd" 2>/dev/null)"
case "$cmd" in
  cd\ *|cd|*\;\ cd\ *|pushd\ *|popd*) [ -n "$newcwd" ] && [ -d "$newcwd" ] && cwd="$newcwd" ;;
esac

# Cap output to ~24k chars to stay within the bridge limits.
out="$(printf '%s' "$out" | cut -c1-24000)"
chars=$(printf '%s' "$out" | wc -c)
[ "$chars" -ge 24000 ] && out="$out
... (output truncated)"

printf '{"ok":true,"cwd":%s,"code":%s,"out":%s}\n' "$(jstr "$cwd")" "$code" "$(jstr_ml "$out")"
