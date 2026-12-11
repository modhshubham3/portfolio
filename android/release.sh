#!/usr/bin/env bash
# Publish a new version of the Android app: bump the version, build the signed APK, put it and
# version.json under public/app so installed apps offer the update on their next launch.
# Usage: ANDROID_HOME=<sdk> ./release.sh "What changed"
set -euo pipefail
cd "$(dirname "$0")"
notes="${1:-Improvements and fixes.}"
code=$(grep -oP 'versionCode \K[0-9]+' app/build.gradle); code=$((code + 1))
name="1.$((code - 1))"
sed -i -E "s/versionCode [0-9]+/versionCode $code/; s/versionName \"[^\"]+\"/versionName \"$name\"/" app/build.gradle
gradle --no-daemon -q assembleRelease
mkdir -p ../public/app
cp app/build/outputs/apk/release/app-release.apk ../public/app/ShubhamModh-Room.apk
python3 - "$code" "$name" "$notes" <<'PY'
import json, sys
code, name, notes = int(sys.argv[1]), sys.argv[2], sys.argv[3]
json.dump({"versionCode": code, "versionName": name, "notes": notes,
           "url": "https://shubham-modh.vercel.app/app/ShubhamModh-Room.apk"},
          open("../public/app/version.json", "w"), indent=2)
PY
echo "Built version $name ($code). Commit public/app and app/build.gradle, then merge to main."
