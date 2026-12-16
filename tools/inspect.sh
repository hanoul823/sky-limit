#!/bin/sh
# Run WebStorm's code inspections without opening the IDE, using the project's own profile.
#
#   WEBSTORM_HOME=/path/to/WebStorm  ./tools/inspect.sh  [output-dir]
#
# Each run gets a fresh system folder, so a leftover lock from an earlier run can't block it.
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-$ROOT/.inspect-out}"
WORK="${TMPDIR:-/tmp}/skylimit-inspect"
RUN="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$WORK"
cat > "$WORK/idea.properties" <<P
idea.config.path=$WORK/config
idea.system.path=$WORK/system-$RUN
idea.log.path=$WORK/log
P
case "$(uname -s)" in
  MINGW*|MSYS*|CYGWIN*) BIN="$WEBSTORM_HOME/bin/webstorm64.exe"; export WEBIDE_PROPERTIES="$WORK/idea.properties" ;;
  Darwin) BIN="$WEBSTORM_HOME/Contents/MacOS/webstorm"; export WEBIDE_PROPERTIES="$WORK/idea.properties" ;;
  *) BIN="$WEBSTORM_HOME/bin/webstorm.sh"; export WEBIDE_PROPERTIES="$WORK/idea.properties" ;;
esac
rm -rf "$OUT"
mkdir -p "$OUT"
"$BIN" inspect "$ROOT" "$ROOT/.idea/inspectionProfiles/Project_Default.xml" "$OUT" -v1 -format json
COUNT=$(cat "$OUT"/*.json 2>/dev/null | grep -o '"problem_class"' | wc -l | tr -d ' ')
echo "WebStorm inspection problems: $COUNT"
