import {
  AuditLogEntry,
  AuthUser,
  DeviceCatalogEntry,
  DeviceTypeRecord,
  ExportedReportArchiveEntry,
  FacilityProfile,
  IpRangeInput,
  LayerVisibility,
  NetworkInterfaceStatus,
  NetworkScanSession,
  PermissionCode,
  PermissionDefinition,
  RemoteHostTestResult,
  RoleDefinition,
  SavedEntitySummary,
  SiteFloorPlan,
  SiteHandoverFormRecord,
  SubFacility,
  UserRole,
} from '../types/network';

export interface ServerWorkspacePayload {
  entityId: string;
  facility: FacilityProfile;
  subFacilities: SubFacility[];
  activeSubFacilityId: string;
  sites: SiteFloorPlan[];
  activeSiteId: string;
  layers: LayerVisibility;
  snapToGrid: boolean;
}

async function apiRequest<T>(
  url: string,
  init?: RequestInit & { timeoutMs?: number }
): Promise<T> {
  const { timeoutMs = 15000, signal: externalSignal, ...fetchInit } = init ?? {};
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  if (controller && timeoutMs > 0 && !externalSignal && !fetchInit.keepalive) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
  }
  try {
    const res = await fetch(url, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(fetchInit.headers ?? {}),
      },
      ...fetchInit,
      signal: externalSignal ?? controller?.signal,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `خطأ في الاتصال بالخادم (${res.status})`);
    }
    return data as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('انتهت مهلة الاتصال بالخادم — يرجى التحقق من تشغيل الخادم والمحاولة مجدداً');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const authApi = {
  me: () => apiRequest<{ user: AuthUser }>('/api/auth/me'),
  login: (username: string, password: string) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  register: (username: string, fullName: string, password: string) =>
    apiRequest<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, fullName, password }),
    }),
  logout: () => apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
};

export const workspaceApi = {
  getActive: () => apiRequest<{ workspace: ServerWorkspacePayload | null }>('/api/workspace'),
  listEntities: () => apiRequest<{ entities: SavedEntitySummary[] }>('/api/entities'),
  getEntitiesReportSummary: () =>
    apiRequest<{ entities: import('../types/network').SavedEntityReportRow[] }>(
      '/api/entities/report-summary'
    ),
  createEntity: (payload: Omit<ServerWorkspacePayload, 'entityId'> & { entityId?: string }) =>
    apiRequest<{ workspace: ServerWorkspacePayload }>('/api/entities', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateActiveEntity: (
    payload: Omit<ServerWorkspacePayload, 'entityId'> & { entityId?: string },
    opts?: { keepalive?: boolean }
  ) =>
    apiRequest<{ workspace: ServerWorkspacePayload }>('/api/entities/active', {
      method: 'PUT',
      body: JSON.stringify(payload),
      ...(opts?.keepalive ? { keepalive: true } : {}),
    }),
  saveCanvas: (
    payload: {
      activeSubFacilityId: string;
      activeSiteId: string;
      layers: LayerVisibility;
      snapToGrid: boolean;
      sites: SiteFloorPlan[];
      subFacilities?: SubFacility[];
      facility?: FacilityProfile;
    },
    opts?: { keepalive?: boolean }
  ) =>
    apiRequest<{ ok: boolean; entityId: string; updatedAt: string }>('/api/workspace/canvas', {
      method: 'PUT',
      body: JSON.stringify(payload),
      ...(opts?.keepalive ? { keepalive: true } : {}),
    }),
  activateEntity: (entityId: string) =>
    apiRequest<{ workspace: ServerWorkspacePayload }>(
      `/api/entities/${encodeURIComponent(entityId)}/activate`,
      { method: 'POST' }
    ),
  deleteEntity: (entityId: string) =>
    apiRequest<{
      ok: boolean;
      workspace: ServerWorkspacePayload | null;
      entities: SavedEntitySummary[];
    }>(`/api/entities/${encodeURIComponent(entityId)}`, { method: 'DELETE' }),
};

export const adminApi = {
  listUsers: () => apiRequest<{ users: AuthUser[] }>('/api/admin/users'),
  createUser: (payload: {
    username: string;
    fullName: string;
    password: string;
    role: UserRole;
  }) =>
    apiRequest<{ user: AuthUser }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateUser: (
    id: string,
    patch: { fullName?: string; role?: UserRole; isActive?: boolean; password?: string }
  ) =>
    apiRequest<{ user: AuthUser }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  deleteUser: (id: string) =>
    apiRequest<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  getRoles: () =>
    apiRequest<{ roles: RoleDefinition[]; allPermissions: PermissionDefinition[] }>(
      '/api/admin/roles'
    ),
  updateRolePermissions: (roleName: UserRole, permissions: PermissionCode[]) =>
    apiRequest<{ roles: RoleDefinition[]; allPermissions: PermissionDefinition[] }>(
      `/api/admin/roles/${encodeURIComponent(roleName)}/permissions`,
      {
        method: 'PUT',
        body: JSON.stringify({ permissions }),
      }
    ),
  getAuditLogs: () => apiRequest<{ logs: AuditLogEntry[] }>('/api/admin/audit'),
};

export const catalogApi = {
  getAll: () =>
    apiRequest<{ types: DeviceTypeRecord[]; items: DeviceCatalogEntry[] }>('/api/catalog'),
  createType: (payload: { code?: string; label: string; baseElementType: string }) =>
    apiRequest<{ types: DeviceTypeRecord[] }>('/api/catalog/types', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteType: (code: string) =>
    apiRequest<{ types: DeviceTypeRecord[] }>(
      `/api/catalog/types/${encodeURIComponent(code)}`,
      { method: 'DELETE' }
    ),
  saveItem: (payload: Omit<DeviceCatalogEntry, 'id'> & { id?: string }) =>
    apiRequest<{ item: DeviceCatalogEntry; items: DeviceCatalogEntry[] }>(
      payload.id
        ? `/api/catalog/items/${encodeURIComponent(payload.id)}`
        : '/api/catalog/items',
      {
        method: payload.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      }
    ),
  deleteItem: (id: string) =>
    apiRequest<{ ok: boolean; items: DeviceCatalogEntry[] }>(
      `/api/catalog/items/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
};

export interface HostHardwareInfo {
  hostname: string;
  hardwareModel?: string;
  platform: string;
  release: string;
  arch: string;
  cpuModel: string;
  cpuCores: number;
  totalMemoryGb: number;
}

export interface NetworkMonitorStateResponse {
  autoWatchEnabled: boolean;
  scanningNow: boolean;
  lastEventMessage: string | null;
  interfaces: NetworkInterfaceStatus[];
  defaultGatewayIp: string | null;
  defaultInterface: string | null;
  hostHardware?: HostHardwareInfo;
}

export interface NetworkScanSummary {
  id: string;
  triggerType: 'auto_wired' | 'manual' | 'manual_range';
  scanMode?: 'fast' | 'deep';
  scannedIpsCount?: number;
  interfaceName: string;
  subnetCidr: string;
  gatewayIp: string | null;
  localIp: string | null;
  devicesCount: number;
  completedAt: string;
}

export const networkApi = {
  getStatus: (options?: { knownScanId?: string | null }) => {
    const query = options?.knownScanId
      ? `?knownScanId=${encodeURIComponent(options.knownScanId)}`
      : '';
    return apiRequest<{
      monitorState: NetworkMonitorStateResponse;
      latestScan?: NetworkScanSession | null;
      latestScanUnchanged?: boolean;
      recentScans: NetworkScanSummary[];
      savedRanges: IpRangeInput[];
    }>(`/api/network/status${query}`);
  },
  setAutoWatch: (enabled: boolean) =>
    apiRequest<{ autoWatchEnabled: boolean }>('/api/network/auto-watch', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    }),
  scan: (
    payload: {
      interfaceName?: string;
      triggerType?: 'auto_wired' | 'manual' | 'manual_range';
      scanMode?: 'fast' | 'deep';
      ranges?: IpRangeInput[];
      spanAllBetween?: boolean;
      includeOverlappingSubnets?: boolean;
    } = {}
  ) =>
    apiRequest<{ scan: NetworkScanSession; recentScans: NetworkScanSummary[] }>(
      '/api/network/scan',
      {
        method: 'POST',
        body: JSON.stringify(payload),
        timeoutMs: 180000,
      }
    ),
  saveRange: (range: IpRangeInput) =>
    apiRequest<{ ranges: IpRangeInput[] }>('/api/network/ranges', {
      method: 'POST',
      body: JSON.stringify(range),
    }),
  deleteRange: (id: string) =>
    apiRequest<{ ranges: IpRangeInput[] }>(`/api/network/ranges/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  deleteScannedRange: (scanId: string, rangeKey: string) =>
    apiRequest<{
      scan: NetworkScanSession | null;
      recentScans: NetworkScanSummary[];
      deletedDevicesCount: number;
    }>(
      `/api/network/scans/${encodeURIComponent(scanId)}/range?rangeKey=${encodeURIComponent(
        rangeKey
      )}`,
      { method: 'DELETE' }
    ),
  updateDeviceMapping: (
    deviceId: string,
    patch: {
      catalogEntryId?: string | null;
      matchedElementId?: string | null;
      assignedBuildingId?: string | null;
      assignedRoomId?: string | null;
      assignedFloorId?: string | null;
      assignedDeskId?: string | null;
      assignedLocation?: string;
      notes?: string;
    }
  ) =>
    apiRequest<{ scan: NetworkScanSession }>(
      `/api/network/devices/${encodeURIComponent(deviceId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),
  testRemoteConnection: (payload: {
    computerName: string;
    port?: number | null;
    traceRoute?: boolean;
    timeoutMs?: number;
  }) =>
    apiRequest<{ result: RemoteHostTestResult }>('/api/network/test-connection', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 35000,
    }),
};

export const reportsApi = {
  listArchive: (entityId?: string | null) => {
    const query = entityId ? `?entityId=${encodeURIComponent(entityId)}` : '';
    return apiRequest<{ entries: ExportedReportArchiveEntry[] }>(`/api/reports/archive${query}`);
  },
  saveArchive: (
    entry: Omit<ExportedReportArchiveEntry, 'id' | 'exportedAt'> & {
      id?: string;
      exportedAt?: string;
    }
  ) =>
    apiRequest<{ entry: ExportedReportArchiveEntry }>('/api/reports/archive', {
      method: 'POST',
      body: JSON.stringify(entry),
    }),
  deleteArchive: (id: string) =>
    apiRequest<{ ok: boolean; id?: string }>(`/api/reports/archive/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};

export const handoverApi = {
  list: (entityId?: string | null) => {
    const query = entityId ? `?entityId=${encodeURIComponent(entityId)}` : '';
    return apiRequest<{ records: SiteHandoverFormRecord[] }>(`/api/handover-forms${query}`);
  },
  save: (record: SiteHandoverFormRecord) =>
    apiRequest<{ record: SiteHandoverFormRecord }>('/api/handover-forms', {
      method: 'POST',
      body: JSON.stringify(record),
    }),
  delete: (id: string) =>
    apiRequest<{ ok: boolean; id?: string }>(`/api/handover-forms/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};
