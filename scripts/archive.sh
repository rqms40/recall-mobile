#!/bin/bash
# Run on a clean Mac, with a pinned checkout and npm ci already completed.
set -euo pipefail
umask 077
[[ "$BUILD_NUMBER" =~ ^[1-9][0-9]{0,3}$ ]] || { echo 'Expected a positive build number of up to four digits'; exit 1; }
out="${RUNNER_TEMP:?}/Recall.xcarchive"
[[ ! -e "$out" ]] || { echo 'Choose a clean output directory'; exit 1; }
xcodebuild -version
pod --version
node --version
export COCOAPODS_DISABLE_STATS=true
case "${DISTRIBUTION:-internal}" in
  internal) export RECALL_RELEASE=beta ;;
  app-store) export RECALL_RELEASE=production ;;
  *) echo "Unknown distribution scope"; exit 1 ;;
esac
npx --no-install expo prebuild --platform ios --no-install
/usr/libexec/PlistBuddy -c "Set :CFBundleVersion $BUILD_NUMBER" ios/Recall/Info.plist
(
  cd ios
  pod install > "$RUNNER_TEMP/pods.log" 2>&1 || { tail -70 "$RUNNER_TEMP/pods.log"; exit 1; }
  grep -F 'ExpoFileSystem (from `./RecallFileSystem/ios`)' Podfile.lock
  grep -F 'FileSystemLegacyModule.swift in Sources' Pods/Pods.xcodeproj/project.pbxproj >/dev/null
  if grep -q 'EXFileSystemAssetLibraryHandler' Pods/Pods.xcodeproj/project.pbxproj; then
    echo 'Unexpected image library in the native file module'
    exit 1
  fi
)
export NODE_ENV=production
log="$RUNNER_TEMP/compile.log"
xcodebuild -workspace ios/Recall.xcworkspace -scheme Recall \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$out" -derivedDataPath "$RUNNER_TEMP/DerivedData" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO \
  CURRENT_PROJECT_VERSION="$BUILD_NUMBER" archive > "$log" 2>&1 || {
    grep -m 25 -E 'error:|fatal:|PhaseScriptExecution failed' "$log" || true
    tail -20 "$log"
    exit 1
  }
python3 scripts/check-archive.py "$out/Products/Applications/Recall.app" "$BUILD_NUMBER"
