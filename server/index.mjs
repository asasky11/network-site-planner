import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { NetPlanDatabase } from './db.mjs';
import { startWiredNetworkMonitor, testRemoteHostConnection } from './networkScanner.mjs';

const PORT = Number(process.env.NETPLAN_API_PORT || process.env.PORT || 3001);
const DIST_DIR = path.resolve(process.cwd(), 'dist');

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function getTokenFromRequest(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies.netplan_token || null;
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) return {};
  return JSON.parse(text);
}

function hasPermission(user, permCode) {
  return Boolean(user && Array.isArray(user.permissions) && user.permissions.includes(permCode));
}

export function createNetPlanServer(dbInstance, options = {}) {
  const db = dbInstance ?? new NetPlanDatabase();
  const wiredMonitor =
    options.enableWiredMonitor === false ? null : startWiredNetworkMonitor({ db });

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = urlObj.pathname;
      const method = (req.method || 'GET').toUpperCase();

      // Health check
      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, { ok: true, dbPath: db.dbPath });
      }

      // Auth: Login
      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await readJsonBody(req);
        const result = db.authenticateUser(body.username, body.password);
        if (result.error) {
          return sendJson(res, 401, { error: result.error });
        }
        return sendJson(
          res,
          200,
          { user: result.user, token: result.token },
          {
            'Set-Cookie': `netplan_token=${encodeURIComponent(
              result.token
            )}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
          }
        );
      }

      // Auth: Public User Self-Registration (always assigned 'user' role)
      if (pathname === '/api/auth/register' && method === 'POST') {
        const body = await readJsonBody(req);
        const created = db.createUser(
          {
            username: body.username,
            fullName: body.fullName,
            password: body.password,
            role: 'user',
          },
          null
        );
        const loginRes = db.authenticateUser(body.username, body.password);
        return sendJson(
          res,
          201,
          { user: loginRes.user ?? created, token: loginRes.token },
          loginRes.token
            ? {
                'Set-Cookie': `netplan_token=${encodeURIComponent(
                  loginRes.token
                )}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`,
              }
            : {}
        );
      }

      // Auth: Logout
      if (pathname === '/api/auth/logout' && method === 'POST') {
        const token = getTokenFromRequest(req);
        db.logoutSession(token);
        return sendJson(
          res,
          200,
          { ok: true },
          {
            'Set-Cookie': 'netplan_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
          }
        );
      }

      // Resolve authenticated session user for protected routes
      const token = getTokenFromRequest(req);
      const currentUser = db.getSessionUser(token);

      if (pathname === '/api/auth/me' && method === 'GET') {
        if (!currentUser) {
          return sendJson(res, 401, { error: 'يرجى تسجيل الدخول أولاً' });
        }
        return sendJson(res, 200, { user: currentUser });
      }

      if (pathname.startsWith('/api/')) {
        if (!currentUser) {
          return sendJson(res, 401, { error: 'غير مصرح — يرجى تسجيل الدخول' });
        }

        // Workspace Read
        if (pathname === '/api/workspace' && method === 'GET') {
          const workspace = db.getActiveWorkspace();
          return sendJson(res, 200, { workspace });
        }

        // Create New Entity & Floors (requires facility:create)
        if (pathname === '/api/entities' && method === 'POST') {
          if (!hasPermission(currentUser, 'facility:create')) {
            return sendJson(res, 403, {
              error: 'ليس لديك صلاحية إنشاء منشأة / كيان جديد (يتطلب دور Admin)',
            });
          }
          const body = await readJsonBody(req);
          const workspace = db.saveEntityWorkspace(body, currentUser, {
            createNew: true,
            actionName: 'ENTITY_CREATE',
          });
          return sendJson(res, 201, { workspace });
        }

        // List Saved Entities
        if (pathname === '/api/entities' && method === 'GET') {
          return sendJson(res, 200, { entities: db.listSavedEntities() });
        }

        // Comprehensive Entities Summary Report
        if (pathname === '/api/entities/report-summary' && method === 'GET') {
          return sendJson(res, 200, { entities: db.listEntitiesReportSummary() });
        }

        // Update Active Entity Metadata / SubFacilities (requires facility:edit)
        if (pathname === '/api/entities/active' && method === 'PUT') {
          if (!hasPermission(currentUser, 'facility:edit')) {
            return sendJson(res, 403, {
              error: 'ليس لديك صلاحية تعديل بيانات المنشأة والمرافق',
            });
          }
          const body = await readJsonBody(req);
          const workspace = db.saveEntityWorkspace(body, currentUser, {
            createNew: false,
            actionName: 'ENTITY_UPDATE',
          });
          return sendJson(res, 200, { workspace });
        }

        // Switch Active Saved Entity
        const activateMatch = pathname.match(/^\/api\/entities\/([^/]+)\/activate$/);
        if (activateMatch && method === 'POST') {
          if (!hasPermission(currentUser, 'facility:edit')) {
            return sendJson(res, 403, {
              error: 'يتطلب صلاحية تعديل الكيان لتبديل الكيانات المحفوظة',
            });
          }
          const workspace = db.activateEntity(decodeURIComponent(activateMatch[1]), currentUser);
          return sendJson(res, 200, { workspace });
        }

        // Delete Saved Entity
        const deleteEntityMatch = pathname.match(/^\/api\/entities\/([^/]+)$/);
        if (deleteEntityMatch && method === 'DELETE') {
          if (!hasPermission(currentUser, 'facility:delete')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حذف المنشآت' });
          }
          db.deleteEntity(decodeURIComponent(deleteEntityMatch[1]), currentUser);
          return sendJson(res, 200, {
            ok: true,
            workspace: db.getActiveWorkspace(),
            entities: db.listSavedEntities(),
          });
        }

        // Canvas Design Save (requires workspace:design — allowed for both admin & user)
        if (pathname === '/api/workspace/canvas' && method === 'PUT') {
          if (!hasPermission(currentUser, 'workspace:design')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية تعديل المخطط الهندسي' });
          }
          const body = await readJsonBody(req);
          const saved = db.saveCanvasOnly(body, currentUser);
          return sendJson(res, 200, saved);
        }

        // Device Types & Models Catalog Endpoints
        if (pathname === '/api/catalog' && method === 'GET') {
          return sendJson(res, 200, {
            types: db.listDeviceTypes(),
            items: db.listDeviceCatalog(),
          });
        }

        if (pathname === '/api/catalog/types' && method === 'POST') {
          if (!hasPermission(currentUser, 'catalog:manage')) {
            return sendJson(res, 403, { error: 'تسجيل أنواع الأجهزة مخصص لمن يملك صلاحية الكتالوج' });
          }
          const body = await readJsonBody(req);
          const types = db.createDeviceType(body, currentUser);
          return sendJson(res, 201, { types });
        }

        const deleteTypeMatch = pathname.match(/^\/api\/catalog\/types\/([^/]+)$/);
        if (deleteTypeMatch && method === 'DELETE') {
          if (!hasPermission(currentUser, 'catalog:manage')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حذف أنواع الأجهزة' });
          }
          const types = db.deleteDeviceType(decodeURIComponent(deleteTypeMatch[1]), currentUser);
          return sendJson(res, 200, { types });
        }

        if (pathname === '/api/catalog/items' && method === 'POST') {
          if (!hasPermission(currentUser, 'catalog:manage')) {
            return sendJson(res, 403, { error: 'تسجيل موديلات الأجهزة مخصص لصلاحية إدارة الكتالوج' });
          }
          const body = await readJsonBody(req);
          const item = db.saveDeviceCatalogItem(body, currentUser);
          return sendJson(res, 201, { item, items: db.listDeviceCatalog() });
        }

        const catalogItemMatch = pathname.match(/^\/api\/catalog\/items\/([^/]+)$/);
        if (catalogItemMatch && method === 'PUT') {
          if (!hasPermission(currentUser, 'catalog:manage')) {
            return sendJson(res, 403, { error: 'تعديل موديلات الأجهزة مخصص لصلاحية إدارة الكتالوج' });
          }
          const body = await readJsonBody(req);
          const item = db.saveDeviceCatalogItem(
            { ...body, id: decodeURIComponent(catalogItemMatch[1]) },
            currentUser
          );
          return sendJson(res, 200, { item, items: db.listDeviceCatalog() });
        }

        if (catalogItemMatch && method === 'DELETE') {
          if (!hasPermission(currentUser, 'catalog:manage')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حذف موديلات الأجهزة' });
          }
          db.deleteDeviceCatalogItem(decodeURIComponent(catalogItemMatch[1]), currentUser);
          return sendJson(res, 200, { ok: true, items: db.listDeviceCatalog() });
        }

        // Wired Network Auto-Monitor & LAN Discovery Endpoints
        if (pathname === '/api/network/status' && method === 'GET') {
          const monitorState = wiredMonitor
            ? await wiredMonitor.getMonitorState()
            : { autoWatchEnabled: false, scanningNow: false, interfaces: [], defaultGatewayIp: null, defaultInterface: null };
          const knownScanId = urlObj.searchParams.get('knownScanId') || '';
          const latestMeta = knownScanId ? db.getLatestNetworkScanMeta() : null;
          const latestScanUnchanged = Boolean(
            knownScanId && latestMeta && latestMeta.id === knownScanId
          );
          return sendJson(res, 200, {
            monitorState,
            ...(latestScanUnchanged
              ? { latestScanUnchanged: true }
              : { latestScan: db.getLatestNetworkScan() }),
            recentScans: db.listRecentNetworkScans(10),
            savedRanges: db.listSavedIpRanges(),
          });
        }

        if (pathname === '/api/network/ranges' && method === 'GET') {
          return sendJson(res, 200, { ranges: db.listSavedIpRanges() });
        }

        if (pathname === '/api/network/ranges' && method === 'POST') {
          if (!hasPermission(currentUser, 'network:scan')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حفظ نطاقات الشبكة' });
          }
          const body = await readJsonBody(req);
          const ranges = db.saveIpRange(body, currentUser);
          return sendJson(res, 201, { ranges });
        }

        const deleteRangeMatch = pathname.match(/^\/api\/network\/ranges\/([^/]+)$/);
        if (deleteRangeMatch && method === 'DELETE') {
          if (!hasPermission(currentUser, 'network:scan')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حذف نطاقات الشبكة' });
          }
          const ranges = db.deleteIpRange(decodeURIComponent(deleteRangeMatch[1]), currentUser);
          return sendJson(res, 200, { ranges });
        }

        const deleteScanRangeMatch = pathname.match(/^\/api\/network\/scans\/([^/]+)\/range$/);
        if (deleteScanRangeMatch && method === 'DELETE') {
          if (!hasPermission(currentUser, 'network:scan')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حذف نطاقات الشبكة' });
          }
          const rangeKey = urlObj.searchParams.get('rangeKey') || '';
          const result = db.deleteScannedIpRange(
            decodeURIComponent(deleteScanRangeMatch[1]),
            rangeKey,
            currentUser
          );
          return sendJson(res, 200, result);
        }

        if (pathname === '/api/network/auto-watch' && method === 'PUT') {
          if (!hasPermission(currentUser, 'network:scan')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية التحكم بالمسح التلقائي للشبكة' });
          }
          const body = await readJsonBody(req);
          const enabled = wiredMonitor
            ? wiredMonitor.setAutoWatchEnabled(Boolean(body.enabled))
            : false;
          return sendJson(res, 200, { autoWatchEnabled: enabled });
        }

        if (pathname === '/api/network/scan' && method === 'POST') {
          if (!hasPermission(currentUser, 'network:scan')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية تنفيذ مسح الشبكة' });
          }
          if (!wiredMonitor) {
            return sendJson(res, 400, { error: 'مراقب الشبكة غير مفعّل' });
          }
          const body = await readJsonBody(req);
          const scan = await wiredMonitor.runManualScan({
            preferredInterface: body.interfaceName,
            customRanges: Array.isArray(body.ranges) ? body.ranges : [],
            scanMode: body.scanMode === 'deep' ? 'deep' : 'fast',
            spanAllBetween: Boolean(body.spanAllBetween),
            includeOverlappingSubnets: body.includeOverlappingSubnets !== false,
            triggerType:
              Array.isArray(body.ranges) && body.ranges.length > 0
                ? 'manual_range'
                : body.triggerType === 'auto_wired'
                ? 'auto_wired'
                : 'manual',
            actor: currentUser,
          });
          return sendJson(res, 200, {
            scan,
            recentScans: db.listRecentNetworkScans(10),
          });
        }

        if (pathname === '/api/network/test-connection' && method === 'POST') {
          if (!hasPermission(currentUser, 'network:scan')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية فحص الاتصال بالمضيف البعيد' });
          }
          const body = await readJsonBody(req);
          const result = await testRemoteHostConnection({
            computerName: body.computerName,
            port: body.port ?? null,
            traceRoute: Boolean(body.traceRoute),
            timeoutMs: body.timeoutMs ?? 2500,
          });
          db.logAction(
            currentUser,
            'NETWORK_REMOTE_TEST',
            `فحص اتصال مضيف بعيد: ${result.computerName} (${result.remoteAddress || 'غير محلول'})${
              result.remotePort ? `:${result.remotePort}` : ''
            } — Ping: ${result.pingSucceeded ? 'True' : 'False'}${
              result.rttMs != null ? ` (${Math.round(result.rttMs)} ms)` : ''
            }`
          );
          return sendJson(res, 200, { result });
        }

        const networkDevMatch = pathname.match(/^\/api\/network\/devices\/([^/]+)$/);
        if (networkDevMatch && method === 'PATCH') {
          if (!hasPermission(currentUser, 'workspace:design')) {
            return sendJson(res, 403, { error: 'يتطلب صلاحية التصميم لتحديث موقع الجهاز' });
          }
          const body = await readJsonBody(req);
          const scan = db.updateDiscoveredDeviceMapping(
            decodeURIComponent(networkDevMatch[1]),
            body,
            currentUser
          );
          return sendJson(res, 200, { scan });
        }

        // Exported Reports Archive Routes (محفوظات التقارير المُصدّرة)
        if (pathname === '/api/reports/archive' && method === 'GET') {
          if (!hasPermission(currentUser, 'bom:view')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية عرض محفوظات التقارير' });
          }
          const entityIdParam = urlObj.searchParams.get('entityId');
          const limitParam = urlObj.searchParams.get('limit');
          const entries = db.listExportedReports({
            entityId: entityIdParam && entityIdParam !== 'all' ? entityIdParam : null,
            limit: limitParam ? Number(limitParam) : 100,
          });
          return sendJson(res, 200, { entries });
        }

        if (pathname === '/api/reports/archive' && method === 'POST') {
          if (!hasPermission(currentUser, 'bom:view')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حفظ التقارير المُصدّرة في المحفوظات' });
          }
          const body = await readJsonBody(req);
          const entry = db.saveExportedReport(body, currentUser);
          return sendJson(res, 201, { entry });
        }

        const reportArchiveMatch = pathname.match(/^\/api\/reports\/archive\/([^/]+)$/);
        if (reportArchiveMatch && method === 'DELETE') {
          if (!hasPermission(currentUser, 'bom:view')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حذف التقارير من المحفوظات' });
          }
          const result = db.deleteExportedReport(decodeURIComponent(reportArchiveMatch[1]), currentUser);
          return sendJson(res, 200, result);
        }

        // Field Survey & Site Handover Forms Routes (نماذج المسح الميداني وتسليم المواقع والختم الرقمي)
        if (pathname === '/api/handover-forms' && method === 'GET') {
          if (!hasPermission(currentUser, 'bom:view')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية عرض نماذج المسح الميداني وتسليم المواقع' });
          }
          const entityIdParam = urlObj.searchParams.get('entityId');
          const limitParam = urlObj.searchParams.get('limit');
          const records = db.listHandoverForms({
            entityId: entityIdParam && entityIdParam !== 'all' ? entityIdParam : null,
            limit: limitParam ? Number(limitParam) : 100,
          });
          return sendJson(res, 200, { records });
        }

        if (pathname === '/api/handover-forms' && method === 'POST') {
          if (!hasPermission(currentUser, 'bom:view')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حفظ نماذج المسح الميداني وتسليم المواقع' });
          }
          const body = await readJsonBody(req);
          const record = db.saveHandoverForm(body, currentUser);
          return sendJson(res, 201, { record });
        }

        const handoverMatch = pathname.match(/^\/api\/handover-forms\/([^/]+)$/);
        if (handoverMatch && method === 'DELETE') {
          if (!hasPermission(currentUser, 'bom:view')) {
            return sendJson(res, 403, { error: 'ليس لديك صلاحية حذف نماذج المسح الميداني' });
          }
          const result = db.deleteHandoverForm(decodeURIComponent(handoverMatch[1]), currentUser);
          return sendJson(res, 200, result);
        }

        // Admin Routes (require users:manage)
        if (pathname.startsWith('/api/admin/')) {
          if (!hasPermission(currentUser, 'users:manage')) {
            return sendJson(res, 403, { error: 'هذه العملية مخصصة لمدير النظام (Admin) فقط' });
          }

          if (pathname === '/api/admin/users' && method === 'GET') {
            return sendJson(res, 200, { users: db.listUsers() });
          }

          if (pathname === '/api/admin/users' && method === 'POST') {
            const body = await readJsonBody(req);
            const user = db.createUser(body, currentUser);
            return sendJson(res, 201, { user });
          }

          const userPatchMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
          if (userPatchMatch && method === 'PATCH') {
            const body = await readJsonBody(req);
            const user = db.updateUser(decodeURIComponent(userPatchMatch[1]), body, currentUser);
            return sendJson(res, 200, { user });
          }

          if (userPatchMatch && method === 'DELETE') {
            db.deleteUser(decodeURIComponent(userPatchMatch[1]), currentUser);
            return sendJson(res, 200, { ok: true });
          }

          if (pathname === '/api/admin/roles' && method === 'GET') {
            return sendJson(res, 200, db.listRolesAndPermissions());
          }

          const rolePermMatch = pathname.match(/^\/api\/admin\/roles\/([^/]+)\/permissions$/);
          if (rolePermMatch && method === 'PUT') {
            const body = await readJsonBody(req);
            const data = db.updateRolePermissions(
              decodeURIComponent(rolePermMatch[1]),
              Array.isArray(body.permissions) ? body.permissions : [],
              currentUser
            );
            return sendJson(res, 200, data);
          }

          if (pathname === '/api/admin/audit' && method === 'GET') {
            return sendJson(res, 200, { logs: db.listAuditLogs(80) });
          }
        }

        return sendJson(res, 404, { error: 'API endpoint not found' });
      }

      // Optional static file serving when built in production
      if (fs.existsSync(DIST_DIR)) {
        const cleanPath = pathname === '/' ? '/index.html' : pathname;
        const resolved = path.join(DIST_DIR, cleanPath);
        if (resolved.startsWith(DIST_DIR) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          const ext = path.extname(resolved);
          const mimeMap = {
            '.html': 'text/html; charset=utf-8',
            '.js': 'application/javascript; charset=utf-8',
            '.css': 'text/css; charset=utf-8',
            '.svg': 'image/svg+xml',
            '.png': 'image/png',
          };
          res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream' });
          return fs.createReadStream(resolved).pipe(res);
        }
      }

      res.writeHead(404);
      res.end('Not found');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Server error';
      return sendJson(res, 400, { error: msg });
    }
  });

  if (wiredMonitor) {
    server.on('close', () => wiredMonitor.stop());
  }

  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = new NetPlanDatabase();
  const server = createNetPlanServer(db);
  server.listen(PORT, () => {
    console.log(`[NetPlan SQLite API] running at http://localhost:${PORT} (DB: ${db.dbPath})`);
  });
}
