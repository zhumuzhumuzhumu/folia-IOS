#!/bin/bash
# 在 macOS 上构建 Folia 未签名 IPA。
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v xcodebuild >/dev/null || ! xcodebuild -version; then
  echo '请安装并选择完整版 Xcode。'
  exit 1
fi
if ! command -v npm >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)'; then
  echo '请安装 Node.js 24 和 npm。'
  exit 1
fi
npm ci
npm run cap:sync:ios
mkdir -p build
work="$(mktemp -d "$PWD/build/ipa.XXXXXXXX")"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -archivePath "$work/App.xcarchive" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" CODE_SIGN_ENTITLEMENTS="" archive
mkdir "$work/Payload"
ditto "$work/App.xcarchive/Products/Applications/App.app" "$work/Payload/App.app"
test -s "$work/Payload/App.app/App"
test -s "$work/Payload/App.app/public/index.html"
(cd "$work" && zip -qry Folia-unsigned.ipa Payload && unzip -tq Folia-unsigned.ipa)
mv "$work/Folia-unsigned.ipa" build/Folia-unsigned.ipa
echo "已生成 $PWD/build/Folia-unsigned.ipa，安装前需签名。"
