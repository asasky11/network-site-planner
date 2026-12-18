#!/usr/bin/env bash
set -euo pipefail

# NetPlan 100% Offline LAN Server Verification & Startup Preparation Script
# (Requires zero internet connection; uses pre-built dist/ + Node built-in modules only)
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"

echo "==> التحقق من Node.js ودعم قاعدة البيانات المدمجة (node:sqlite)..."
if ! command -v node >/dev/null 2>&1; then
  echo "خطأ: Node.js غير مثبت. يرجى تثبيته محلياً من حزمة Node 24 LTS (.tar.xz أو .msi)." >&2
  exit 1
fi

NODE_VER="$(node -v)"
echo "    Node version: $NODE_VER"
if ! node -e "import('node:sqlite').then(() => process.exit(0)).catch(() => process.exit(1))" >/dev/null 2>&1; then
  echo "خطأ: إصدار Node.js ($NODE_VER) لا يدعم node:sqlite. يلزم Node >= 22.13 (يفضل Node 24 LTS)." >&2
  exit 1
fi

echo "==> التحقق من ملفات الواجهة المبنية (dist/) دون اتصال بالإنترنت..."
if [[ ! -f "$APP_DIR/dist/index.html" ]]; then
  if [[ -d "$APP_DIR/node_modules" ]]; then
    echo "    مجلد dist/ غير موجود — جارٍ البناء محلياً من node_modules الموجودة..."
    npm run build
  else
    echo "خطأ: مجلد dist/ مفقود ولا يوجد node_modules محلياً." >&2
    echo "انقل الحزمة المبنية عبر scripts/package-offline-bundle.sh أو انسخ dist/ من جهاز البناء." >&2
    exit 1
  fi
fi

mkdir -p "$APP_DIR/data"

echo ""
echo "✅ البيئة المحلية جاهزة 100% دون الحاجة لأي تحميل أو اتصال بالإنترنت."
echo "مسار التطبيق: $APP_DIR"
echo "قاعدة البيانات: $APP_DIR/data/netplan.db (تُنشأ تلقائياً عند أول تشغيل)"
echo ""
echo "لتشغيل المنصة الآن على الشبكة المحلية:"
echo "  cd \"$APP_DIR\" && PORT=3001 node server/index.mjs"
echo "ولفحص جاهزيتها:"
echo "  curl http://127.0.0.1:3001/api/health"
