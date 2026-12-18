import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NetPlanDatabase } from '../db.mjs';
import { createNetPlanServer } from '../index.mjs';
import {
  analyzeIpRangesAndOverlaps,
  buildSubnetProbeIps,
  cidrToInterval,
  classifyDiscoveredDevice,
  detectDeviceOperatingSystem,
  formatTestNetConnectionDetailed,
  lookupMacVendor,
  matchCatalogPresetForDevice,
  normalizeMac,
  parseAndExpandIpRanges,
  probeTcpAlive,
  sanitizeRemoteHostInput,
  testRemoteHostConnection,
} from '../networkScanner.mjs';

const tempDirs = [];

function createTempDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'netplan-sqlite-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'netplan-test.db');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('SQLite Persistence & RBAC (admin, user)', () => {
  it('seeds admin & user roles, authenticates hashed passwords, and enforces user lifecycle rules', () => {
    const db = new NetPlanDatabase(':memory:');
    try {
      const rolesInfo = db.listRolesAndPermissions();
      expect(rolesInfo.roles.map((r) => r.name)).toEqual(['admin', 'user']);

      const badLogin = db.authenticateUser('admin', 'wrongpass');
      expect(badLogin.error).toBeTruthy();

      const adminLogin = db.authenticateUser('admin', 'admin123');
      expect(adminLogin.token).toBeTruthy();
      expect(adminLogin.user?.role).toBe('admin');
      expect(adminLogin.user?.permissions).toContain('users:manage');
      expect(adminLogin.user?.permissions).toContain('facility:create');

      const userLogin = db.authenticateUser('user', 'user123');
      expect(userLogin.token).toBeTruthy();
      expect(userLogin.user?.role).toBe('user');
      expect(userLogin.user?.permissions).toContain('workspace:design');
      expect(userLogin.user?.permissions).not.toContain('users:manage');
      expect(userLogin.user?.permissions).not.toContain('facility:create');

      const eng = db.createUser(
        {
          username: 'eng_ali',
          fullName: 'م. علي الشهري',
          password: 'secret99',
          role: 'user',
        },
        adminLogin.user
      );
      expect(eng.role).toBe('user');

      const engLogin = db.authenticateUser('eng_ali', 'secret99');
      expect(db.getSessionUser(engLogin.token)?.username).toBe('eng_ali');

      const promoted = db.updateUser(eng.id, { role: 'admin', isActive: false }, adminLogin.user);
      expect(promoted.role).toBe('admin');
      expect(promoted.isActive).toBe(false);
      expect(db.getSessionUser(engLogin.token)).toBeNull();
    } finally {
      db.close();
    }
  });

  it('persists entities, sub-facilities, floors, rooms, desks, devices, and cables on disk across DB reopen', () => {
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    const admin = db1.authenticateUser('admin', 'admin123').user;

    db1.saveEntityWorkspace(
      {
        facility: {
          organizationName: 'وزارة التعليم',
          facilityName: 'المجمع التعليمي الشمالي',
          siteCode: 'MOE',
          facilityType: 'مبنى حكومي',
          facilitiesCount: 2,
          totalFloors: 2,
          city: 'الرياض',
          address: 'العليا',
          contactEngineer: 'م. فهد',
          contactPhone: '0501234567',
          referenceNumber: 'MOE-99',
          notes: 'ربط فايبر بين المبنيين',
          creationMethod: 'autoLayout',
          createdAtIso: new Date().toISOString(),
        },
        subFacilities: [
          { id: 'sf-1', name: 'المبنى الإداري', code: 'B1', floorsCount: 1 },
          { id: 'sf-2', name: 'مبنى الخدمات', code: 'B2', floorsCount: 1 },
        ],
        activeSubFacilityId: 'sf-1',
        sites: [
          {
            id: 'fl-1',
            subFacilityId: 'sf-1',
            floorNumber: 1,
            siteCode: 'MOE-B1-GF',
            name: 'الدور الأرضي',
            plannedRoomsCount: 2,
            plannedDesksCount: 2,
            floorplanUrl: null,
            floorplanOpacity: 0.95,
            pixelsPerMeter: 25,
            rooms: [{ id: 'rm-1', name: 'قسم تقنية المعلومات', x: 100, y: 100, width: 220, height: 180 }],
            desks: [
              {
                id: 'dk-1',
                name: 'مكتب 1',
                roomId: 'rm-1',
                x: 150,
                y: 160,
                width: 44,
                height: 24,
                rotationDeg: 0,
                requiredJacks: 2,
              },
            ],
            elements: [
              {
                id: 'sw-1',
                type: 'switch',
                name: 'SW-01',
                x: 120,
                y: 120,
                ports: 24,
                isPoe: true,
                poeBudgetWatts: 370,
                manufacturer: 'Cisco',
                modelName: 'Catalyst C9200L-24P-4G',
              },
              {
                id: 'jk-1',
                type: 'wallJack',
                name: 'MOE-R1-P01',
                x: 150,
                y: 180,
                jackVariant: 'dual',
                connectedSwitchId: 'sw-1',
              },
            ],
            cables: [
              {
                id: 'cb-1',
                sourceSwitchId: 'sw-1',
                targetElementId: 'jk-1',
                waypoints: [{ x: 120, y: 180 }],
                cableType: 'Cat6A',
                color: '#7c3aed',
              },
            ],
            walls: [{ id: 'wl-1', x1: 90, y1: 90, x2: 320, y2: 90 }],
          },
          {
            id: 'fl-2',
            subFacilityId: 'sf-2',
            floorNumber: 1,
            siteCode: 'MOE-B2-GF',
            name: 'الدور الأرضي',
            plannedRoomsCount: 1,
            plannedDesksCount: 1,
            floorplanUrl: null,
            floorplanOpacity: 0.95,
            pixelsPerMeter: 25,
            rooms: [],
            desks: [],
            elements: [],
            cables: [],
            walls: [],
          },
        ],
        activeSiteId: 'fl-1',
        layers: {
          showWifiCoverage: true,
          showCableLengths: true,
          showGrid: true,
          showFloorplan: true,
        },
        snapToGrid: true,
      },
      admin,
      { createNew: true, actionName: 'ENTITY_CREATE' }
    );
    db1.close();

    const db2 = new NetPlanDatabase(dbPath);
    try {
      const restored = db2.getActiveWorkspace();
      expect(restored).not.toBeNull();
      expect(restored.facility.organizationName).toBe('وزارة التعليم');
      expect(restored.subFacilities).toHaveLength(2);
      expect(restored.sites).toHaveLength(2);
      expect(restored.sites[0].rooms).toHaveLength(1);
      expect(restored.sites[0].desks[0].roomId).toBe('rm-1');
      expect(restored.sites[0].elements[0].manufacturer).toBe('Cisco');
      expect(restored.sites[0].cables[0].cableType).toBe('Cat6A');
      expect(restored.sites[0].cables[0].color).toBe('#7c3aed');
      expect(restored.sites[0].walls).toHaveLength(1);
    } finally {
      db2.close();
    }
  });

  it('enforces HTTP API 401/403 RBAC between admin and user roles', async () => {
    const db = new NetPlanDatabase(':memory:');
    const server = createNetPlanServer(db);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const unauthRes = await fetch(`${baseUrl}/api/workspace`);
      expect(unauthRes.status).toBe(401);

      const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      expect(adminLoginRes.status).toBe(200);
      const { token: adminToken } = await adminLoginRes.json();

      const adminUsersRes = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(adminUsersRes.status).toBe(200);

      const createEntityRes = await fetch(`${baseUrl}/api/entities`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          facility: {
            organizationName: 'هيئة اختبار',
            facilityName: 'مبنى أ',
            siteCode: 'TST',
            facilityType: 'مقر إداري',
            facilitiesCount: 1,
            totalFloors: 1,
            city: 'الرياض',
            address: '',
            contactEngineer: '',
            contactPhone: '',
            referenceNumber: '',
            notes: '',
            creationMethod: 'blank',
            createdAtIso: new Date().toISOString(),
          },
          subFacilities: [{ id: 'sf-t1', name: 'مرفق 1', code: 'B1', floorsCount: 1 }],
          activeSubFacilityId: 'sf-t1',
          sites: [
            {
              id: 'fl-t1',
              subFacilityId: 'sf-t1',
              floorNumber: 1,
              siteCode: 'TST-GF',
              name: 'الدور الأرضي',
              plannedRoomsCount: 1,
              plannedDesksCount: 1,
              floorplanUrl: null,
              floorplanOpacity: 0.95,
              pixelsPerMeter: 25,
              rooms: [],
              desks: [],
              elements: [],
              cables: [],
              walls: [],
            },
          ],
          activeSiteId: 'fl-t1',
          layers: {
            showWifiCoverage: true,
            showCableLengths: true,
            showGrid: true,
            showFloorplan: true,
          },
          snapToGrid: true,
        }),
      });
      expect(createEntityRes.status).toBe(201);

      const userLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'user', password: 'user123' }),
      });
      const { token: userToken } = await userLoginRes.json();

      const forbiddenAdmin = await fetch(`${baseUrl}/api/admin/users`, {
        headers: { Authorization: `Bearer ${userToken}` },
      });
      expect(forbiddenAdmin.status).toBe(403);

      const forbiddenCreateEntity = await fetch(`${baseUrl}/api/entities`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({
          facility: {
            organizationName: 'X',
            facilityName: 'Y',
            siteCode: 'X',
            facilityType: 'أخرى',
          },
          subFacilities: [],
          sites: [],
        }),
      });
      expect(forbiddenCreateEntity.status).toBe(403);

      const canvasSaveRes = await fetch(`${baseUrl}/api/workspace/canvas`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${userToken}`,
        },
        body: JSON.stringify({
          activeSubFacilityId: 'sf-t1',
          activeSiteId: 'fl-t1',
          snapToGrid: true,
          sites: [
            {
              id: 'fl-t1',
              plannedRoomsCount: 1,
              plannedDesksCount: 1,
              rooms: [{ id: 'rm-u1', name: 'غرفة User', x: 80, y: 80, width: 200, height: 160 }],
              desks: [],
              elements: [],
              cables: [],
              walls: [],
            },
          ],
        }),
      });
      expect(canvasSaveRes.status).toBe(200);
      expect(db.getActiveWorkspace()?.sites[0].rooms[0].name).toBe('غرفة User');

      // Logout clears the session token in SQLite & records LOGOUT audit entry
      const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userToken}` },
      });
      expect(logoutRes.status).toBe(200);
      const afterLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${userToken}` },
      });
      expect(afterLogoutMe.status).toBe(401);
      expect(db.listAuditLogs(5).some((l) => l.action === 'LOGOUT')).toBe(true);
    } finally {
      server.close();
      db.close();
    }
  });

  it('registers device types & models in SQLite for dropdowns, enforces catalog RBAC, and persists network scans & MAC mappings', async () => {
    expect(lookupMacVendor('00:00:0c:aa:bb:cc')).toBe('Cisco Systems');
    expect(lookupMacVendor('78-45-58-11-22-33')).toBe('Ubiquiti (UniFi)');
    expect(normalizeMac('78-45-58-11-22-33')).toBe('78:45:58:11:22:33');
    expect(buildSubnetProbeIps('192.168.10.25', '192.168.10.25/24', 5)).toEqual([
      '192.168.10.1',
      '192.168.10.2',
      '192.168.10.3',
      '192.168.10.4',
      '192.168.10.5',
    ]);

    const db = new NetPlanDatabase(':memory:');
    const server = createNetPlanServer(db, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const adminToken = (
        await (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: 'admin', password: 'admin123' }),
          })
        ).json()
      ).token;

      const userToken = (
        await (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: 'user', password: 'user123' }),
          })
        ).json()
      ).token;

      // User cannot register custom catalog types/models (403)
      const forbiddenType = await fetch(`${baseUrl}/api/catalog/types`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({ label: 'جدار حماية', code: 'firewall', baseElementType: 'switch' }),
      });
      expect(forbiddenType.status).toBe(403);

      // Admin registers a new type + model -> appears in GET /api/catalog
      const typeRes = await fetch(`${baseUrl}/api/catalog/types`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ label: 'جدار حماية (Firewall)', code: 'firewall', baseElementType: 'switch' }),
      });
      expect(typeRes.status).toBe(201);

      const itemRes = await fetch(`${baseUrl}/api/catalog/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          type: 'firewall',
          manufacturer: 'Fortinet',
          modelName: 'FortiGate 60F',
          partNumber: 'FG-60F',
          specsSummary: '10× GE RJ45, Deep Packet Inspection',
          warrantyYears: 3,
          defaultPorts: 24,
          defaultIsPoe: false,
        }),
      });
      expect(itemRes.status).toBe(201);
      const createdItemId = (await itemRes.json()).item.id;

      const catRes = await fetch(`${baseUrl}/api/catalog`, {
        headers: { Authorization: `Bearer ${userToken}` },
      });
      expect(catRes.status).toBe(200);
      const catData = await catRes.json();
      expect(catData.types.some((t) => t.code === 'firewall')).toBe(true);
      expect(catData.items.some((i) => i.modelName === 'FortiGate 60F')).toBe(true);

      // Save a wired scan & map discovered device location -> remembered across subsequent scans by MAC
      const savedScan = db.saveNetworkScan({
        triggerType: 'auto_wired',
        interfaceName: 'en2',
        subnetCidr: '10.10.1.0/24',
        gatewayIp: '10.10.1.1',
        gatewayMac: '00:00:0c:aa:bb:cc',
        localIp: '10.10.1.50',
        startedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
        devices: [
          {
            ipAddress: '10.10.1.1',
            macAddress: '00:00:0c:aa:bb:cc',
            hostname: 'core-gw.local',
            vendor: 'Cisco Systems',
            interfaceName: 'en2',
            isGateway: true,
            isLocalHost: false,
            isWired: true,
            rttMs: 1.2,
            hops: 1,
          },
          {
            ipAddress: '10.10.1.88',
            macAddress: '78:45:58:aa:11:22',
            hostname: 'ap-lobby.local',
            vendor: 'Ubiquiti (UniFi)',
            interfaceName: 'en2',
            isGateway: false,
            isLocalHost: false,
            isWired: true,
            rttMs: 2.8,
            hops: 0,
          },
        ],
      });

      const targetDev = savedScan.devices.find((d) => d.ipAddress === '10.10.1.88');
      const mapRes = await fetch(`${baseUrl}/api/network/devices/${targetDev.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
        body: JSON.stringify({
          catalogEntryId: createdItemId,
          assignedFloorId: 'fl-1',
          assignedRoomId: 'rm-lobby',
        }),
      });
      expect(mapRes.status).toBe(200);

      const mappings = db.getDiscoveredDeviceMappingsByMac();
      expect(mappings.get('78:45:58:aa:11:22')?.assignedRoomId).toBe('rm-lobby');
      expect(mappings.get('78:45:58:aa:11:22')?.catalogEntryId).toBe(createdItemId);
    } finally {
      server.close();
      db.close();
    }
  });

  it('expands manual IP ranges, persists saved ranges in SQLite, and retains L3 subnetRange/byIp mappings', async () => {
    const expanded = parseAndExpandIpRanges([
      { label: 'شبكة 177', fromIp: '177.12.3.20', toIp: '177.12.3.23' },
      { label: 'شبكة 11', fromIp: '11.1.100.30', toIp: '11.1.100.33' },
      { fromIp: '10.20.30.40' },
    ]);

    expect(expanded.normalizedRanges).toHaveLength(3);
    expect(expanded.expandedIps.map((item) => item.ip)).toEqual([
      '177.12.3.20',
      '177.12.3.21',
      '177.12.3.22',
      '177.12.3.23',
      '11.1.100.30',
      '11.1.100.31',
      '11.1.100.32',
      '11.1.100.33',
      '10.20.30.40',
    ]);
    expect(expanded.expandedIps[4].rangeLabel).toBe('شبكة 11');
    expect(expanded.expandedIps[8].rangeLabel).toBe('10.20.30.40');

    expect(() =>
      parseAndExpandIpRanges([{ fromIp: '177.12.3.50', toIp: '177.12.3.10' }]),
    ).toThrow();
    expect(() =>
      parseAndExpandIpRanges([{ fromIp: '999.1.1.1', toIp: '999.1.1.5' }]),
    ).toThrow();
    expect(() =>
      parseAndExpandIpRanges([{ fromIp: '177.12.0.1', toIp: '177.12.5.1' }], 1024),
    ).toThrow();

    const db = new NetPlanDatabase(createTempDbPath());
    const server = createNetPlanServer(db, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      const adminToken = (await loginRes.json()).token;

      const saveRangeRes = await fetch(`${baseUrl}/api/network/ranges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          label: 'شبكة الفرع الثاني',
          fromIp: '177.12.3.1',
          toIp: '177.12.3.25',
          enabled: true,
        }),
      });
      expect(saveRangeRes.status).toBe(201);
      const savedBody = await saveRangeRes.json();
      expect(savedBody.ranges).toHaveLength(1);
      expect(savedBody.ranges[0].fromIp).toBe('177.12.3.1');
      expect(savedBody.ranges[0].toIp).toBe('177.12.3.25');

      const statusRes = await fetch(`${baseUrl}/api/network/status`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(statusRes.status).toBe(200);
      const statusBody = await statusRes.json();
      expect(statusBody.savedRanges).toHaveLength(1);
      expect(Array.isArray(statusBody.monitorState.interfaces)).toBe(true);

      const nowIso = new Date().toISOString();
      const savedScan = db.saveNetworkScan({
        triggerType: 'manual_range',
        interfaceName: 'en2',
        localIp: '177.12.3.22',
        subnetCidr: '177.12.3.20 - 177.12.3.25 + 11.1.100.30 - 11.1.100.35',
        ranges: [
          { label: 'نطاق 177', fromIp: '177.12.3.20', toIp: '177.12.3.25' },
          { label: 'نطاق 11', fromIp: '11.1.100.30', toIp: '11.1.100.35' },
        ],
        gatewayIp: '177.12.3.1',
        startedAt: nowIso,
        completedAt: nowIso,
        devices: [
          {
            ipAddress: '11.1.100.33',
            macAddress: '',
            vendor: 'جهاز عبر موجه L3 (ICMP)',
            inferredCategory: 'router',
            hostname: 'branch-core-11',
            interfaceName: 'en2',
            subnetRange: '11.1.100.30 - 11.1.100.35',
            isGateway: false,
            isLocalHost: false,
            isWired: true,
            rttMs: 4.5,
            hops: 1,
          },
        ],
      });

      expect(savedScan.ranges).toHaveLength(2);
      expect(savedScan.devices[0].subnetRange).toBe('11.1.100.30 - 11.1.100.35');

      const patchRes = await fetch(
        `${baseUrl}/api/network/devices/${savedScan.devices[0].id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            assignedFloorId: 'fl-2',
            assignedRoomId: 'rm-noc-11',
          }),
        },
      );
      expect(patchRes.status).toBe(200);

      const { byIp } = db.getDiscoveredDeviceMappings();
      expect(byIp.get('11.1.100.33')?.assignedRoomId).toBe('rm-noc-11');
      expect(byIp.get('11.1.100.33')?.assignedFloorId).toBe('fl-2');

      const delRangeRes = await fetch(
        `${baseUrl}/api/network/ranges/${encodeURIComponent(savedBody.ranges[0].id)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        },
      );
      expect(delRangeRes.status).toBe(200);
      expect((await delRangeRes.json()).ranges).toHaveLength(0);
    } finally {
      server.close();
      db.close();
    }
  });

  it('registers computer & network printer specs in SQLite catalog and classifies discovered PCs/printers accurately', async () => {
    const db = new NetPlanDatabase(createTempDbPath());
    const server = createNetPlanServer(db, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      const adminToken = (await loginRes.json()).token;

      // Seeded types & items must include computer and printer models with extra specs
      const catInitRes = await fetch(`${baseUrl}/api/catalog`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(catInitRes.status).toBe(200);
      const catInit = await catInitRes.json();
      expect(catInit.types.some((t) => t.code === 'computer')).toBe(true);
      expect(catInit.types.some((t) => t.code === 'printer')).toBe(true);
      expect(catInit.items.some((i) => i.type === 'computer' && i.computerSpecs?.ramGb === 16)).toBe(
        true,
      );
      expect(
        catInit.items.some(
          (i) => i.type === 'printer' && i.printerSpecs?.protocols?.includes('RAW 9100'),
        ),
      ).toBe(true);

      // Register custom Computer & Network Printer via HTTP POST /api/catalog/items
      const customPcRes = await fetch(`${baseUrl}/api/catalog/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          type: 'computer',
          manufacturer: 'Dell',
          modelName: 'Latitude 5540 Laptop',
          partNumber: 'LAT-5540',
          warrantyYears: 3,
          computerSpecs: {
            cpu: 'Intel Core i7-1365U',
            ramGb: 32,
            storage: '1TB NVMe',
            os: 'Windows 11 Pro',
            nicSpeed: '1Gbps Ethernet + Wi-Fi 6E',
          },
        }),
      });
      expect(customPcRes.status).toBe(201);
      const customPc = (await customPcRes.json()).item;
      expect(customPc.baseElementType).toBe('computer');
      expect(customPc.computerSpecs?.ramGb).toBe(32);

      const customPrtRes = await fetch(`${baseUrl}/api/catalog/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          type: 'printer',
          manufacturer: 'Canon',
          modelName: 'imageRUNNER ADVANCE DX',
          partNumber: 'IR-ADV-4835',
          warrantyYears: 4,
          printerSpecs: {
            printTech: 'ليزر مؤسسي متعددة المهام (A3 MFP)',
            isColor: false,
            hasDuplexScanner: true,
            protocols: 'RAW 9100, IPP 631, LPD',
            nicSpeed: '1Gbps Ethernet',
          },
        }),
      });
      expect(customPrtRes.status).toBe(201);
      const customPrt = (await customPrtRes.json()).item;
      expect(customPrt.baseElementType).toBe('printer');
      expect(customPrt.printerSpecs?.hasDuplexScanner).toBe(true);

      // Verify MAC OUI + service fingerprint classification for Computers & Network Printers
      expect(lookupMacVendor('00:00:85:11:22:33')).toContain('Canon');
      expect(lookupMacVendor('14:fe:b5:aa:bb:cc')).toContain('Dell');

      const classifiedPrinter = classifyDiscoveredDevice({
        hostname: 'NPI-FINANCE-HP',
        vendor: lookupMacVendor('3c:d9:2b:01:02:03'),
        macAddress: '3c:d9:2b:01:02:03',
        openPorts: [80, 631, 9100],
        httpTitle: 'HP LaserJet Pro M404dn',
      });
      expect(classifiedPrinter.deviceCategory).toBe('printer');
      expect(classifiedPrinter.detectedServices).toContain('RAW-Print:9100');
      expect(classifiedPrinter.detectedServices).toContain('IPP:631');
      expect(classifiedPrinter.detectedDetails).toContain('HP LaserJet Pro M404dn');

      const classifiedPc = classifyDiscoveredDevice({
        hostname: 'DESKTOP-EMP-14',
        vendor: lookupMacVendor('14:fe:b5:aa:bb:cc'),
        macAddress: '14:fe:b5:aa:bb:cc',
        openPorts: [445, 3389],
      });
      expect(classifiedPc.deviceCategory).toBe('computer');
      expect(classifiedPc.detectedServices).toContain('RDP:3389');
      expect(classifiedPc.detectedServices).toContain('SMB:445');

      // Persist classified computer + printer in scan and verify hydration
      const ts = new Date().toISOString();
      const persistedScan = db.saveNetworkScan({
        triggerType: 'manual',
        interfaceName: 'en2',
        subnetCidr: '10.20.1.0/24',
        startedAt: ts,
        completedAt: ts,
        devices: [
          {
            ipAddress: '10.20.1.55',
            macAddress: '14:fe:b5:aa:bb:cc',
            hostname: 'DESKTOP-EMP-14',
            vendor: 'Dell Technologies',
            interfaceName: 'en2',
            subnetRange: '10.20.1.0/24',
            deviceCategory: classifiedPc.deviceCategory,
            detectedServices: classifiedPc.detectedServices,
            detectedDetails: classifiedPc.detectedDetails,
            isGateway: false,
            isLocalHost: false,
            isWired: true,
            rttMs: 1.2,
            hops: 0,
            catalogEntryId: customPc.id,
          },
          {
            ipAddress: '10.20.1.80',
            macAddress: '3c:d9:2b:01:02:03',
            hostname: 'NPI-FINANCE-HP',
            vendor: 'Hewlett Packard (HP)',
            interfaceName: 'en2',
            subnetRange: '10.20.1.0/24',
            deviceCategory: classifiedPrinter.deviceCategory,
            detectedServices: classifiedPrinter.detectedServices,
            detectedDetails: classifiedPrinter.detectedDetails,
            isGateway: false,
            isLocalHost: false,
            isWired: true,
            rttMs: 2.1,
            hops: 0,
            catalogEntryId: customPrt.id,
          },
        ],
      });

      const hydratedPc = persistedScan.devices.find((d) => d.ipAddress === '10.20.1.55');
      const hydratedPrt = persistedScan.devices.find((d) => d.ipAddress === '10.20.1.80');
      expect(hydratedPc?.deviceCategory).toBe('computer');
      expect(hydratedPc?.detectedServices).toContain('RDP:3389');
      expect(hydratedPrt?.deviceCategory).toBe('printer');
      expect(hydratedPrt?.detectedServices).toContain('RAW-Print:9100');
      expect(hydratedPrt?.detectedDetails).toContain('HP LaserJet Pro M404dn');
    } finally {
      server.close();
      db.close();
    }
  });

  it('sweeps full first-to-last subnet IPs, detects TCP-RST silent hosts, and retains dormant devices in SQLite', async () => {
    const fullSubnetIps = buildSubnetProbeIps('192.168.10.25', '192.168.10.25/24', 1024);
    expect(fullSubnetIps).toHaveLength(253);
    expect(fullSubnetIps[0]).toBe('192.168.10.1');
    expect(fullSubnetIps[fullSubnetIps.length - 1]).toBe('192.168.10.254');
    expect(fullSubnetIps.includes('192.168.10.25')).toBe(false);

    const rstProbe = await probeTcpAlive('127.0.0.1', [59997], 300);
    expect(rstProbe.tcpAlive).toBe(true);
    expect(rstProbe.rstPorts.includes(59997) || rstProbe.openPorts.includes(59997)).toBe(true);

    const db = new NetPlanDatabase(createTempDbPath());
    try {
      const ts = new Date().toISOString();
      const scan = db.saveNetworkScan({
        triggerType: 'manual',
        scanMode: 'fast',
        scannedIpsCount: 254,
        interfaceName: 'en2',
        subnetCidr: '192.168.10.0/24',
        startedAt: ts,
        completedAt: ts,
        devices: [
          {
            ipAddress: '192.168.10.40',
            macAddress: '14:fe:b5:00:11:22',
            hostname: 'WS-SILENT-WIN',
            vendor: 'Dell Technologies',
            interfaceName: 'en2',
            subnetRange: '192.168.10.0/24',
            deviceCategory: 'computer',
            deviceStatus: 'silent_idle',
            discoveryMethod: 'TCP-RST صامت (Ping محجوب)',
            isGateway: false,
            isLocalHost: false,
            isWired: true,
            rttMs: 1.4,
            hops: 0,
            assignedFloorId: 'fl-1',
            assignedRoomId: 'rm-3',
          },
        ],
      });

      expect(scan.scanMode).toBe('fast');
      expect(scan.scannedIpsCount).toBe(254);
      expect(scan.devices[0].deviceStatus).toBe('silent_idle');
      expect(scan.devices[0].discoveryMethod).toContain('TCP-RST');

      const knownMap = db.getLastKnownDevicesByIp();
      expect(knownMap.get('192.168.10.40')?.hostname).toBe('WS-SILENT-WIN');
      expect(knownMap.get('192.168.10.40')?.assignedRoomId).toBe('rm-3');
    } finally {
      db.close();
    }
  });

  it('persists labelStyle offsets on rooms, desks, elements, cables, walls, annotations, and buildingSymbols across canvas saves and DB reopen', async () => {
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    const server = createNetPlanServer(db1, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const admin = db1.authenticateUser('admin', 'admin123').user;
      db1.saveEntityWorkspace(
        {
          facility: {
            organizationName: 'هيئة الاتصالات',
            facilityName: 'مبنى التحكم',
            siteCode: 'CTL',
            facilityType: 'مبنى حكومي',
            facilitiesCount: 1,
            totalFloors: 1,
            city: 'الرياض',
            address: 'الوسط',
            creationMethod: 'manual',
            createdAtIso: new Date().toISOString(),
          },
          subFacilities: [{ id: 'sf-lbl', name: 'المبنى الرئيسي', code: 'M1', floorsCount: 1 }],
          activeSubFacilityId: 'sf-lbl',
          sites: [
            {
              id: 'fl-lbl',
              subFacilityId: 'sf-lbl',
              floorNumber: 1,
              siteCode: 'CTL-M1-GF',
              name: 'الدور الأرضي',
              plannedRoomsCount: 1,
              plannedDesksCount: 1,
              floorplanUrl: null,
              floorplanOpacity: 0.9,
              pixelsPerMeter: 20,
              rooms: [],
              desks: [],
              elements: [],
              cables: [],
              walls: [],
            },
          ],
          activeSiteId: 'fl-lbl',
          layers: {
            showWifiCoverage: true,
            showCableLengths: true,
            showGrid: true,
            showFloorplan: true,
          },
          snapToGrid: true,
        },
        admin,
        { createNew: true, actionName: 'ENTITY_CREATE' },
      );

      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      const adminToken = (await loginRes.json()).token;

      const saveRes = await fetch(`${baseUrl}/api/workspace/canvas`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          activeSubFacilityId: 'sf-lbl',
          activeSiteId: 'fl-lbl',
          snapToGrid: true,
          sites: [
            {
              id: 'fl-lbl',
              plannedRoomsCount: 1,
              plannedDesksCount: 1,
              pixelsPerMeter: 20,
              rooms: [
                {
                  id: 'rm-lbl',
                  name: 'غرفة الخوادم',
                  x: 80,
                  y: 80,
                  width: 300,
                  height: 240,
                  labelStyle: { visible: true, offsetX: 24, offsetY: -16 },
                },
              ],
              desks: [
                {
                  id: 'dk-lbl',
                  name: 'مكتب شبكة 1',
                  roomId: 'rm-lbl',
                  x: 130,
                  y: 140,
                  width: 44,
                  height: 24,
                  rotationDeg: 0,
                  requiredJacks: 2,
                  labelStyle: { visible: true, offsetX: 12, offsetY: 10 },
                },
              ],
              elements: [
                {
                  id: 'sw-lbl',
                  type: 'switch',
                  name: 'SW-CTL-01',
                  x: 140,
                  y: 180,
                  scale: 0.3,
                  labelStyle: { visible: true, offsetX: -32, offsetY: 18, orientation: 'vertical' },
                },
                {
                  id: 'jk-lbl',
                  type: 'wallJack',
                  name: 'CTL-R1-P01',
                  x: 240,
                  y: 180,
                  scale: 0.3,
                  connectedSwitchId: 'sw-lbl',
                },
                {
                  id: 'fb-lbl',
                  type: 'fiber',
                  name: 'ODF-SM-01',
                  x: 260,
                  y: 220,
                  scale: 0.3,
                  rotationDeg: 135,
                  fiberRole: 'odf',
                  cableType: 'SMF_OS2',
                  fiberCoreCount: 24,
                  fiberConnector: 'LC',
                },
              ],
              cables: [
                {
                  id: 'cb-lbl',
                  sourceSwitchId: 'sw-lbl',
                  targetElementId: 'jk-lbl',
                  waypoints: [],
                  cableType: 'Cat6A',
                  labelStyle: { offsetX: 28, offsetY: -22 },
                },
                {
                  id: 'cb-fiber-lbl',
                  sourceSwitchId: 'sw-lbl',
                  targetElementId: 'fb-lbl',
                  waypoints: [],
                  cableType: 'MMF_OM4',
                  color: '#c026d3',
                },
                {
                  id: 'cb-cat8-lbl',
                  sourceSwitchId: 'sw-lbl',
                  targetElementId: 'jk-lbl',
                  waypoints: [],
                  cableType: 'Cat8_2',
                },
                {
                  id: 'cb-cat5e-lbl',
                  sourceSwitchId: 'sw-lbl',
                  targetElementId: 'jk-lbl',
                  waypoints: [],
                  cableType: 'Cat5e',
                },
              ],
              walls: [
                {
                  id: 'wl-lbl',
                  x1: 80,
                  y1: 280,
                  x2: 280,
                  y2: 280,
                  labelStyle: { offsetX: -18, offsetY: 26 },
                },
              ],
              annotations: [
                {
                  id: 'ann-lbl',
                  kind: 'note',
                  text: 'ملاحظة مهمة',
                  x: 220,
                  y: 120,
                  width: 140,
                  height: 50,
                  rotationDeg: 45,
                },
              ],
              buildingSymbols: [
                {
                  id: 'sym-lbl',
                  symbolType: 'electrical_panel',
                  name: 'لوحة رئيسية',
                  x: 310,
                  y: 220,
                  width: 28,
                  height: 32,
                  rotationDeg: 0,
                  labelStyle: { visible: true, offsetX: 19, offsetY: -25 },
                },
              ],
            },
          ],
        }),
      });
      expect(saveRes.status).toBe(200);
    } finally {
      server.close();
      db1.close();
    }

    // Reopen fresh SQLite instance to verify persisted label positions survive full restart
    const db2 = new NetPlanDatabase(dbPath);
    try {
      const restored = db2.getActiveWorkspace();
      const site = restored.sites[0];
      expect(site.rooms[0].labelStyle).toEqual({ visible: true, offsetX: 24, offsetY: -16 });
      expect(site.desks[0].labelStyle).toEqual({ visible: true, offsetX: 12, offsetY: 10 });
      expect(site.elements.find((e) => e.id === 'sw-lbl')?.labelStyle).toEqual({
        visible: true,
        offsetX: -32,
        offsetY: 18,
        orientation: 'vertical',
      });
      const restoredFiber = site.elements.find((e) => e.id === 'fb-lbl');
      expect(restoredFiber?.type).toBe('fiber');
      expect(restoredFiber?.rotationDeg).toBe(135);
      expect(restoredFiber?.fiberRole).toBe('odf');
      expect(restoredFiber?.cableType).toBe('SMF_OS2');
      expect(restoredFiber?.fiberCoreCount).toBe(24);
      expect(restoredFiber?.fiberConnector).toBe('LC');
      expect(site.cables[0].labelStyle).toEqual({ offsetX: 28, offsetY: -22 });
      expect(site.cables.find((c) => c.id === 'cb-fiber-lbl')?.cableType).toBe('MMF_OM4');
      expect(site.cables.find((c) => c.id === 'cb-cat8-lbl')?.cableType).toBe('Cat8_2');
      expect(site.cables.find((c) => c.id === 'cb-cat5e-lbl')?.cableType).toBe('Cat5e');
      expect(site.walls[0].labelStyle).toEqual({ offsetX: -18, offsetY: 26 });
      expect(site.annotations).toHaveLength(1);
      expect(site.annotations?.[0].text).toBe('ملاحظة مهمة');
      expect(site.annotations?.[0].rotationDeg).toBe(45);
      expect(site.buildingSymbols).toHaveLength(1);
      expect(site.buildingSymbols?.[0].labelStyle).toEqual({
        visible: true,
        offsetX: 19,
        offsetY: -25,
      });
    } finally {
      db2.close();
    }
  });

  it('persists cross-floor connections in SQLite linking Floor 2 endpoints to a Floor 1 Cabinet/Switch', async () => {
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    const admin = db1.authenticateUser('admin', 'admin123').user;
    const server = createNetPlanServer(db1, { corsOrigin: '*' });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      db1.saveEntityWorkspace(
        {
          facility: {
            organizationName: 'شرطة منطقة المدينة المنورة',
            facilityName: 'مبنى العمليات الرئيسي',
            siteCode: 'XF',
            facilityType: 'مبنى أمني',
            facilitiesCount: 1,
            totalFloors: 2,
            city: 'المدينة المنورة',
            address: 'المركزية',
            creationMethod: 'manual',
            createdAtIso: new Date().toISOString(),
          },
          subFacilities: [{ id: 'sf-xf', name: 'المبنى الرئيسي', code: 'B1', floorsCount: 2 }],
          activeSubFacilityId: 'sf-xf',
          sites: [
            {
              id: 'fl-xf-1',
              subFacilityId: 'sf-xf',
              floorNumber: 1,
              siteCode: 'XF-1',
              name: 'الدور الأرضي',
              plannedRoomsCount: 1,
              plannedDesksCount: 0,
              floorplanUrl: null,
              floorplanOpacity: 0.95,
              pixelsPerMeter: 25,
              rooms: [],
              desks: [],
              elements: [],
              cables: [],
              walls: [],
            },
            {
              id: 'fl-xf-2',
              subFacilityId: 'sf-xf',
              floorNumber: 2,
              siteCode: 'XF-2',
              name: 'الدور الأول',
              plannedRoomsCount: 1,
              plannedDesksCount: 0,
              floorplanUrl: null,
              floorplanOpacity: 0.95,
              pixelsPerMeter: 25,
              rooms: [],
              desks: [],
              elements: [],
              cables: [],
              walls: [],
            },
          ],
          activeSiteId: 'fl-xf-1',
          layers: {
            showWifiCoverage: true,
            showCableLengths: true,
            showGrid: true,
            showFloorplan: true,
          },
          snapToGrid: true,
        },
        admin,
        { createNew: true, actionName: 'ENTITY_CREATE' }
      );

      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      const loginJson = await loginRes.json();

      const saveRes = await fetch(`${baseUrl}/api/workspace/canvas`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${loginJson.token}`,
        },
        body: JSON.stringify({
          activeSubFacilityId: 'sf-xf',
          activeSiteId: 'fl-xf-2',
          snapToGrid: true,
          sites: [
            {
              id: 'fl-xf-1',
              plannedRoomsCount: 1,
              plannedDesksCount: 0,
              pixelsPerMeter: 25,
              rooms: [],
              desks: [],
              walls: [],
              cables: [],
              elements: [
                { id: 'rack-f1', type: 'rack', name: 'MDF-R1', x: 180, y: 180, rackCode: 'R1', rackUnits: 42 },
                { id: 'sw-f1', type: 'switch', name: 'SW-CORE-1', x: 220, y: 190, rackId: 'rack-f1', ports: 48, isPoe: true },
              ],
            },
            {
              id: 'fl-xf-2',
              plannedRoomsCount: 1,
              plannedDesksCount: 0,
              pixelsPerMeter: 25,
              rooms: [],
              desks: [],
              walls: [],
              elements: [
                {
                  id: 'jack-f2',
                  type: 'wallJack',
                  name: 'XF-R1-P01',
                  x: 520,
                  y: 260,
                  jackVariant: 'dual',
                  connectedSwitchId: 'sw-f1',
                },
                {
                  id: 'ap-f2',
                  type: 'wifiAp',
                  name: 'AP-F2-01',
                  x: 420,
                  y: 340,
                  connectedSwitchId: 'rack-f1',
                },
              ],
              cables: [
                {
                  id: 'c-xf-1',
                  sourceSwitchId: 'sw-f1',
                  targetElementId: 'jack-f2',
                  waypoints: [{ x: 220, y: 260 }],
                  cableType: 'Cat6A',
                },
                {
                  id: 'c-xf-2',
                  sourceSwitchId: 'rack-f1',
                  targetElementId: 'ap-f2',
                  waypoints: [{ x: 180, y: 340 }],
                  cableType: 'Cat6',
                },
              ],
              buildingSymbols: [
                {
                  id: 'riser-f2',
                  symbolType: 'riser_shaft',
                  name: 'صاعد الكابلات',
                  x: 210,
                  y: 200,
                  width: 30,
                  height: 30,
                  rotationDeg: 0,
                },
              ],
            },
          ],
        }),
      });
      expect(saveRes.status).toBe(200);
    } finally {
      server.close();
      db1.close();
    }

    const db2 = new NetPlanDatabase(dbPath);
    try {
      const restored = db2.getActiveWorkspace();
      const fl2 = restored.sites.find((s) => s.id === 'fl-xf-2');
      expect(fl2?.cables).toHaveLength(2);
      expect(fl2?.cables.find((c) => c.id === 'c-xf-1')?.sourceSwitchId).toBe('sw-f1');
      expect(fl2?.cables.find((c) => c.id === 'c-xf-2')?.sourceSwitchId).toBe('rack-f1');
      expect(fl2?.elements.find((e) => e.id === 'jack-f2')?.connectedSwitchId).toBe('sw-f1');
      expect(fl2?.elements.find((e) => e.id === 'ap-f2')?.connectedSwitchId).toBe('rack-f1');
    } finally {
      db2.close();
    }
  });

  it('expands CIDR/shorthand/contiguous ranges from first to last, detects overlapping & adjacent networks + multi-IP MAC conflicts, and persists overlapAnalysis in SQLite', () => {
    // 1. Expand CIDR, Arabic numerals, and contiguous span between First Range -> Last Range
    const cidrExpanded = parseAndExpandIpRanges([
      { label: 'نطاق IP أول', fromIp: '١٩٢.١٦٨.١.٢٥٣-٢٥٤' },
      { label: 'نطاق IP أخير', fromIp: '192.168.2.0/30' },
    ], 1024, { spanAllBetween: true });

    const ips = cidrExpanded.expandedIps.map((x) => x.ip);
    // Covers 192.168.1.253, 192.168.1.254, gap (.1.255 & .2.0), and .2.1, .2.2
    expect(ips).toContain('192.168.1.253');
    expect(ips).toContain('192.168.1.255');
    expect(ips).toContain('192.168.2.0');
    expect(ips).toContain('192.168.2.2');

    // 2. Overlap analysis across entered ranges, saved ranges, NIC subnet, OS route, ARP neighbor & multi-IP MAC
    const overlappedParse = parseAndExpandIpRanges([
      { label: 'شبكة الإدارة', fromIp: '10.10.1.1', toIp: '10.10.1.30' },
      { label: 'شبكة الطابعات', fromIp: '10.10.1.20', toIp: '10.10.1.50' },
    ]);
    expect(overlappedParse.ipRangeMembership.get('10.10.1.25')).toEqual([
      'شبكة الإدارة',
      'شبكة الطابعات',
    ]);

    const analysis = analyzeIpRangesAndOverlaps({
      normalizedRanges: overlappedParse.normalizedRanges,
      savedRanges: [{ label: 'السيرفرات المحفوظة', fromIp: '10.10.1.40', toIp: '10.10.1.60' }],
      interfaces: [
        {
          name: 'en0',
          hardwarePort: 'Ethernet',
          isWired: true,
          connected: true,
          ipAddresses: [{ ipAddress: '10.10.1.10', cidr: '10.10.1.10/24' }],
        },
      ],
      routeSubnets: [
        { ...cidrToInterval('172.16.50.0/24'), gatewayOrIface: '10.10.1.1 (en0)' },
      ],
      arpEntries: [
        { ipAddress: '10.10.1.25', macAddress: '00:1a:a1:aa:bb:cc', interfaceName: 'en0' },
        { ipAddress: '192.168.99.1', macAddress: '00:1a:a1:aa:bb:cc', interfaceName: 'en0' },
      ],
      devices: [
        { ipAddress: '10.10.1.25', macAddress: '00:1a:a1:aa:bb:cc', vendor: 'Cisco Systems', subnetRange: 'شبكة الإدارة', deviceStatus: 'active' },
        { ipAddress: '192.168.99.1', macAddress: '00:1a:a1:aa:bb:cc', vendor: 'Cisco Systems', subnetRange: '192.168.99.0/24', deviceStatus: 'active' },
      ],
      ipRangeMembership: overlappedParse.ipRangeMembership,
      autoScannedSubnets: new Set(['10.10.1.0/24']),
      spanCovered: false,
    });

    expect(analysis.overlappingIpsCount).toBe(11); // .20 .. .30
    expect(analysis.firstIp).toBe('10.10.1.1');
    expect(analysis.lastIp).toBe('10.10.1.50');
    expect(analysis.rangeOverlaps.some((r) => r.kind === 'partial_overlap' && r.overlapCount === 11)).toBe(true);
    expect(analysis.rangeOverlaps.some((r) => r.kind === 'saved_range_overlap')).toBe(true);
    expect(analysis.rangeOverlaps.some((r) => r.kind === 'nic_subnet_overlap')).toBe(true);
    expect(analysis.discoveredAdjacentSubnets.some((s) => s.cidr === '172.16.50.0/24' && s.source === 'os_route')).toBe(true);
    expect(analysis.discoveredAdjacentSubnets.some((s) => s.cidr === '192.168.99.0/24' && s.source === 'arp_neighbor')).toBe(true);
    expect(analysis.macMultiIpConflicts).toHaveLength(1);
    expect(analysis.macMultiIpConflicts[0].ipAddresses).toEqual(['10.10.1.25', '192.168.99.1']);
    expect(analysis.overlappingDeviceIps).toContain('10.10.1.25');
    expect(analysis.overlappingDeviceIps).toContain('192.168.99.1');

    // 3. Persist scan with overlapAnalysis in SQLite & reopen from disk
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    try {
      const nowIso = new Date().toISOString();
      db1.saveNetworkScan({
        triggerType: 'manual_range',
        scanMode: 'deep',
        scannedIpsCount: 50,
        interfaceName: 'en0',
        subnetCidr: '10.10.1.1 - 10.10.1.50',
        gatewayIp: '10.10.1.1',
        ranges: [{ label: 'شبكة الإدارة', fromIp: '10.10.1.1', toIp: '10.10.1.30' }],
        overlapAnalysis: analysis,
        startedAt: nowIso,
        completedAt: nowIso,
        devices: [],
      });
    } finally {
      db1.close();
    }

    const db2 = new NetPlanDatabase(dbPath);
    try {
      const restoredScan = db2.getLatestNetworkScan();
      expect(restoredScan?.overlapAnalysis?.overlappingIpsCount).toBe(11);
      expect(restoredScan?.overlapAnalysis?.macMultiIpConflicts).toHaveLength(1);
      expect(
        restoredScan?.overlapAnalysis?.discoveredAdjacentSubnets.some((s) => s.cidr === '192.168.99.0/24')
      ).toBe(true);
    } finally {
      db2.close();
    }
  });

  it('persists cross-building Switch-to-Switch cable with extensionMethod and interBuildingMeters in SQLite', () => {
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    let savedEntityId;

    try {
      const workspace = db1.saveEntityWorkspace(
        {
          createNew: true,
          facility: {
            organizationName: 'شرطة منطقة المدينة المنورة',
            facilityName: 'مجمع مراكز الشرطة',
            siteCode: 'POL',
            facilityType: 'مجمع أمني',
            facilitiesCount: 2,
            totalFloors: 2,
            city: 'المدينة المنورة',
          },
          subFacilities: [
            { id: 'sub-hq', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 1 },
            { id: 'sub-gate', name: 'مبنى البوابة', code: 'GT', floorsCount: 1 },
          ],
          activeSubFacilityId: 'sub-gate',
          activeSiteId: 'fl-gate-1',
          sites: [
            {
              id: 'fl-hq-1',
              subFacilityId: 'sub-hq',
              floorNumber: 1,
              siteCode: 'HQ-1',
              name: 'الدور الأرضي - الرئيسي',
              plannedRoomsCount: 1,
              plannedDesksCount: 1,
              floorplanUrl: null,
              floorplanOpacity: 0.9,
              pixelsPerMeter: 25,
              rooms: [],
              desks: [],
              walls: [],
              annotations: [],
              buildingSymbols: [],
              elements: [
                { id: 'sw-hq-core', type: 'switch', name: 'CORE-SW-HQ', x: 120, y: 120, ports: 48, isPoe: true },
              ],
              cables: [],
            },
            {
              id: 'fl-gate-1',
              subFacilityId: 'sub-gate',
              floorNumber: 1,
              siteCode: 'GT-1',
              name: 'الدور الأرضي - البوابة',
              plannedRoomsCount: 1,
              plannedDesksCount: 1,
              floorplanUrl: null,
              floorplanOpacity: 0.9,
              pixelsPerMeter: 25,
              rooms: [],
              desks: [],
              walls: [],
              annotations: [],
              buildingSymbols: [],
              elements: [
                {
                  id: 'sw-gate-edge',
                  type: 'switch',
                  name: 'EDGE-SW-GATE',
                  x: 360,
                  y: 220,
                  ports: 24,
                  isPoe: true,
                  connectedSwitchId: 'sw-hq-core',
                },
              ],
              cables: [
                {
                  id: 'cab-inter-1',
                  sourceSwitchId: 'sw-hq-core',
                  targetElementId: 'sw-gate-edge',
                  waypoints: [{ x: 180, y: 220 }],
                  cableType: 'SMF_OS2',
                  extensionMethod: 'underground_duct',
                  interBuildingMeters: 85,
                  color: '#f59e0b',
                },
              ],
            },
          ],
        },
        null
      );
      savedEntityId = workspace.entityId;
    } finally {
      db1.close();
    }

    const db2 = new NetPlanDatabase(dbPath);
    try {
      const reloaded = db2.getActiveWorkspace();
      expect(reloaded.entityId).toBe(savedEntityId);
      const gateFloor = reloaded.sites.find((s) => s.id === 'fl-gate-1');
      expect(gateFloor.cables).toHaveLength(1);
      const savedCable = gateFloor.cables[0];
      expect(savedCable.sourceSwitchId).toBe('sw-hq-core');
      expect(savedCable.targetElementId).toBe('sw-gate-edge');
      expect(savedCable.cableType).toBe('SMF_OS2');
      expect(savedCable.extensionMethod).toBe('underground_duct');
      expect(savedCable.interBuildingMeters).toBe(85);
      expect(savedCable.color).toBe('#f59e0b');
    } finally {
      db2.close();
    }
  });

  it('persists merged room zoneKind/outlinePoints and returns multi-site cabling totals in /api/entities/report-summary', async () => {
    const dbPath = createTempDbPath();
    const db = new NetPlanDatabase(dbPath);

    const outlinePoints = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 200, y: 100 },
      { x: 200, y: 200 },
      { x: 0, y: 200 },
    ];

    db.saveEntityWorkspace(
      {
        createNew: true,
        facility: {
          organizationName: 'شرطة منطقة المدينة المنورة',
          facilityName: 'قطاع القيادة الميداني',
          siteCode: 'CMD',
          facilityType: 'مبنى أمني',
          facilitiesCount: 2,
          totalFloors: 2,
          city: 'المدينة المنورة',
        },
        subFacilities: [
          { id: 'sub-cmd-1', name: 'مبنى العمليات', code: 'OP', floorsCount: 1 },
          { id: 'sub-cmd-2', name: 'مبنى المساندة', code: 'SP', floorsCount: 1 },
        ],
        activeSubFacilityId: 'sub-cmd-1',
        activeSiteId: 'fl-cmd-1',
        sites: [
          {
            id: 'fl-cmd-1',
            subFacilityId: 'sub-cmd-1',
            floorNumber: 1,
            siteCode: 'OP-1',
            name: 'الأرضي - العمليات',
            plannedRoomsCount: 1,
            plannedDesksCount: 0,
            floorplanUrl: null,
            floorplanOpacity: 0.9,
            pixelsPerMeter: 25,
            rooms: [
              {
                id: 'rm-merged-corr',
                name: 'ممر العمليات الرئيسي',
                x: 100,
                y: 100,
                width: 200,
                height: 200,
                zoneKind: 'corridor',
                outlinePoints,
              },
            ],
            desks: [],
            walls: [],
            annotations: [],
            buildingSymbols: [],
            elements: [
              { id: 'sw-cmd-core', type: 'switch', name: 'CORE-CMD', x: 120, y: 120, ports: 24 },
              { id: 'jk-cmd-1', type: 'wallJack', name: 'J1', x: 220, y: 120 },
            ],
            cables: [
              {
                id: 'c-local',
                sourceSwitchId: 'sw-cmd-core',
                targetElementId: 'jk-cmd-1',
                waypoints: [],
                cableType: 'Cat6',
              },
            ],
          },
          {
            id: 'fl-cmd-2',
            subFacilityId: 'sub-cmd-2',
            floorNumber: 1,
            siteCode: 'SP-1',
            name: 'الأرضي - المساندة',
            plannedRoomsCount: 0,
            plannedDesksCount: 0,
            floorplanUrl: null,
            floorplanOpacity: 0.9,
            pixelsPerMeter: 25,
            rooms: [],
            desks: [],
            walls: [],
            annotations: [],
            buildingSymbols: [],
            elements: [{ id: 'sw-sp-1', type: 'switch', name: 'SW-SP', x: 120, y: 120, ports: 24 }],
            cables: [
              {
                id: 'c-fiber-inter',
                sourceSwitchId: 'sw-cmd-core',
                targetElementId: 'sw-sp-1',
                waypoints: [],
                cableType: 'SMF_OS2',
                extensionMethod: 'underground_duct',
                interBuildingMeters: 50,
              },
            ],
          },
        ],
      },
      null
    );

    const server = createNetPlanServer(db, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const ws = db.getActiveWorkspace();
      const restoredRoom = ws.sites.find((s) => s.id === 'fl-cmd-1').rooms[0];
      expect(restoredRoom.zoneKind).toBe('corridor');
      expect(restoredRoom.outlinePoints).toEqual(outlinePoints);

      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      const { token } = await loginRes.json();

      const reportRes = await fetch(`${baseUrl}/api/entities/report-summary`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(reportRes.status).toBe(200);
      const body = await reportRes.json();
      expect(Array.isArray(body.entities)).toBe(true);
      const cmdRow = body.entities.find((e) => e.siteCode === 'CMD');
      expect(cmdRow).toBeTruthy();
      expect(cmdRow.sitesCount).toBe(2);
      expect(cmdRow.floorsCount).toBe(2);
      expect(cmdRow.cablesCount).toBe(2);
      // Local copper: 100px / 25 * 1.15 = 4.6m
      expect(cmdRow.copperMeters).toBeCloseTo(4.6, 1);
      // Cross-building fiber: 50m * 1.15 = 57.5m
      expect(cmdRow.fiberMeters).toBeCloseTo(57.5, 1);
      expect(cmdRow.totalCableMeters).toBeCloseTo(62.1, 1);
    } finally {
      await new Promise((resolve) => server.close(() => resolve()));
      db.close();
    }
  });

  it('persists inter-building campus building coordinates (campusX/campusY/notes) and cable campusWaypoints round-trip in SQLite', () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);
    db.seedDefaults();

    const waypoints = [
      { x: 640, y: 210 },
      { x: 520, y: 310 },
    ];

    const fl1 = {
      id: 'fl-cmp-1',
      subFacilityId: 'sub-cmp-1',
      floorNumber: 1,
      siteCode: 'ADM-1',
      name: 'الأرضي - الإدارة',
      plannedRoomsCount: 0,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [
        { id: 'sw-adm', type: 'switch', name: 'CORE-ADM', x: 120, y: 120, ports: 24 },
      ],
      cables: [],
    };
    const fl2 = {
      id: 'fl-cmp-2',
      subFacilityId: 'sub-cmp-2',
      floorNumber: 1,
      siteCode: 'LAB-1',
      name: 'الأرضي - المعامل',
      plannedRoomsCount: 0,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [
        { id: 'sw-lab', type: 'switch', name: 'SW-LAB', x: 140, y: 120, ports: 24 },
      ],
      cables: [
        {
          id: 'c-cmp-link',
          sourceSwitchId: 'sw-adm',
          targetElementId: 'sw-lab',
          waypoints: [{ x: 100, y: 120 }],
          campusWaypoints: waypoints,
          cableType: 'SMF_OS2',
          extensionMethod: 'underground_duct',
          interBuildingMeters: 75,
        },
      ],
    };

    const admSub = {
      id: 'sub-cmp-1',
      name: 'مبنى الإدارة',
      code: 'ADM',
      floorsCount: 1,
      notes: 'غرفة MDF في الدور الأرضي',
      campusX: 910,
      campusY: 220,
      campusWidth: 300,
    };
    const labSub = {
      id: 'sub-cmp-2',
      name: 'مبنى المعامل',
      code: 'LAB',
      floorsCount: 1,
      notes: 'غرفة IDF متصلة بمسار HDPE',
      campusX: 210,
      campusY: 360,
      campusWidth: 280,
    };

    db.saveEntityWorkspace(
      {
        createNew: true,
        facility: {
          organizationName: 'جامعة التطوير',
          facilityName: 'الحرم الهندسي',
          facilityType: 'شركة / مبنى إداري',
          siteCode: 'CMP',
          facilitiesCount: 2,
          totalFloors: 2,
        },
        subFacilities: [admSub, labSub],
        activeSubFacilityId: 'sub-cmp-1',
        activeSiteId: 'fl-cmp-2',
        sites: [fl1, fl2],
      },
      null
    );

    db.close();

    // Reopen SQLite database from disk and verify round-trip fields
    db = new NetPlanDatabase(dbPath);
    const loaded = db.getActiveWorkspace();
    const restoredAdm = loaded.subFacilities.find((s) => s.id === 'sub-cmp-1');
    const restoredLab = loaded.subFacilities.find((s) => s.id === 'sub-cmp-2');
    expect(restoredAdm.campusX).toBe(910);
    expect(restoredAdm.campusY).toBe(220);
    expect(restoredAdm.campusWidth).toBe(300);
    expect(restoredAdm.notes).toBe('غرفة MDF في الدور الأرضي');
    expect(restoredLab.campusX).toBe(210);
    expect(restoredLab.campusY).toBe(360);

    const restoredCable = loaded.sites
      .find((s) => s.id === 'fl-cmp-2')
      .cables.find((c) => c.id === 'c-cmp-link');
    expect(restoredCable.campusWaypoints).toEqual(waypoints);
    expect(restoredCable.cableType).toBe('SMF_OS2');
    expect(restoredCable.extensionMethod).toBe('underground_duct');
    expect(restoredCable.interBuildingMeters).toBe(75);

    // Verify incremental saveCanvasOnly updates subFacilities campus coords, sort_order, and cable campusWaypoints too
    db.saveCanvasOnly(
      {
        subFacilities: [
          { ...restoredLab, code: 'B1' },
          { ...restoredAdm, code: 'B2', campusX: 980, campusY: 260 },
        ],
        sites: [
          fl1,
          {
            ...fl2,
            cables: [
              {
                ...restoredCable,
                campusWaypoints: [{ x: 600, y: 290 }],
              },
            ],
          },
        ],
      },
      null
    );
    const afterCanvasSave = db.getActiveWorkspace();
    expect(afterCanvasSave.subFacilities.map((s) => s.id)).toEqual(['sub-cmp-2', 'sub-cmp-1']);
    expect(afterCanvasSave.subFacilities.map((s) => s.code)).toEqual(['B1', 'B2']);
    expect(afterCanvasSave.subFacilities.find((s) => s.id === 'sub-cmp-1').campusX).toBe(980);
    expect(afterCanvasSave.subFacilities.find((s) => s.id === 'sub-cmp-1').campusY).toBe(260);
    expect(
      afterCanvasSave.sites.find((s) => s.id === 'fl-cmp-2').cables[0].campusWaypoints
    ).toEqual([{ x: 600, y: 290 }]);

    db.close();
  });

  it('persists buildingFootprint, subFacility exteriorWidthM/DepthM, room elevationLevel, and element roomId across saveCanvasOnly and restarts', () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);
    db.seedDefaults();

    const customFp = {
      x: 180,
      y: 120,
      width: 600,
      height: 400,
      name: 'مسطح مبنى L',
      outlinePoints: [
        { x: 0, y: 0 },
        { x: 600, y: 0 },
        { x: 600, y: 200 },
        { x: 300, y: 200 },
        { x: 300, y: 400 },
        { x: 0, y: 400 },
      ],
    };

    const floor = {
      id: 'fl-fp-1',
      subFacilityId: 'sub-fp-1',
      floorNumber: 1,
      siteCode: 'FP-GF',
      name: 'الدور الأرضي',
      plannedRoomsCount: 2,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.95,
      pixelsPerMeter: 25,
      buildingFootprint: customFp,
      rooms: [
        { id: 'rm-base', name: 'الاستقبال', x: 200, y: 140, width: 240, height: 180, elevationLevel: 0 },
        { id: 'rm-top', name: 'غرفة علوية', x: 220, y: 160, width: 140, height: 120, elevationLevel: 1 },
      ],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [
        { id: 'sw-fp-1', type: 'switch', name: 'SW-01', x: 240, y: 180, ports: 24, roomId: 'rm-base' },
      ],
      cables: [],
    };

    const sub = {
      id: 'sub-fp-1',
      name: 'المبنى الرئيسي',
      code: 'B1',
      floorsCount: 1,
      mapX: 520,
      mapY: 360,
      exteriorWidthM: 24,
      exteriorDepthM: 16,
      exteriorRotationDeg: 15,
    };

    db.saveEntityWorkspace(
      {
        createNew: true,
        facility: {
          organizationName: 'هيئة الاختبار',
          facilityName: 'مقر المسطح',
          facilityType: 'مقر إداري',
          siteCode: 'FP',
          facilitiesCount: 1,
          totalFloors: 1,
        },
        subFacilities: [sub],
        activeSubFacilityId: sub.id,
        activeSiteId: floor.id,
        sites: [floor],
      },
      null
    );

    // Incremental saveCanvasOnly with buildingFootprint omitted (undefined) must preserve existing footprint AND exterior dimensions!
    const { buildingFootprint: _omit, ...floorWithoutFpField } = floor;
    db.saveCanvasOnly(
      {
        activeSubFacilityId: sub.id,
        activeSiteId: floor.id,
        subFacilities: [sub],
        sites: [floorWithoutFpField],
      },
      null
    );

    db.close();
    db = new NetPlanDatabase(dbPath);
    const loaded = db.getActiveWorkspace();

    const loadedFloor = loaded.sites.find((s) => s.id === 'fl-fp-1');
    const loadedSub = loaded.subFacilities.find((s) => s.id === 'sub-fp-1');
    expect(loadedFloor.buildingFootprint).toEqual(customFp);
    expect(loadedSub.exteriorWidthM).toBe(24);
    expect(loadedSub.exteriorDepthM).toBe(16);
    expect(loadedSub.exteriorRotationDeg).toBe(15);
    expect(loadedFloor.rooms.find((r) => r.id === 'rm-top').elevationLevel).toBe(1);
    expect(loadedFloor.elements.find((e) => e.id === 'sw-fp-1').roomId).toBe('rm-base');

    db.close();
  });

  it('persists reordered sub_facilities sort_order, sequential codes (B1-B2-B3), names, and slot positions across saveCanvasOnly and DB reopen', () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);

    const subs = [
      { id: 'sub-ord-1', name: 'المبنى الأول', code: 'B1', floorsCount: 1, mapX: 300, mapY: 200, campusX: 200, campusY: 180 },
      { id: 'sub-ord-2', name: 'المبنى الثاني', code: 'B2', floorsCount: 1, mapX: 700, mapY: 200, campusX: 600, campusY: 180 },
      { id: 'sub-ord-3', name: 'المبنى الثالث', code: 'B3', floorsCount: 1, mapX: 1100, mapY: 200, campusX: 1000, campusY: 180 },
    ];
    const floors = subs.map((s, idx) => ({
      id: `fl-ord-${idx + 1}`,
      subFacilityId: s.id,
      floorNumber: 1,
      name: `الدور الأرضي ${idx + 1}`,
      siteCode: `ORD-${s.code}`,
      floorplanUrl: null,
      pixelsPerMeter: 25,
      plannedRoomsCount: 2,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [],
      cables: [],
    }));

    db.saveEntityWorkspace(
      {
        createNew: true,
        facility: {
          organizationName: 'اختبار التسلسل',
          facilityName: 'مجمع المباني',
          facilityType: 'مقر إداري',
          siteCode: 'ORD',
          facilitiesCount: 3,
          totalFloors: 3,
        },
        subFacilities: subs,
        activeSubFacilityId: 'sub-ord-1',
        activeSiteId: 'fl-ord-1',
        sites: floors,
      },
      null
    );

    // Reorder: sub-ord-3 moves to #1 (B1) at slot #1 coords; sub-ord-1 -> #2 (B2); sub-ord-2 -> #3 (B3)
    const reordered = [
      { ...subs[2], name: 'المبنى الثالث المحدث', code: 'B1', mapX: 300, campusX: 200 },
      { ...subs[0], code: 'B2', mapX: 700, campusX: 600 },
      { ...subs[1], code: 'B3', mapX: 1100, campusX: 1000 },
    ];

    db.saveCanvasOnly(
      {
        activeSubFacilityId: 'sub-ord-3',
        activeSiteId: 'fl-ord-3',
        subFacilities: reordered,
        sites: floors,
      },
      null
    );

    db.close();
    db = new NetPlanDatabase(dbPath);
    const loaded = db.getActiveWorkspace();

    expect(loaded.subFacilities.map((s) => `${s.id}:${s.code}`)).toEqual([
      'sub-ord-3:B1',
      'sub-ord-1:B2',
      'sub-ord-2:B3',
    ]);
    expect(loaded.subFacilities[0].name).toBe('المبنى الثالث المحدث');
    expect(loaded.subFacilities[0]).toMatchObject({ mapX: 300, campusX: 200 });
    expect(loaded.subFacilities[1]).toMatchObject({ mapX: 700, campusX: 600 });
    expect(loaded.subFacilities[2]).toMatchObject({ mapX: 1100, campusX: 1000 });

    db.close();
  });

  it('persists cross-building cable interBuildingDirectionDeg and exteriorEntryPoint across saveCanvasOnly and DB reopen', () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);

    const subs = [
      { id: 'sub-cb-1', name: 'المبنى 1', code: 'B1', floorsCount: 1, mapX: 300, mapY: 300 },
      { id: 'sub-cb-2', name: 'المبنى 2', code: 'B2', floorsCount: 1, mapX: 500, mapY: 150 },
    ];
    const floors = [
      {
        id: 'fl-cb-1',
        subFacilityId: 'sub-cb-1',
        floorNumber: 1,
        name: 'الدور الأرضي 1',
        siteCode: 'CB-B1',
        floorplanUrl: null,
        pixelsPerMeter: 25,
        plannedRoomsCount: 1,
        rooms: [],
        desks: [],
        walls: [],
        annotations: [],
        buildingSymbols: [],
        elements: [{ id: 'sw-cb-1', type: 'switch', name: 'SW-1', x: 260, y: 220, ports: 24 }],
        cables: [
          {
            id: 'cab-cb-1',
            sourceSwitchId: 'sw-cb-2',
            targetElementId: 'sw-cb-1',
            waypoints: [{ x: 652, y: 220 }],
            cableType: 'SMF_OS2',
            extensionMethod: 'underground_duct',
            interBuildingMeters: 50,
            interBuildingDirectionDeg: 53,
            exteriorEntryPoint: { x: 652, y: 112 },
          },
        ],
      },
      {
        id: 'fl-cb-2',
        subFacilityId: 'sub-cb-2',
        floorNumber: 1,
        name: 'الدور الأرضي 2',
        siteCode: 'CB-B2',
        floorplanUrl: null,
        pixelsPerMeter: 25,
        plannedRoomsCount: 1,
        rooms: [],
        desks: [],
        walls: [],
        annotations: [],
        buildingSymbols: [],
        elements: [{ id: 'sw-cb-2', type: 'switch', name: 'SW-2', x: 260, y: 220, ports: 24 }],
        cables: [],
      },
    ];

    db.saveEntityWorkspace(
      {
        createNew: true,
        facility: {
          organizationName: 'اختبار الربط الخارجي',
          facilityName: 'مجمع الألياف',
          facilityType: 'مقر إداري',
          siteCode: 'CB',
          facilitiesCount: 2,
          totalFloors: 2,
        },
        subFacilities: subs,
        activeSubFacilityId: 'sub-cb-1',
        activeSiteId: 'fl-cb-1',
        sites: floors,
      },
      null
    );

    // Update direction & exterior entry point via incremental saveCanvasOnly
    const updatedFloors = floors.map((fl) =>
      fl.id === 'fl-cb-1'
        ? {
            ...fl,
            cables: [
              {
                ...fl.cables[0],
                interBuildingMeters: 68,
                interBuildingDirectionDeg: 135,
                exteriorEntryPoint: { x: 652, y: 492 },
              },
            ],
          }
        : fl
    );

    db.saveCanvasOnly(
      {
        activeSubFacilityId: 'sub-cb-1',
        activeSiteId: 'fl-cb-1',
        subFacilities: subs,
        sites: updatedFloors,
      },
      null
    );

    db.close();
    db = new NetPlanDatabase(dbPath);
    const loaded = db.getActiveWorkspace();
    const loadedCable = loaded.sites.find((s) => s.id === 'fl-cb-1').cables[0];

    expect(loadedCable.interBuildingMeters).toBe(68);
    expect(loadedCable.interBuildingDirectionDeg).toBe(135);
    expect(loadedCable.exteriorEntryPoint).toEqual({ x: 652, y: 492 });

    db.close();
  });

  it('persists room door opening configuration (side, offsetRatio, widthMeters, swing, hinge, kind) across saveCanvasOnly and DB reopen', () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);

    const sub = { id: 'sub-rm-door', name: 'مبنى الغرف', code: 'B1', floorsCount: 1 };
    const floor = {
      id: 'fl-rm-door',
      subFacilityId: sub.id,
      floorNumber: 1,
      name: 'الدور الأرضي',
      siteCode: 'RD-B1',
      floorplanUrl: null,
      pixelsPerMeter: 25,
      plannedRoomsCount: 1,
      rooms: [
        {
          id: 'rm-d-1',
          name: 'غرفة الاجتماعات',
          x: 200,
          y: 160,
          width: 240,
          height: 180,
          door: {
            side: 'bottom',
            offsetRatio: 0.5,
            widthMeters: 0.9,
            swing: 'inward',
            hinge: 'start',
            kind: 'single',
          },
        },
      ],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
      elements: [],
      cables: [],
    };

    db.saveEntityWorkspace(
      {
        createNew: true,
        facility: {
          organizationName: 'اختبار أبواب الغرف',
          facilityName: 'مبنى المكاتب',
          facilityType: 'مقر إداري',
          siteCode: 'RD',
          facilitiesCount: 1,
          totalFloors: 1,
        },
        subFacilities: [sub],
        activeSubFacilityId: sub.id,
        activeSiteId: floor.id,
        sites: [floor],
      },
      null
    );

    // Move door to right wall, offset 0.72, double door 1.6m outward
    const updatedFloor = {
      ...floor,
      rooms: [
        {
          ...floor.rooms[0],
          door: {
            side: 'right',
            offsetRatio: 0.72,
            widthMeters: 1.6,
            swing: 'outward',
            hinge: 'end',
            kind: 'double',
          },
        },
      ],
    };

    db.saveCanvasOnly(
      {
        activeSubFacilityId: sub.id,
        activeSiteId: floor.id,
        subFacilities: [sub],
        sites: [updatedFloor],
      },
      null
    );

    db.close();
    db = new NetPlanDatabase(dbPath);
    const loaded = db.getActiveWorkspace();
    const loadedRoom = loaded.sites.find((s) => s.id === 'fl-rm-door').rooms[0];

    expect(loadedRoom.door).toEqual({
      side: 'right',
      offsetRatio: 0.72,
      widthMeters: 1.6,
      swing: 'outward',
      hinge: 'end',
      kind: 'double',
    });

    db.close();
  });

  it('persists stairwell & multi-floor staircase properties (stairFloorsSpan, stairTurnDirection, stairTravelDirection, hasStairwellWalls) across DB reopen', () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);
    const sub = { id: 'sub-st-db', name: 'مبنى الدرج', code: 'B1', floorsCount: 3 };
    const floor = {
      id: 'fl-st-db',
      subFacilityId: sub.id,
      floorNumber: 1,
      name: 'الدور الأرضي',
      siteCode: 'ST-B1',
      floorplanUrl: null,
      pixelsPerMeter: 25,
      plannedRoomsCount: 0,
      rooms: [],
      desks: [],
      walls: [],
      annotations: [],
      buildingSymbols: [
        {
          id: 'bsym-well-1',
          symbolType: 'stairwell',
          name: 'بيت الدرج الرئيسي',
          x: 320,
          y: 240,
          width: 118,
          height: 92,
          rotationDeg: 90,
          stairFloorsSpan: 3,
          stairTurnDirection: 'ccw',
          stairTravelDirection: 'both',
          hasStairwellWalls: true,
        },
        {
          id: 'bsym-l-1',
          symbolType: 'staircase_l',
          name: 'درج زاوية L',
          x: 520,
          y: 240,
          width: 92,
          height: 92,
          rotationDeg: 270,
          stairFloorsSpan: 2,
          stairTurnDirection: 'cw',
          stairTravelDirection: 'up',
        },
      ],
      elements: [],
      cables: [],
    };

    db.saveEntityWorkspace(
      {
        createNew: true,
        facility: {
          organizationName: 'اختبار الدرج',
          facilityName: 'مبنى متعدد الأدوار',
          facilityType: 'مقر إداري',
          siteCode: 'ST',
          facilitiesCount: 1,
          totalFloors: 1,
        },
        subFacilities: [sub],
        activeSubFacilityId: sub.id,
        activeSiteId: floor.id,
        sites: [floor],
      },
      null
    );

    db.close();
    db = new NetPlanDatabase(dbPath);
    const loaded = db.getActiveWorkspace();
    const syms = loaded.sites[0].buildingSymbols;
    expect(syms).toHaveLength(2);
    expect(syms[0]).toMatchObject({
      symbolType: 'stairwell',
      stairFloorsSpan: 3,
      stairTurnDirection: 'ccw',
      stairTravelDirection: 'both',
      hasStairwellWalls: true,
      rotationDeg: 90,
    });
    expect(syms[1]).toMatchObject({
      symbolType: 'staircase_l',
      stairFloorsSpan: 2,
      stairTurnDirection: 'cw',
      stairTravelDirection: 'up',
      rotationDeg: 270,
    });
    db.close();
  });

  it('seeds expanded computers, printers, and switches in SQLite, recognizes them instantly during scanning, and persists element IP addresses', () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);
    const catalog = db.listDeviceCatalog();

    expect(catalog.filter((c) => c.type === 'computer').length).toBeGreaterThanOrEqual(15);
    expect(catalog.filter((c) => c.type === 'printer').length).toBeGreaterThanOrEqual(14);
    expect(catalog.filter((c) => c.type === 'switch').length).toBeGreaterThanOrEqual(20);

    // 1. Zebra barcode printer via MAC OUI + port 9100
    const zebraVendor = lookupMacVendor('ac:3f:a4:aa:bb:cc');
    expect(zebraVendor).toContain('Zebra');
    const zebraCls = classifyDiscoveredDevice({
      hostname: 'ZEBRA-PHARM-01',
      vendor: zebraVendor,
      macAddress: 'ac:3f:a4:aa:bb:cc',
      openPorts: [9100, 80],
      httpTitle: 'Zebra ZD421 Network Printer',
    });
    expect(zebraCls.deviceCategory).toBe('printer');
    const zebraMatch = matchCatalogPresetForDevice(
      {
        vendor: zebraVendor,
        deviceCategory: zebraCls.deviceCategory,
        detectedDetails: zebraCls.detectedDetails,
        hostname: 'ZEBRA-PHARM-01',
        httpTitle: 'Zebra ZD421 Network Printer',
      },
      catalog
    );
    expect(zebraMatch.catalogEntry?.id).toBe('prt-zebra-zd421-barcode');
    expect(zebraMatch.confidence).toBe('exact');

    // 2. Juniper EX2300 switch via MAC OUI + SSH/HTTP banner
    const junVendor = lookupMacVendor('2c:6b:f5:11:22:33');
    expect(junVendor).toContain('Juniper');
    const junCls = classifyDiscoveredDevice({
      hostname: 'SW-B2-EX2300',
      vendor: junVendor,
      macAddress: '2c:6b:f5:11:22:33',
      openPorts: [22, 443],
      httpTitle: 'Juniper EX2300-48P Junos OS',
    });
    expect(junCls.deviceCategory).toBe('switch');
    const junMatch = matchCatalogPresetForDevice(
      {
        vendor: junVendor,
        deviceCategory: junCls.deviceCategory,
        detectedDetails: junCls.detectedDetails,
        hostname: 'SW-B2-EX2300',
        httpTitle: 'Juniper EX2300-48P Junos OS',
      },
      catalog
    );
    expect(junMatch.catalogEntry?.id).toBe('sw-juniper-ex2300-48p');
    expect(junMatch.confidence).toBe('exact');

    // 3. Lenovo ThinkPad laptop via MAC OUI + SMB/RDP
    const lenVendor = lookupMacVendor('98:fa:9b:44:55:66');
    const lenCls = classifyDiscoveredDevice({
      hostname: 'LAPTOP-THINKPAD-T14',
      vendor: lenVendor,
      macAddress: '98:fa:9b:44:55:66',
      openPorts: [445, 3389],
    });
    expect(lenCls.deviceCategory).toBe('computer');
    const lenMatch = matchCatalogPresetForDevice(
      {
        vendor: lenVendor,
        deviceCategory: lenCls.deviceCategory,
        detectedDetails: lenCls.detectedDetails,
        hostname: 'LAPTOP-THINKPAD-T14',
      },
      catalog
    );
    expect(lenMatch.catalogEntry?.id).toBe('pc-lenovo-thinkpad-t14-g4');
    expect(lenMatch.confidence).toBe('exact');

    // 4. Persisting element ipAddress & scan recognizedModel through SQLite reopen
    const sub = { id: 'sub-ip', name: 'المبنى الرئيسي', code: 'HQ', floorsCount: 1 };
    const floor = {
      id: 'fl-ip-1',
      subFacilityId: sub.id,
      floorNumber: 1,
      siteCode: 'HQ-F1',
      name: 'الدور الأول',
      plannedRoomsCount: 1,
      plannedDesksCount: 0,
      floorplanUrl: null,
      floorplanOpacity: 0.9,
      pixelsPerMeter: 25,
      rooms: [],
      desks: [],
      elements: [
        {
          id: 'el-ip-sw',
          type: 'switch',
          name: 'SW-B2-EX2300',
          x: 200,
          y: 200,
          manufacturer: 'Juniper Networks',
          modelName: 'EX2300-48P 48-Port Gigabit PoE+',
          partNumber: 'EX2300-48P',
          serialOrMac: '2c:6b:f5:11:22:33',
          ipAddress: '10.10.20.5',
          ports: 48,
          isPoe: true,
        },
      ],
      cables: [],
      walls: [],
      annotations: [],
      buildingSymbols: [],
    };
    db.saveEntityWorkspace(
      {
        facility: {
          organizationName: 'هيئة تقنية',
          facilityName: 'مركز البيانات',
          facilityType: 'مقر إداري',
          siteCode: 'DC',
          facilitiesCount: 1,
          totalFloors: 1,
        },
        subFacilities: [sub],
        activeSubFacilityId: sub.id,
        activeSiteId: floor.id,
        sites: [floor],
      },
      null
    );

    const savedScan = db.saveNetworkScan({
      triggerType: 'manual',
      interfaceName: 'en0',
      subnetCidr: '10.10.20.0/24',
      devices: [
        {
          ipAddress: '10.10.20.5',
          macAddress: '2c:6b:f5:11:22:33',
          hostname: 'SW-B2-EX2300',
          vendor: junVendor,
          interfaceName: 'en0',
          deviceCategory: 'switch',
          catalogEntryId: junMatch.catalogEntry.id,
          isGateway: false,
          isLocalHost: false,
          isWired: true,
        },
      ],
    });
    expect(savedScan.devices[0].recognizedModel).toBe('EX2300-48P 48-Port Gigabit PoE+');
    expect(savedScan.devices[0].recognizedManufacturer).toBe('Juniper Networks');

    db.close();
    db = new NetPlanDatabase(dbPath);
    const loaded = db.getActiveWorkspace();
    expect(loaded.sites[0].elements[0].ipAddress).toBe('10.10.20.5');
    expect(loaded.sites[0].elements[0].modelName).toBe('EX2300-48P 48-Port Gigabit PoE+');
    db.close();
  });

  it('accurately detects Windows, Linux, macOS, iOS, Android, Network OS, and IP cameras without ever falsely labeling non-Apple devices as Apple', () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);
    const catalog = db.listDeviceCatalog();

    // 1. Unknown-OUI Windows PC (TTL=128 + RDP/NetBIOS) -> MUST detect Windows and NEVER match Apple
    const winUnknownCls = classifyDiscoveredDevice({
      hostname: 'DESKTOP-FIN01.local',
      vendor: 'غير معروف (OUI غير مسجل)',
      macAddress: '02:aa:bb:cc:dd:ee',
      openPorts: [135, 445, 3389],
      netbiosName: 'DESKTOP-FIN01',
      netbiosWorkgroup: 'CORP',
      ttl: 128,
    });
    expect(winUnknownCls.deviceCategory).toBe('computer');
    expect(winUnknownCls.osFamily).toBe('windows');
    expect(winUnknownCls.detectedOs).toContain('Windows');
    const winUnknownMatch = matchCatalogPresetForDevice(
      {
        vendor: 'غير معروف (OUI غير مسجل)',
        deviceCategory: winUnknownCls.deviceCategory,
        detectedOs: winUnknownCls.detectedOs,
        osFamily: winUnknownCls.osFamily,
        detectedDetails: winUnknownCls.detectedDetails,
        hostname: 'DESKTOP-FIN01.local',
      },
      catalog
    );
    expect(winUnknownMatch.catalogEntry).toBeNull();
    expect(winUnknownMatch.matchedManufacturer).not.toContain('Apple');

    // 2. Dell Windows PC -> detects Windows + matches Dell Windows preset (never Apple)
    const dellVendor = lookupMacVendor('18:03:73:aa:bb:cc');
    expect(dellVendor).toContain('Dell');
    const dellCls = classifyDiscoveredDevice({
      hostname: 'DESKTOP-ACC-04',
      vendor: dellVendor,
      macAddress: '18:03:73:aa:bb:cc',
      openPorts: [135, 445],
      ttl: 127,
    });
    expect(dellCls.deviceCategory).toBe('computer');
    expect(dellCls.osFamily).toBe('windows');
    const dellMatch = matchCatalogPresetForDevice(
      {
        vendor: dellVendor,
        deviceCategory: dellCls.deviceCategory,
        detectedOs: dellCls.detectedOs,
        osFamily: dellCls.osFamily,
        detectedDetails: dellCls.detectedDetails,
        hostname: 'DESKTOP-ACC-04',
      },
      catalog
    );
    expect(dellMatch.catalogEntry?.manufacturer).toBe('Dell');
    expect(dellMatch.confidence).toBe('vendor_type');

    // 3. Ubuntu Linux workstation (unknown OUI + SSH Ubuntu banner + TTL=64) -> detects Ubuntu Linux + matches Linux preset
    const linuxCls = classifyDiscoveredDevice({
      hostname: 'dev-box.local',
      vendor: 'غير معروف (OUI غير مسجل)',
      macAddress: '52:54:00:11:22:33',
      openPorts: [22],
      sshBanner: 'SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.6',
      ttl: 64,
    });
    expect(linuxCls.osFamily).toBe('linux');
    expect(linuxCls.detectedOs).toBe('Ubuntu Linux');
    const linuxMatch = matchCatalogPresetForDevice(
      {
        vendor: 'غير معروف (OUI غير مسجل)',
        deviceCategory: 'computer',
        detectedOs: linuxCls.detectedOs,
        osFamily: linuxCls.osFamily,
        sshBanner: 'SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.6',
        hostname: 'dev-box.local',
      },
      catalog
    );
    expect(linuxMatch.catalogEntry?.id).toBe('pc-linux-ubuntu-workstation');
    expect(['exact', 'vendor_type', 'os_category']).toContain(linuxMatch.confidence);

    // 4. iPhone (Apple OUI + port 62078) -> mobile + iOS, NEVER matched to MacBook/iMac
    const appleVendor = lookupMacVendor('3c:22:fb:11:22:33');
    expect(appleVendor).toBe('Apple');
    const iphoneCls = classifyDiscoveredDevice({
      hostname: 'iPhone-Abdullah.local',
      vendor: appleVendor,
      macAddress: '3c:22:fb:11:22:33',
      openPorts: [62078],
      ttl: 64,
    });
    expect(iphoneCls.deviceCategory).toBe('mobile');
    expect(iphoneCls.osFamily).toBe('ios');
    expect(iphoneCls.detectedOs).toContain('iOS');
    const iphoneMatch = matchCatalogPresetForDevice(
      {
        vendor: appleVendor,
        deviceCategory: iphoneCls.deviceCategory,
        detectedOs: iphoneCls.detectedOs,
        osFamily: iphoneCls.osFamily,
        hostname: 'iPhone-Abdullah.local',
      },
      catalog
    );
    expect(iphoneMatch.catalogEntry).toBeNull();

    // 5. Android Phone (Samsung OUI + Cast port 8008) -> mobile + Android, NEVER Apple
    const samsungVendor = lookupMacVendor('24:4b:03:44:55:66');
    expect(samsungVendor).toContain('Samsung');
    const androidCls = classifyDiscoveredDevice({
      hostname: 'Galaxy-S24.local',
      vendor: samsungVendor,
      macAddress: '24:4b:03:44:55:66',
      openPorts: [8008],
      ttl: 64,
    });
    expect(androidCls.deviceCategory).toBe('mobile');
    expect(androidCls.osFamily).toBe('android');
    expect(androidCls.detectedOs).toContain('Android');
    const androidMatch = matchCatalogPresetForDevice(
      {
        vendor: samsungVendor,
        deviceCategory: androidCls.deviceCategory,
        detectedOs: androidCls.detectedOs,
        osFamily: androidCls.osFamily,
        hostname: 'Galaxy-S24.local',
      },
      catalog
    );
    expect(androidMatch.catalogEntry).toBeNull();

    // 6. Genuine MacBook Pro (Apple OUI + AFP 548 + MacBook hostname) -> macOS + MacBook preset
    const macCls = classifyDiscoveredDevice({
      hostname: 'MacBook-Pro.local',
      vendor: appleVendor,
      macAddress: '3c:22:fb:aa:bb:cc',
      openPorts: [548, 7000],
      ttl: 64,
    });
    expect(macCls.deviceCategory).toBe('computer');
    expect(macCls.osFamily).toBe('macos');
    expect(macCls.detectedOs).toContain('macOS');
    const macMatch = matchCatalogPresetForDevice(
      {
        vendor: appleVendor,
        deviceCategory: macCls.deviceCategory,
        detectedOs: macCls.detectedOs,
        osFamily: macCls.osFamily,
        detectedDetails: macCls.detectedDetails,
        hostname: 'MacBook-Pro.local',
      },
      catalog
    );
    expect(macMatch.catalogEntry?.id).toBe('pc-apple-mac-workstation');

    // 7. Cisco Switch via SNMP sysDescr -> network_os (Cisco IOS) + Cisco switch preset
    const ciscoOs = detectDeviceOperatingSystem({
      vendor: 'Cisco Systems',
      snmpDescr: 'Cisco IOS Software [Bengaluru], Catalyst L3 Switch C9300-48P',
      ttl: 255,
    });
    expect(ciscoOs.osFamily).toBe('network_os');
    expect(ciscoOs.detectedOs).toContain('Cisco IOS');

    // 8. IP Camera (Hikvision OUI + RTSP 554) -> camera + embedded, NEVER Apple
    const hikVendor = lookupMacVendor('44:19:b6:11:22:33');
    expect(hikVendor).toContain('Hikvision');
    const camCls = classifyDiscoveredDevice({
      hostname: 'CAM-GATE-01',
      vendor: hikVendor,
      macAddress: '44:19:b6:11:22:33',
      openPorts: [80, 554],
      ttl: 64,
    });
    expect(camCls.deviceCategory).toBe('camera');
    expect(camCls.osFamily).toBe('embedded');
    expect(
      matchCatalogPresetForDevice(
        {
          vendor: hikVendor,
          deviceCategory: camCls.deviceCategory,
          detectedOs: camCls.detectedOs,
          osFamily: camCls.osFamily,
        },
        catalog
      ).catalogEntry
    ).toBeNull();

    // 9. SQLite persists OS fields and ONLY carries forward catalogEntryId when manually overridden
    const scan1 = db.saveNetworkScan({
      triggerType: 'manual',
      interfaceName: 'en0',
      subnetCidr: '192.168.10.0/24',
      devices: [
        {
          ipAddress: '192.168.10.50',
          macAddress: '02:aa:bb:cc:dd:ee',
          hostname: 'DESKTOP-FIN01',
          vendor: 'غير معروف (OUI غير مسجل)',
          interfaceName: 'en0',
          deviceCategory: 'computer',
          detectedOs: 'Windows (RDP/SMB)',
          osFamily: 'windows',
          ttl: 128,
          hardwareModel: 'Custom Windows PC',
          catalogEntryId: 'pc-apple-imac-24', // simulate old auto-assigned false fallback
          catalogManualOverride: false,
          assignedRoomId: 'rm-finance',
          assignedFloorId: 'fl-gf',
          isGateway: false,
          isLocalHost: false,
          isWired: true,
        },
        {
          ipAddress: '192.168.10.51',
          macAddress: '18:03:73:aa:bb:cc',
          hostname: 'DESKTOP-ACC-04',
          vendor: dellVendor,
          interfaceName: 'en0',
          deviceCategory: 'computer',
          detectedOs: 'Windows (TTL=127)',
          osFamily: 'windows',
          ttl: 127,
          catalogEntryId: 'pc-dell-optiplex-7010',
          catalogManualOverride: false,
          isGateway: false,
          isLocalHost: false,
          isWired: true,
        },
      ],
    });
    expect(scan1.devices[0].detectedOs).toBe('Windows (RDP/SMB)');
    expect(scan1.devices[0].osFamily).toBe('windows');
    expect(scan1.devices[0].ttl).toBe(128);
    expect(scan1.devices[0].hardwareModel).toBe('Custom Windows PC');

    // Auto-assigned catalog IDs are NOT sticky in mappings, while room/floor mappings are preserved
    const mappingsBeforeManual = db.getDiscoveredDeviceMappings();
    expect(mappingsBeforeManual.byMac.get('02:aa:bb:cc:dd:ee')?.catalogEntryId).toBeNull();
    expect(mappingsBeforeManual.byMac.get('02:aa:bb:cc:dd:ee')?.assignedRoomId).toBe('rm-finance');

    // User manually selects a model -> catalogManualOverride becomes true and IS preserved
    const updatedScan = db.updateDiscoveredDeviceMapping(scan1.devices[1].id, {
      catalogEntryId: 'pc-dell-latitude-5440',
    });
    const updatedDev = updatedScan.devices.find((d) => d.ipAddress === '192.168.10.51');
    expect(updatedDev?.catalogManualOverride).toBe(true);
    const mappingsAfterManual = db.getDiscoveredDeviceMappings();
    expect(mappingsAfterManual.byMac.get('18:03:73:aa:bb:cc')?.catalogEntryId).toBe(
      'pc-dell-latitude-5440'
    );
    expect(mappingsAfterManual.byMac.get('18:03:73:aa:bb:cc')?.catalogManualOverride).toBe(true);

    db.close();
  });

  it('tests connection to a remote host with Test-NetConnection Detailed formatting, input sanitization, TCP port check, and /api/network/test-connection endpoint', async () => {
    // 1. Input sanitization & injection guards
    expect(sanitizeRemoteHostInput('https://www.contoso.com/path?x=1')).toEqual({
      computerName: 'www.contoso.com',
      remotePort: null,
    });
    expect(sanitizeRemoteHostInput('١٢٧.٠.٠.١:443')).toEqual({
      computerName: '127.0.0.1',
      remotePort: 443,
    });
    expect(() => sanitizeRemoteHostInput('-c 1 127.0.0.1')).toThrow();
    expect(() => sanitizeRemoteHostInput('example.com; ls')).toThrow();
    expect(() => sanitizeRemoteHostInput('www.contoso.com', 99999)).toThrow();

    // 2. Exact Test-NetConnection -InformationLevel "Detailed" formatting
    const formatted = formatTestNetConnectionDetailed({
      computerName: 'www.contoso.com',
      remoteAddress: '65.55.39.10',
      remotePort: null,
      nameResolutionResults: ['65.55.39.10', '64.4.6.100'],
      interfaceAlias: 'Ethernet',
      sourceAddress: '10.137.193.122',
      nextHop: '10.137.192.1',
      pingSucceeded: true,
      rttMs: 164,
      ttl: 52,
      traceRoute: [],
    });
    expect(formatted).toContain(
      'Test-NetConnection -ComputerName "www.contoso.com" -InformationLevel "Detailed"'
    );
    expect(formatted).toContain('ComputerName           : www.contoso.com');
    expect(formatted).toContain('RemoteAddress          : 65.55.39.10');
    expect(formatted).toContain('NameResolutionResults  : 65.55.39.10\n                         64.4.6.100');
    expect(formatted).toContain('InterfaceAlias         : Ethernet');
    expect(formatted).toContain('SourceAddress          : 10.137.193.122');
    expect(formatted).toContain('NetRoute (NextHop)     : 10.137.192.1');
    expect(formatted).toContain('PingSucceeded          : True');
    expect(formatted).toContain('PingReplyDetails (RTT) : 164 ms');

    // 3. Direct function + HTTP endpoint test against local listening TCP server on 127.0.0.1
    const db = new NetPlanDatabase(':memory:');
    const server = createNetPlanServer(db, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const direct = await testRemoteHostConnection({
        computerName: '127.0.0.1',
        port,
        timeoutMs: 600,
      });
      expect(direct.computerName).toBe('127.0.0.1');
      expect(direct.remoteAddress).toBe('127.0.0.1');
      expect(direct.remotePort).toBe(port);
      expect(direct.nameResolutionSucceeded).toBe(true);
      expect(direct.nameResolutionResults).toEqual(['127.0.0.1']);
      expect(direct.interfaceAlias).toBe('Loopback');
      expect(direct.sourceAddress).toBe('127.0.0.1');
      expect(direct.nextHop).toBe('0.0.0.0');
      expect(direct.tcpTestSucceeded).toBe(true);
      expect(direct.tcpConnectMs).toBeGreaterThanOrEqual(0);
      expect(direct.detailedOutput).toContain(`RemotePort             : ${port}`);
      expect(direct.detailedOutput).toContain('TcpTestSucceeded       : True');

      // Endpoint auth check
      const unauthRes = await fetch(`${baseUrl}/api/network/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ computerName: '127.0.0.1', port }),
      });
      expect(unauthRes.status).toBe(401);

      // Authenticated admin call
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      const { token } = await loginRes.json();

      const apiRes = await fetch(`${baseUrl}/api/network/test-connection`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ computerName: '127.0.0.1', port, timeoutMs: 600 }),
      });
      expect(apiRes.status).toBe(200);
      const { result } = await apiRes.json();
      expect(result.remoteAddress).toBe('127.0.0.1');
      expect(result.tcpTestSucceeded).toBe(true);
      expect(db.listAuditLogs(5).some((l) => l.action === 'NETWORK_REMOTE_TEST')).toBe(true);

      // Invalid hostname returns 400 cleanly
      const badRes = await fetch(`${baseUrl}/api/network/test-connection`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ computerName: 'bad host; rm -rf' }),
      });
      expect(badRes.status).toBe(400);
    } finally {
      server.close();
      db.close();
    }
  }, 15000);

  it('persists discovered computer building, floor, room, desk, and exact in-building location across SQLite reopen and future scan mappings', async () => {
    const dbPath = createTempDbPath();
    let db = new NetPlanDatabase(dbPath);
    const saved = db.saveNetworkScan({
      triggerType: 'manual',
      interfaceName: 'en0',
      subnetCidr: '10.40.2.0/24',
      devices: [
        {
          ipAddress: '10.40.2.15',
          macAddress: '18:03:73:22:33:44',
          hostname: 'PC-LAB-03',
          vendor: 'Dell Technologies',
          interfaceName: 'en0',
          deviceCategory: 'computer',
          detectedOs: 'Windows (RDP/SMB)',
          osFamily: 'windows',
          isGateway: false,
          isLocalHost: false,
          isWired: true,
        },
      ],
    });

    const devId = saved.devices[0].id;
    const updated = db.updateDiscoveredDeviceMapping(devId, {
      assignedBuildingId: 'sub-b2',
      assignedFloorId: 'fl-b2-f1',
      assignedRoomId: 'rm-b2-lab',
      assignedDeskId: 'dk-b2-3',
      assignedLocation: 'زاوية المختبر - مكتب رقم 3',
    });

    const uDev = updated.devices[0];
    expect(uDev.assignedBuildingId).toBe('sub-b2');
    expect(uDev.assignedFloorId).toBe('fl-b2-f1');
    expect(uDev.assignedRoomId).toBe('rm-b2-lab');
    expect(uDev.assignedDeskId).toBe('dk-b2-3');
    expect(uDev.assignedLocation).toBe('زاوية المختبر - مكتب رقم 3');

    db.close();
    db = new NetPlanDatabase(dbPath);
    const reloaded = db.getLatestNetworkScan();
    expect(reloaded.devices[0].assignedBuildingId).toBe('sub-b2');
    expect(reloaded.devices[0].assignedFloorId).toBe('fl-b2-f1');
    expect(reloaded.devices[0].assignedRoomId).toBe('rm-b2-lab');
    expect(reloaded.devices[0].assignedDeskId).toBe('dk-b2-3');
    expect(reloaded.devices[0].assignedLocation).toBe('زاوية المختبر - مكتب رقم 3');

    const mappings = db.getDiscoveredDeviceMappings();
    const m = mappings.byMac.get('18:03:73:22:33:44');
    expect(m?.assignedBuildingId).toBe('sub-b2');
    expect(m?.assignedFloorId).toBe('fl-b2-f1');
    expect(m?.assignedRoomId).toBe('rm-b2-lab');
    expect(m?.assignedDeskId).toBe('dk-b2-3');
    expect(m?.assignedLocation).toBe('زاوية المختبر - مكتب رقم 3');
    db.close();
  });

  it('seeds all HP network printers in SQLite and returns printers chronologically from oldest model to newest model', () => {
    const dbPath = createTempDbPath();
    const db = new NetPlanDatabase(dbPath);
    try {
      const catalog = db.listDeviceCatalog();
      const printers = catalog.filter((c) => c.type === 'printer' || c.baseElementType === 'printer');
      const hpPrinters = printers.filter((c) => c.manufacturer === 'Hewlett Packard (HP)');

      expect(hpPrinters.length).toBeGreaterThanOrEqual(80);
      expect(hpPrinters[0].id).toBe('prt-hp-lj-4m');
      expect(hpPrinters[0].printerSpecs?.releaseYear).toBe(1993);
      expect(hpPrinters[hpPrinters.length - 1].printerSpecs?.releaseYear).toBeGreaterThanOrEqual(2024);

      for (let i = 1; i < printers.length; i += 1) {
        const prevYear = printers[i - 1].printerSpecs?.releaseYear ?? 9999;
        const currYear = printers[i].printerSpecs?.releaseYear ?? 9999;
        expect(currYear).toBeGreaterThanOrEqual(prevYear);
      }

      // Verify existing DB migration upgrades legacy databases cleanly
      db.db.prepare(`DELETE FROM schema_migrations WHERE id = ?`).run('seed_hp_network_printers_chronological_v1');
      db.db.prepare(`DELETE FROM device_catalog WHERE id = ?`).run('prt-hp-clj-4303fdw');
      db.close();

      const reopened = new NetPlanDatabase(dbPath);
      try {
        const reloadedCatalog = reopened.listDeviceCatalog();
        const reloadedPrinters = reloadedCatalog.filter((c) => c.type === 'printer');
        expect(reloadedPrinters.some((p) => p.id === 'prt-hp-clj-4303fdw')).toBe(true);
        expect(reloadedPrinters[0].id).toBe('prt-hp-lj-4m');
      } finally {
        reopened.close();
      }
    } finally {
      try {
        db.close();
      } catch {
        // already closed
      }
    }
  });

  it('creates secondary SQLite indexes, prunes old network scans beyond latest 20, and supports lightweight /api/network/status?knownScanId', async () => {
    const db = new NetPlanDatabase(createTempDbPath());
    const server = createNetPlanServer(db, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      // 1. Secondary indexes must exist for hot workspace & scan tables
      const idxNames = db.db
        .prepare(`SELECT name FROM sqlite_master WHERE type = 'index'`)
        .all()
        .map((r) => String(r.name));
      for (const requiredIdx of [
        'idx_discovered_devices_scan_id',
        'idx_discovered_devices_discovered_at',
        'idx_network_scans_completed_at',
        'idx_sub_facilities_entity_order',
        'idx_floors_entity_number',
        'idx_rooms_floor_id',
        'idx_network_elements_floor_id',
        'idx_cables_floor_id',
      ]) {
        expect(idxNames).toContain(requiredIdx);
      }

      // 2. Saving 25 scans automatically prunes the oldest 5 scans + their discovered_devices
      let lastSaved = null;
      for (let i = 1; i <= 25; i += 1) {
        const iso = new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString();
        lastSaved = db.saveNetworkScan({
          triggerType: 'manual',
          interfaceName: 'en0',
          subnetCidr: '10.0.0.0/24',
          startedAt: iso,
          completedAt: iso,
          devices: [
            {
              ipAddress: `10.0.0.${i}`,
              macAddress: `00:11:22:33:44:${String(i).padStart(2, '0')}`,
              hostname: `host-${i}`,
              vendor: 'Dell',
              interfaceName: 'en0',
              isWired: true,
            },
          ],
        });
      }

      const scanCount = Number(db.db.prepare(`SELECT COUNT(*) AS cnt FROM network_scans`).get().cnt);
      const devCount = Number(
        db.db.prepare(`SELECT COUNT(*) AS cnt FROM discovered_devices`).get().cnt
      );
      expect(scanCount).toBe(20);
      expect(devCount).toBe(20);
      expect(db.getLatestNetworkScanMeta()?.id).toBe(lastSaved.id);
      expect(db.getLatestNetworkScan()?.devices[0]?.ipAddress).toBe('10.0.0.25');

      // 3. Lightweight /api/network/status?knownScanId=<id> omits heavy latestScan payload when unchanged
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      const adminToken = (await loginRes.json()).token;

      const liteRes = await fetch(
        `${baseUrl}/api/network/status?knownScanId=${encodeURIComponent(lastSaved.id)}`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      expect(liteRes.status).toBe(200);
      const liteBody = await liteRes.json();
      expect(liteBody.latestScanUnchanged).toBe(true);
      expect(liteBody.latestScan).toBeUndefined();

      // Unknown / stale scan id returns full latestScan immediately
      const fullRes = await fetch(`${baseUrl}/api/network/status?knownScanId=scan-stale-old`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(fullRes.status).toBe(200);
      const fullBody = await fullRes.json();
      expect(fullBody.latestScanUnchanged).toBeUndefined();
      expect(fullBody.latestScan?.id).toBe(lastSaved.id);
    } finally {
      server.close();
      db.close();
    }
  });

  it('deletes a scanned IP range via DELETE /api/network/scans/:scanId/range and removes matching devices from active scan and history', async () => {
    const db = new NetPlanDatabase(createTempDbPath());
    const server = createNetPlanServer(db, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'admin', password: 'admin123' }),
      });
      const adminToken = (await loginRes.json()).token;

      // Save an older historical scan + a newer scan both containing 10.50.2.0/24
      const t1 = '2026-06-01T10:00:00.000Z';
      const t2 = '2026-06-01T10:05:00.000Z';
      db.saveNetworkScan({
        triggerType: 'manual_range',
        interfaceName: 'en0',
        subnetCidr: '10.50.2.0/24',
        startedAt: t1,
        completedAt: t1,
        devices: [
          {
            ipAddress: '10.50.2.50',
            macAddress: '00:aa:bb:cc:dd:50',
            hostname: 'old-host-50',
            vendor: 'Dell',
            interfaceName: 'en0',
            subnetRange: '10.50.2.0/24',
            isWired: true,
          },
        ],
      });

      const latest = db.saveNetworkScan({
        triggerType: 'manual_range',
        interfaceName: 'en0',
        subnetCidr: '10.50.1.0/24 + 10.50.2.0/24',
        ranges: [
          { label: 'الإدارة', fromIp: '10.50.1.0/24', toIp: '10.50.1.254' },
          { label: 'الملحق', fromIp: '10.50.2.0/24', toIp: '10.50.2.254' },
        ],
        startedAt: t2,
        completedAt: t2,
        devices: [
          {
            ipAddress: '10.50.1.10',
            macAddress: '00:aa:bb:cc:dd:10',
            hostname: 'admin-pc-10',
            vendor: 'HP',
            interfaceName: 'en0',
            subnetRange: '10.50.1.0/24',
            isWired: true,
          },
          {
            ipAddress: '10.50.2.20',
            macAddress: '00:aa:bb:cc:dd:20',
            hostname: 'annex-pc-20',
            vendor: 'Dell',
            interfaceName: 'en0',
            subnetRange: '10.50.2.0/24',
            isWired: true,
          },
          {
            ipAddress: '10.50.2.21',
            macAddress: '00:aa:bb:cc:dd:21',
            hostname: 'annex-prt-21',
            vendor: 'HP',
            interfaceName: 'en0',
            subnetRange: '10.50.2.0/24',
            isWired: true,
          },
          {
            ipAddress: '192.168.99.7',
            macAddress: '00:aa:bb:cc:dd:99',
            hostname: 'fallback-range-dev',
            vendor: 'Cisco',
            interfaceName: 'en0',
            subnetRange: '',
            isWired: true,
          },
        ],
      });

      // Delete 10.50.2.0/24 via HTTP DELETE endpoint
      const delRes = await fetch(
        `${baseUrl}/api/network/scans/${encodeURIComponent(latest.id)}/range?rangeKey=${encodeURIComponent('10.50.2.0/24')}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      expect(delRes.status).toBe(200);
      const delBody = await delRes.json();
      expect(delBody.deletedDevicesCount).toBe(2);
      expect(delBody.scan.devicesCount).toBe(2);
      expect(delBody.scan.devices.map((d) => d.ipAddress)).toEqual(['10.50.1.10', '192.168.99.7']);
      expect(delBody.scan.ranges).toHaveLength(1);
      expect(delBody.scan.ranges[0].fromIp).toBe('10.50.1.0/24');

      // Deleted range devices must also be cleared from history so they don't resurface as dormant ghosts
      const lastKnown = db.getLastKnownDevicesByIp();
      expect(lastKnown.has('10.50.2.20')).toBe(false);
      expect(lastKnown.has('10.50.2.50')).toBe(false);
      expect(lastKnown.has('10.50.1.10')).toBe(true);

      // Deleting fallback /24 range (where subnet_range was empty) also works cleanly
      const delFallbackRes = await fetch(
        `${baseUrl}/api/network/scans/${encodeURIComponent(latest.id)}/range?rangeKey=${encodeURIComponent('192.168.99.0/24')}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      expect(delFallbackRes.status).toBe(200);
      const delFallbackBody = await delFallbackRes.json();
      expect(delFallbackBody.deletedDevicesCount).toBe(1);
      expect(delFallbackBody.scan.devices.map((d) => d.ipAddress)).toEqual(['10.50.1.10']);

      // Audit log records NETWORK_RANGE_DELETE
      const logs = db.listAuditLogs(10);
      expect(logs.some((l) => l.action === 'NETWORK_RANGE_DELETE')).toBe(true);
    } finally {
      server.close();
      db.close();
    }
  });

  it('persists buildingFootprint.angledFacade and polygon outlinePoints across SQLite reopen', () => {
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    try {
      const admin = db1.authenticateUser('admin', 'admin123').user;
      const angledFp = {
        name: 'مسطح بناء بواجهة مائلة',
        x: 200,
        y: 120,
        width: 750,
        height: 450,
        autoFitToBounds: false,
        angledFacade: {
          shape: 'corner_chamfer',
          facadeSide: 'front',
          corner: 'right',
          cutWidthMeters: 6,
          cutDepthMeters: 6,
          bayDirection: 'outward',
        },
        outlinePoints: [
          { x: 0, y: 0 },
          { x: 750, y: 0 },
          { x: 750, y: 300 },
          { x: 600, y: 450 },
          { x: 0, y: 450 },
        ],
        outlineHoles: [
          [
            { x: 200, y: 150 },
            { x: 200, y: 250 },
            { x: 300, y: 250 },
            { x: 300, y: 150 },
          ],
        ],
      };

      db1.saveEntityWorkspace(
        {
          facility: {
            organizationName: 'جهة الاختبار',
            facilityName: 'مبنى الزاوية',
            siteCode: 'ANG',
            facilityType: 'مبنى إداري',
            facilitiesCount: 1,
            totalFloors: 1,
            city: 'المدينة المنورة',
            address: 'الطريق الدائري',
            creationMethod: 'manual',
            createdAtIso: new Date().toISOString(),
          },
          subFacilities: [{ id: 'sf-ang', name: 'مبنى الزاوية', code: 'B1', floorsCount: 1 }],
          activeSubFacilityId: 'sf-ang',
          sites: [
            {
              id: 'fl-ang-1',
              subFacilityId: 'sf-ang',
              floorNumber: 1,
              siteCode: 'ANG-GF',
              name: 'الدور الأرضي',
              plannedRoomsCount: 2,
              plannedDesksCount: 0,
              floorplanUrl: null,
              floorplanOpacity: 0.95,
              pixelsPerMeter: 25,
              buildingFootprint: angledFp,
              rooms: [
                {
                  id: 'rm-ang-1',
                  name: 'غرفة بواجهة مائلة',
                  x: 240,
                  y: 160,
                  width: 200,
                  height: 150,
                  angledFacade: {
                    shape: 'corner_chamfer',
                    facadeSide: 'front',
                    corner: 'right',
                    cutWidthMeters: 2,
                    cutDepthMeters: 2,
                  },
                  outlinePoints: [
                    { x: 0, y: 0 },
                    { x: 200, y: 0 },
                    { x: 200, y: 100 },
                    { x: 150, y: 150 },
                    { x: 0, y: 150 },
                  ],
                  openWallEdges: [4],
                  wallOpenings: [
                    {
                      id: 'op-sql-1',
                      edgeIndex: 0,
                      offsetRatio: 0.5,
                      widthMeters: 1.6,
                      kind: 'passage',
                    },
                  ],
                },
              ],
              desks: [],
              elements: [],
              cables: [],
              walls: [],
            },
          ],
          activeSiteId: 'fl-ang-1',
          layers: {
            showWifiCoverage: true,
            showCableLengths: true,
            showGrid: true,
            showFloorplan: true,
          },
          snapToGrid: true,
        },
        admin,
        { createNew: true, actionName: 'ENTITY_CREATE' }
      );
    } finally {
      db1.close();
    }

    const db2 = new NetPlanDatabase(dbPath);
    try {
      const restored = db2.getActiveWorkspace();
      const fp = restored?.sites?.[0]?.buildingFootprint;
      expect(fp?.angledFacade?.shape).toBe('corner_chamfer');
      expect(fp?.angledFacade?.cutWidthMeters).toBe(6);
      expect(fp?.angledFacade?.cutDepthMeters).toBe(6);
      expect(fp?.outlinePoints).toHaveLength(5);
      expect(fp?.outlinePoints?.[3]).toEqual({ x: 600, y: 450 });
      expect(fp?.outlineHoles).toHaveLength(1);
      expect(fp?.outlineHoles?.[0]).toHaveLength(4);
      const rm = restored?.sites?.[0]?.rooms?.[0];
      expect(rm?.angledFacade?.shape).toBe('corner_chamfer');
      expect(rm?.angledFacade?.cutWidthMeters).toBe(2);
      expect(rm?.outlinePoints).toHaveLength(5);
      expect(rm?.outlinePoints?.[3]).toEqual({ x: 150, y: 150 });
      expect(rm?.openWallEdges).toEqual([4]);
      expect(rm?.wallOpenings).toHaveLength(1);
      expect(rm?.wallOpenings?.[0]).toMatchObject({
        id: 'op-sql-1',
        edgeIndex: 0,
        offsetRatio: 0.5,
        widthMeters: 1.6,
        kind: 'passage',
      });
    } finally {
      db2.close();
    }
  });

  it('persists exported reports archive in SQLite across reopen and serves GET/POST/DELETE /api/reports/archive', async () => {
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    const server = createNetPlanServer(db1, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    let savedId = '';
    try {
      // Unauthenticated request rejected
      const unauthRes = await fetch(`${baseUrl}/api/reports/archive`);
      expect(unauthRes.status).toBe(401);

      const { token: adminToken } = db1.authenticateUser('admin', 'admin123');

      // Archive report for entity-A via POST
      const postA = await fetch(`${baseUrl}/api/reports/archive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          entityId: 'ent-report-A',
          reportTitle: 'التقرير الهندسي التنفيذي — المقر الرئيسي',
          reportSubtitle: 'إدارة البنية التحتية',
          organizationName: 'هيئة الاتصالات',
          facilityName: 'المقر الرئيسي',
          siteCode: 'HQ',
          referenceNumber: 'HQ-REP-2601',
          templateId: 'executive_engineering',
          orientation: 'landscape',
          pageSize: 'A4',
          colorProfile: 'cmyk_fogra39',
          colorSpace: 'DeviceCMYK',
          fileName: 'HQ-CMYK-Print-2026-12-17.pdf',
          pageCount: 12,
          byteLength: 1450000,
          approvalStatus: 'approved',
          reviewScore: 96,
          exportedBy: 'المهندس عبدالله',
          engineeringFingerprint: 'eng-11223344-55667788',
          metricsSnapshot: {
            buildingsCount: 2,
            floorsCount: 4,
            drawnFloorsCount: 4,
            roomsCount: 18,
            extensionsCount: 1,
            accessoriesCount: 5,
            networkPointsCount: 44,
            racksCount: 3,
            switchesCount: 5,
            serversCount: 2,
            endpointsCount: 30,
            cablesCount: 52,
            copperMeters: 840.5,
            fiberMeters: 165.2,
            sameRackSwitchLinksCount: 2,
            discoveredDevicesCount: 14,
          },
          configSnapshot: {
            templateId: 'executive_engineering',
            orientation: 'landscape',
            reportTitle: 'التقرير الهندسي التنفيذي — المقر الرئيسي',
            colorProfile: 'cmyk_fogra39',
          },
        }),
      });
      expect(postA.status).toBe(201);
      const bodyA = await postA.json();
      expect(bodyA.entry.id).toBeTruthy();
      expect(bodyA.entry.fileName).toBe('HQ-CMYK-Print-2026-12-17.pdf');
      expect(bodyA.entry.colorSpace).toBe('DeviceCMYK');
      expect(bodyA.entry.metricsSnapshot.sameRackSwitchLinksCount).toBe(2);
      savedId = bodyA.entry.id;

      // Archive second report for entity-B
      const postB = await fetch(`${baseUrl}/api/reports/archive`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          entityId: 'ent-report-B',
          reportTitle: 'تقرير فرع جدة',
          fileName: 'JED-RGB-2026-12-17.pdf',
          colorProfile: 'rgb_screen',
          colorSpace: 'DeviceRGB',
          pageCount: 6,
          byteLength: 420000,
          approvalStatus: 'draft',
          reviewScore: 84,
        }),
      });
      expect(postB.status).toBe(201);

      // List filtered by entityId
      const listA = await fetch(`${baseUrl}/api/reports/archive?entityId=ent-report-A`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(listA.status).toBe(200);
      const listABody = await listA.json();
      expect(listABody.entries).toHaveLength(1);
      expect(listABody.entries[0].id).toBe(savedId);

      // List across all entities
      const listAll = await fetch(`${baseUrl}/api/reports/archive`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(listAll.status).toBe(200);
      const listAllBody = await listAll.json();
      expect(listAllBody.entries).toHaveLength(2);
    } finally {
      server.close();
      db1.close();
    }

    // Reopen SQLite file and verify persistence + deletion + audit log
    const db2 = new NetPlanDatabase(dbPath);
    const server2 = createNetPlanServer(db2, { enableWiredMonitor: false });
    await new Promise((resolve) => server2.listen(0, '127.0.0.1', resolve));
    const baseUrl2 = `http://127.0.0.1:${server2.address().port}`;
    try {
      const persisted = db2.listExportedReports({ entityId: 'ent-report-A' });
      expect(persisted).toHaveLength(1);
      expect(persisted[0].id).toBe(savedId);
      expect(persisted[0].engineeringFingerprint).toBe('eng-11223344-55667788');
      expect(persisted[0].configSnapshot.reportTitle).toBe(
        'التقرير الهندسي التنفيذي — المقر الرئيسي'
      );

      const { token: adminToken2 } = db2.authenticateUser('admin', 'admin123');
      const delRes = await fetch(
        `${baseUrl2}/api/reports/archive/${encodeURIComponent(savedId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken2}` },
        }
      );
      expect(delRes.status).toBe(200);
      expect(db2.listExportedReports({ entityId: 'ent-report-A' })).toHaveLength(0);
      expect(db2.listExportedReports()).toHaveLength(1);

      const logs = db2.listAuditLogs(20);
      expect(logs.some((l) => l.action === 'REPORT_EXPORT_ARCHIVE')).toBe(true);
      expect(logs.some((l) => l.action === 'REPORT_ARCHIVE_DELETE')).toBe(true);
    } finally {
      server2.close();
      db2.close();
    }
  });

  it('persists ArchitecturalWall wallKind, thicknessCm, roomId, and elevationLevel in SQLite across reopen', () => {
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    try {
      const admin = db1.authenticateUser('admin', 'admin123').user;
      db1.saveEntityWorkspace(
        {
          facility: {
            organizationName: 'هيئة اختبار الجدران',
            facilityName: 'مبنى الجدران',
            siteCode: 'WLT',
            facilityType: 'مبنى إداري',
            totalFloors: 1,
            city: 'الرياض',
            address: '',
            contactEngineer: '',
            contactPhone: '',
            referenceNumber: '',
            notes: '',
            creationMethod: 'architectural',
            createdAtIso: new Date().toISOString(),
          },
          subFacilities: [
            {
              id: 'sub-w1',
              name: 'المبنى أ',
              code: 'W1',
              floorsCount: 1,
              fedFromExternal: 'مركز البيانات الرئيسي',
              feedsExternal: 'البوابة الشمالية',
            },
          ],
          activeSubFacilityId: 'sub-w1',
          sites: [
            {
              id: 'fl-w1',
              subFacilityId: 'sub-w1',
              floorNumber: 1,
              siteCode: 'W1-GF',
              name: 'الدور الأرضي',
              plannedRoomsCount: 1,
              plannedDesksCount: 0,
              floorplanUrl: null,
              floorplanOpacity: 0.4,
              pixelsPerMeter: 25,
              rooms: [
                { id: 'rm-corr-1', name: 'الممر', x: 100, y: 200, width: 300, height: 60, zoneKind: 'corridor' },
              ],
              desks: [],
              elements: [],
              cables: [],
              walls: [
                {
                  id: 'w-end-1',
                  x1: 400,
                  y1: 200,
                  x2: 400,
                  y2: 260,
                  wallKind: 'glass',
                  thicknessCm: 8,
                  roomId: 'rm-corr-1',
                  elevationLevel: 1,
                },
              ],
            },
          ],
          activeSiteId: 'fl-w1',
          layers: {
            showWifiCoverage: true,
            showCableLengths: true,
            showGrid: true,
            showFloorplan: true,
          },
          snapToGrid: true,
        },
        admin,
        { createNew: true, actionName: 'ENTITY_CREATE' }
      );
    } finally {
      db1.close();
    }

    const db2 = new NetPlanDatabase(dbPath);
    try {
      const restored = db2.getActiveWorkspace();
      expect(restored?.subFacilities?.[0]).toMatchObject({
        fedFromExternal: 'مركز البيانات الرئيسي',
        feedsExternal: 'البوابة الشمالية',
      });
      const w = restored?.sites?.[0]?.walls?.[0];
      expect(w).toMatchObject({
        id: 'w-end-1',
        x1: 400,
        y1: 200,
        x2: 400,
        y2: 260,
        wallKind: 'glass',
        thicknessCm: 8,
        roomId: 'rm-corr-1',
        elevationLevel: 1,
      });
    } finally {
      db2.close();
    }
  });

  it('persists Site Handover Forms with Digital Seals in SQLite and serves GET/POST/DELETE /api/handover-forms', async () => {
    const dbPath = createTempDbPath();
    const db1 = new NetPlanDatabase(dbPath);
    const server = createNetPlanServer(db1, { enableWiredMonitor: false });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    let savedId;

    try {
      // Unauthenticated request rejected
      const unauth = await fetch(`${baseUrl}/api/handover-forms`);
      expect(unauth.status).toBe(401);

      const { token: adminToken } = db1.authenticateUser('admin', 'admin123');

      // Save sealed handover form for entity A
      const postA = await fetch(`${baseUrl}/api/handover-forms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          entityId: 'ent-handover-A',
          subFacilityId: 'sub-hq-1',
          formNumber: 'SH-DGA-261218',
          surveyDate: '2026-12-18',
          fillMode: 'digital_filled',
          beneficiaryEntity: 'هيئة التطوير الرقمي',
          siteName: 'المقر الرئيسي',
          siteCode: 'DGA',
          city: 'الرياض',
          linkedSitesCount: 3,
          linkedSitesSummary: 'المقر الرئيسي (HQ) • المبنى الشرقي (E1) • البوابة (G1)',
          plannedNetworkPointsCount: 48,
          plannedWallJacksCount: 42,
          plannedKeystonePortsCount: 60,
          plannedWifiApsCount: 6,
          plannedSwitchesCount: 5,
          plannedRacksCount: 3,
          plannedBeneficiaryOfficesCount: 19,
          hasFiberExtension: true,
          fiberMeters: 185.5,
          fiberLinksCount: 2,
          fieldChecks: [
            {
              key: 'points',
              labelAr: 'عدد النقاط الشبكية التي تم تأسيسها',
              plannedValue: 48,
              actualValue: '48',
              matched: 'matched',
              notes: 'مطابق للمخطط',
            },
          ],
          pointsOperationalStatus: 'working',
          beneficiaryNotes: 'جميع النقاط تعمل ومختبرة ميدانياً.',
          handwritingLinesCount: 6,
          directorName: 'أ. فهد المنصور',
          directorTitle: 'مدير الجهة المستفيدة',
          directorSignatureDate: '2026-12-18',
          technicianName: 'م. عبدالله السالم',
          technicianTitle: 'فني المسح الميداني وتأسيس الشبكات',
          technicianSignatureDate: '2026-12-18',
          logoDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
          digitalSeal: {
            sealCode: 'NP-SEAL-DGA-20261218-ABCDEF',
            integrityHash: 'a'.repeat(64),
            issuedAtIso: '2026-12-18T10:00:00.000Z',
            issuedByUser: 'م. عبدالله السالم',
            beneficiaryEntity: 'هيئة التطوير الرقمي',
            technicianName: 'م. عبدالله السالم',
            directorName: 'أ. فهد المنصور',
            engineeringFingerprint: 'eng-12345678',
          },
          engineeringFingerprint: 'eng-12345678',
        }),
      });
      expect(postA.status).toBe(201);
      const bodyA = await postA.json();
      expect(bodyA.record.id).toBeTruthy();
      expect(bodyA.record.hasFiberExtension).toBe(true);
      expect(bodyA.record.pointsOperationalStatus).toBe('working');
      expect(bodyA.record.digitalSeal.sealCode).toBe('NP-SEAL-DGA-20261218-ABCDEF');
      savedId = bodyA.record.id;

      // Save second handover form for entity B
      const postB = await fetch(`${baseUrl}/api/handover-forms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          entityId: 'ent-handover-B',
          formNumber: 'SH-JED-261218',
          beneficiaryEntity: 'فرع منطقة مكة',
          pointsOperationalStatus: 'not_working',
          hasFiberExtension: false,
        }),
      });
      expect(postB.status).toBe(201);

      // List filtered by entityId
      const listA = await fetch(`${baseUrl}/api/handover-forms?entityId=ent-handover-A`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(listA.status).toBe(200);
      const listABody = await listA.json();
      expect(listABody.records).toHaveLength(1);
      expect(listABody.records[0].id).toBe(savedId);

      // List across all entities
      const listAll = await fetch(`${baseUrl}/api/handover-forms`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      expect(listAll.status).toBe(200);
      const listAllBody = await listAll.json();
      expect(listAllBody.records).toHaveLength(2);
    } finally {
      server.close();
      db1.close();
    }

    // Reopen SQLite file and verify persistence, DELETE route, and audit logs
    const db2 = new NetPlanDatabase(dbPath);
    const server2 = createNetPlanServer(db2, { enableWiredMonitor: false });
    await new Promise((resolve) => server2.listen(0, '127.0.0.1', resolve));
    const baseUrl2 = `http://127.0.0.1:${server2.address().port}`;
    try {
      const restored = db2.listHandoverForms({ entityId: 'ent-handover-A' });
      expect(restored).toHaveLength(1);
      expect(restored[0].subFacilityId).toBe('sub-hq-1');
      expect(restored[0].beneficiaryEntity).toBe('هيئة التطوير الرقمي');
      expect(restored[0].linkedSitesCount).toBe(3);
      expect(restored[0].plannedBeneficiaryOfficesCount).toBe(19);
      expect(restored[0].fiberMeters).toBe(185.5);
      expect(restored[0].fieldChecks).toHaveLength(1);
      expect(restored[0].digitalSeal?.sealCode).toBe('NP-SEAL-DGA-20261218-ABCDEF');

      const { token: adminToken2 } = db2.authenticateUser('admin', 'admin123');
      const delRes = await fetch(
        `${baseUrl2}/api/handover-forms/${encodeURIComponent(savedId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken2}` },
        }
      );
      expect(delRes.status).toBe(200);
      expect(db2.listHandoverForms({ entityId: 'ent-handover-A' })).toHaveLength(0);
      expect(db2.listHandoverForms()).toHaveLength(1);

      const logs = db2.listAuditLogs(20);
      expect(logs.some((l) => l.action === 'HANDOVER_FORM_SAVE')).toBe(true);
      expect(logs.some((l) => l.action === 'HANDOVER_FORM_DELETE')).toBe(true);
    } finally {
      server2.close();
      db2.close();
    }
  });
});
