#!/usr/bin/env bash
set -euo pipefail

# Packages a self-contained ~1.2MB Offline Deployment Archive (zero node_modules / zero internet needed on LAN server)
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PARENT_DIR="$(cd "$APP_DIR/.." && pwd)"
STAGE_DIR="$PARENT_DIR/.netplan-offline-stage"
ARCHIVE_PATH="$PARENT_DIR/netplan-offline-bundle.tar.gz"

cd "$APP_DIR"

echo "==> تشغيل الاختبارات وبناء نسخة الإنتاج قبل التغليف..."
npm test
npm run build

rm -rf "$STAGE_DIR"
mkdir -p "$STAGE_DIR/network-site-planner/scripts"

cp -R "$APP_DIR/dist" "$STAGE_DIR/network-site-planner/dist"
cp -R "$APP_DIR/server" "$STAGE_DIR/network-site-planner/server"
cp "$APP_DIR/package.json" "$STAGE_DIR/network-site-planner/package.json"
cp "$APP_DIR/scripts/install-lan.sh" "$STAGE_DIR/network-site-planner/scripts/install-lan.sh"
chmod +x "$STAGE_DIR/network-site-planner/scripts/install-lan.sh"

if [[ -f "$PARENT_DIR/LAN_SERVER_INSTALL.md" ]]; then
  cp "$PARENT_DIR/LAN_SERVER_INSTALL.md" "$STAGE_DIR/LAN_SERVER_INSTALL.md"
fi

echo "==> ضغط حزمة النشر المحلية (Offline Bundle)..."
tar -czf "$ARCHIVE_PATH" -C "$STAGE_DIR" network-site-planner $( [[ -f "$STAGE_DIR/LAN_SERVER_INSTALL.md" ]] && echo "LAN_SERVER_INSTALL.md" )
rm -rf "$STAGE_DIR"

BUNDLE_SIZE="$(du -sh "$ARCHIVE_PATH" | awk '{print $1}')"
echo ""
echo "✅ تم إنشاء حزمة التثبيت المحلية بدون إنترنت:"
echo "   $ARCHIVE_PATH ($BUNDLE_SIZE)"
echo "انقل هذا الملف إلى سيرفر الشبكة المحلية واتبع التعليمات في LAN_SERVER_INSTALL.md"
