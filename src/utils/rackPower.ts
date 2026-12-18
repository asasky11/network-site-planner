import {
  CableLink,
  NetworkElement,
  Point,
  RackMountType,
  RackUnitSize,
  SiteFloorPlan,
} from '../types/network';
import { getSwitchPowerAndPorts } from './bomCalculator';

/**
 * Core Network Rack / Cabinet Engineering Rules:
 * 1. A Rack / Cabinet (`type === 'rack'`) is a physical housing enclosure with an AC PDU power strip.
 * 2. Switches (`switch`) and rackmount Servers (`server`) mount INSIDE a Rack (`rackId`) and connect
 *    to the Rack via ELECTRICAL POWER ONLY (`rack_pdu` / `ups_pdu`), NEVER via network/data cabling.
 * 3. Network endpoints (`wallJack`, `wifiAp`, `computer`, `printer`, `server`) and uplinks connect
 *    to SWITCHES (or Fiber ODF nodes), NEVER directly to a Rack/Cabinet!
 */

export interface RackMountTypeSpec {
  mountType: RackMountType;
  labelAr: string;
  shortLabelAr: string;
  descriptionAr: string;
  defaultUnits: RackUnitSize;
  allowedUnits: readonly RackUnitSize[];
  defaultPduOutlets: number;
  defaultPduCapacityWatts: number;
}

export const RACK_MOUNT_TYPE_SPECS: Record<RackMountType, RackMountTypeSpec> = {
  floor_standing: {
    mountType: 'floor_standing',
    labelAr: 'كابينة أرضية / دولاب (Floor-Standing Cabinet)',
    shortLabelAr: 'دولاب أرضي',
    descriptionAr:
      'دولاب شبكات وخوادم يوضع على الأرض لاحتواء السيرفرات (1U/2U/4U) والسويتشات ولوحات الباتش بانل وUPS.',
    defaultUnits: 42,
    allowedUnits: [24, 32, 42, 47],
    defaultPduOutlets: 12,
    defaultPduCapacityWatts: 3600,
  },
  wall_mounted: {
    mountType: 'wall_mounted',
    labelAr: 'كابينة معلّقة بالجدار (Wall-Mounted Cabinet)',
    shortLabelAr: 'معلّقة بالجدار',
    descriptionAr:
      'كابينة مدمجة تُثبّت مرتفعةً على الجدار لاحتواء السويتشات والباتش بانل وموزعات الألياف (6U–18U).',
    defaultUnits: 12,
    allowedUnits: [6, 9, 12, 15, 18],
    defaultPduOutlets: 6,
    defaultPduCapacityWatts: 1800,
  },
};

/**
 * Resolves whether a Rack/Cabinet is Wall-Mounted (`wall_mounted`) or a Floor-Standing Cabinet (`floor_standing`).
 * Respects explicit `rackMountType` first, then infers cleanly from `rackUnits` or model hints.
 */
export function resolveRackMountType(
  rack?: Partial<Pick<NetworkElement, 'rackMountType' | 'rackUnits' | 'modelName' | 'name'>> | null
): RackMountType {
  if (!rack) return 'floor_standing';
  if (rack.rackMountType === 'wall_mounted' || rack.rackMountType === 'floor_standing') {
    return rack.rackMountType;
  }
  const units = rack.rackUnits ?? 24;
  if (units <= 18) return 'wall_mounted';
  const hint = `${rack.name ?? ''} ${rack.modelName ?? ''}`;
  if (/جدار|معلق|معلّق|wall[\s-]?mount|flatbox/i.test(hint) && units <= 24) {
    return 'wall_mounted';
  }
  return 'floor_standing';
}

/**
 * Picks the best host Rack on the floor for a new Switch or Server:
 * - For Servers (`server`): strongly prefers a Floor-Standing Cabinet (`floor_standing`) first,
 *   then nearest Rack, then any Rack on the floor.
 * - For Switches (`switch`): prefers nearest Rack within `maxDistPx`, then any Rack on the floor.
 */
export function findPreferredHostRackForDevice(
  deviceType: 'switch' | 'server',
  pt: Point,
  site: Pick<SiteFloorPlan, 'elements'>,
  maxDistPx = 180
): NetworkElement | null {
  const racks = site.elements.filter((el) => el.type === 'rack');
  if (racks.length === 0) return null;

  const sortedByDist = [...racks].sort(
    (a, b) => Math.hypot(a.x - pt.x, a.y - pt.y) - Math.hypot(b.x - pt.x, b.y - pt.y)
  );

  if (deviceType === 'server') {
    const floorStanding = sortedByDist.filter(
      (r) => resolveRackMountType(r) === 'floor_standing'
    );
    const nearbyFloorStanding = floorStanding.find(
      (r) => Math.hypot(r.x - pt.x, r.y - pt.y) <= maxDistPx
    );
    if (nearbyFloorStanding) return nearbyFloorStanding;
    if (floorStanding.length > 0) return floorStanding[0];
  }

  const nearbyAny = sortedByDist.find((r) => Math.hypot(r.x - pt.x, r.y - pt.y) <= maxDistPx);
  return nearbyAny ?? sortedByDist[0];
}

export const RACK_POWER_SOURCE_LABELS: Record<
  NonNullable<NetworkElement['rackPowerSource']>,
  string
> = {
  rack_pdu: 'موزّع كهرباء الكابينة (Rack PDU • AC 220V)',
  ups_pdu: 'وحدة UPS داخل الكابينة (UPS PDU • AC 220V)',
  direct_ac: 'مأخذ كهرباء مباشر بالكابينة (Direct AC)',
};

export function isRackElement(el?: Pick<NetworkElement, 'type'> | null): boolean {
  return Boolean(el && el.type === 'rack');
}

export function canMountInsideRack(el?: Pick<NetworkElement, 'type'> | null): boolean {
  return Boolean(el && (el.type === 'switch' || el.type === 'server'));
}

/**
 * Returns true if a network/data cable (Copper or Fiber) is physically valid between `source` and `target`.
 * Racks are mounting/power enclosures only — NO network data cable may ever terminate on a Rack!
 */
export function isNetworkCableAllowedBetween(
  source?: Pick<NetworkElement, 'id' | 'type'> | null,
  target?: Pick<NetworkElement, 'id' | 'type'> | null
): boolean {
  if (!source || !target) return false;
  if (source.id === target.id) return false;
  if (source.type === 'rack' || target.type === 'rack') return false;
  return true;
}

/**
 * Returns true if an element can act as an active network cable source node (start point in drawCable).
 * Racks are strictly excluded because network points and uplinks connect to switches, not cabinets.
 */
export function isValidNetworkCableSource(el?: Pick<NetworkElement, 'type'> | null): boolean {
  if (!el) return false;
  return el.type === 'switch' || el.type === 'fiber' || el.type === 'wallJack';
}

export function getRackMountedDevices(
  rackId: string,
  elements: readonly NetworkElement[]
): NetworkElement[] {
  return elements.filter((el) => canMountInsideRack(el) && el.rackId === rackId);
}

export const DEFAULT_INTRA_RACK_PATCH_METERS = 0.5;

export function isSameRackLink(
  source?: Pick<NetworkElement, 'rackId'> | null,
  target?: Pick<NetworkElement, 'rackId'> | null
): boolean {
  return Boolean(source?.rackId && target?.rackId && source.rackId === target.rackId);
}

export function isSameRackSwitchFeedLink(
  source?: Pick<NetworkElement, 'type' | 'rackId'> | null,
  target?: Pick<NetworkElement, 'type' | 'rackId'> | null
): boolean {
  return Boolean(
    source?.type === 'switch' &&
      target?.type === 'switch' &&
      isSameRackLink(source, target)
  );
}

export interface IntraRackSwitchFeedLink {
  cable: CableLink;
  feederSwitch: NetworkElement;
  fedSwitch: NetworkElement;
}

/**
 * Lists all active Switch-to-Switch uplink/feed cables where BOTH switches live inside `rackId`.
 */
export function getIntraRackSwitchFeedLinks(
  rackId: string,
  elements: readonly NetworkElement[],
  cables: readonly CableLink[]
): IntraRackSwitchFeedLink[] {
  const byId = new Map<string, NetworkElement>();
  for (const el of elements) {
    if (el.type === 'switch' && el.rackId === rackId) {
      byId.set(el.id, el);
    }
  }
  if (byId.size < 2) return [];
  const results: IntraRackSwitchFeedLink[] = [];
  for (const cable of cables) {
    const feeder = byId.get(cable.sourceSwitchId);
    const fed = byId.get(cable.targetElementId);
    if (feeder && fed && feeder.id !== fed.id) {
      results.push({ cable, feederSwitch: feeder, fedSwitch: fed });
    }
  }
  return results;
}

/**
 * Builds clean, clearly visible short 2D side-patch waypoints for two devices inside the SAME rack
 * so the intra-rack patch cord arcs neatly beside the switches instead of collapsing to 0px or
 * shooting across the room!
 */
export function buildIntraRackPatchWaypoints(
  source: Pick<NetworkElement, 'x' | 'y'>,
  target: Pick<NetworkElement, 'x' | 'y'>,
  hostRack?: Pick<NetworkElement, 'x' | 'y'> | null,
  parallelIndex = 0
): Point[] {
  const dx = target.x - source.x;
  const dy = target.y - source.y;
  const dist = Math.hypot(dx, dy);
  const sideStep = 22 + parallelIndex * 10;

  // If switches are stacked right on top of each other (dist < 10px), form a crisp compact side-loop
  if (dist < 10) {
    const dirX = hostRack && source.x < hostRack.x ? -1 : 1;
    const xOut = Math.round(source.x + dirX * sideStep);
    return [
      { x: xOut, y: Math.round(source.y - 12 - parallelIndex * 4) },
      { x: xOut, y: Math.round(target.y + 12 + parallelIndex * 4) },
    ];
  }

  // Offset neatly to the outer side away from the rack cabinet so the patch cord never hides under the rack
  const midX = (source.x + target.x) / 2;
  const midY = (source.y + target.y) / 2;
  let nx = -dy / dist;
  let ny = dx / dist;
  if (hostRack) {
    // Point normal away from the rack center so the patch loop stays clean and clickable
    const awayX = midX - hostRack.x;
    const awayY = midY - hostRack.y;
    if (nx * awayX + ny * awayY < 0) {
      nx = -nx;
      ny = -ny;
    }
  }
  const offset = 18 + parallelIndex * 10;
  return [
    {
      x: Math.round(source.x + dx * 0.25 + nx * offset),
      y: Math.round(source.y + dy * 0.25 + ny * offset),
    },
    {
      x: Math.round(source.x + dx * 0.75 + nx * offset),
      y: Math.round(source.y + dy * 0.75 + ny * offset),
    },
  ];
}

export function getRackMountedSwitches(
  rackId: string,
  elements: readonly NetworkElement[]
): NetworkElement[] {
  return elements.filter((el) => el.type === 'switch' && el.rackId === rackId);
}

export function estimateDeviceElectricalDrawWatts(
  el: NetworkElement,
  allElements: readonly NetworkElement[],
  allCables: readonly CableLink[]
): number {
  if (el.type === 'switch') {
    const baseChassis =
      el.chassisPowerWatts ?? ((el.ports ?? 24) >= 48 ? 55 : 35);
    const swStats = getSwitchPowerAndPorts(el, [...allElements], [...allCables]);
    return Math.round(baseChassis + swStats.usedWatts);
  }
  if (el.type === 'server') {
    return Math.round(el.chassisPowerWatts ?? ((el.serverUnits ?? 2) >= 4 ? 380 : 220));
  }
  return Math.round(el.chassisPowerWatts ?? 25);
}

export interface RackPowerSummary {
  rackId: string;
  mountedSwitches: NetworkElement[];
  mountedServers: NetworkElement[];
  mountedDevices: NetworkElement[];
  usedUnits: number;
  totalUnits: number;
  pduUsedOutlets: number;
  pduTotalOutlets: number;
  totalElectricalWatts: number;
  pduCapacityWatts: number;
  isOverUnits: boolean;
  isOverPduOutlets: boolean;
  isOverPduCapacity: boolean;
}

export function computeRackPowerSummary(
  rack: NetworkElement,
  allElements: readonly NetworkElement[],
  allCables: readonly CableLink[]
): RackPowerSummary {
  const mountedDevices = getRackMountedDevices(rack.id, allElements);
  const mountedSwitches = mountedDevices.filter((el) => el.type === 'switch');
  const mountedServers = mountedDevices.filter((el) => el.type === 'server');

  const totalUnits = rack.rackUnits ?? 24;
  const mountType = resolveRackMountType(rack);
  const mountSpec = RACK_MOUNT_TYPE_SPECS[mountType];
  // Reserve 1U for PDU strip + 1U per switch + serverUnits per server
  const deviceUnits =
    mountedSwitches.length * 1 +
    mountedServers.reduce((acc, srv) => acc + (srv.serverUnits ?? 2), 0);
  const usedUnits = deviceUnits + (mountedDevices.length > 0 ? 1 : 0);

  const pduTotalOutlets =
    rack.pduOutletsCount ?? (totalUnits >= 42 ? 12 : mountSpec.defaultPduOutlets);
  const pduUsedOutlets = mountedDevices.length;
  const pduCapacityWatts =
    rack.pduCapacityWatts ?? (totalUnits >= 42 ? 3600 : mountSpec.defaultPduCapacityWatts);

  const totalElectricalWatts = mountedDevices.reduce(
    (acc, dev) => acc + estimateDeviceElectricalDrawWatts(dev, allElements, allCables),
    0
  );

  return {
    rackId: rack.id,
    mountedSwitches,
    mountedServers,
    mountedDevices,
    usedUnits,
    totalUnits,
    pduUsedOutlets,
    pduTotalOutlets,
    totalElectricalWatts,
    pduCapacityWatts,
    isOverUnits: usedUnits > totalUnits,
    isOverPduOutlets: pduUsedOutlets > pduTotalOutlets,
    isOverPduCapacity: totalElectricalWatts > pduCapacityWatts,
  };
}

/**
 * Finds the closest Rack on the same floor within `maxDistPx` when placing/dropping a Switch or Server
 * directly onto a Cabinet in 2D.
 */
export function findNearestRackForMounting(
  pt: Point,
  site: Pick<SiteFloorPlan, 'elements'>,
  maxDistPx = 52
): NetworkElement | null {
  let best: NetworkElement | null = null;
  let bestDist = maxDistPx;
  for (const el of site.elements) {
    if (el.type !== 'rack') continue;
    const d = Math.hypot(el.x - pt.x, el.y - pt.y);
    if (d <= bestDist) {
      bestDist = d;
      best = el;
    }
  }
  return best;
}

/**
 * Resolves the first Switch mounted inside a given Rack (same floor first, then sibling floors),
 * used when upgrading legacy saved projects where endpoints pointed directly to a Rack.
 */
export function findSwitchInsideRack(
  rackId: string,
  site: SiteFloorPlan,
  allSites: readonly SiteFloorPlan[] = [site]
): NetworkElement | null {
  const localSw = site.elements.find((e) => e.type === 'switch' && e.rackId === rackId);
  if (localSw) return localSw;
  for (const s of allSites) {
    const sw = s.elements.find((e) => e.type === 'switch' && e.rackId === rackId);
    if (sw) return sw;
  }
  return null;
}

/**
 * Cleans legacy/invalid direct network cables to/from a Rack across a project's sites:
 * - A cable between a Switch/Server and a Rack is converted into physical Rack mounting + PDU power link.
 * - A cable between a Wall Jack / AP / PC / Printer and a Rack is re-homed to a Switch inside that Rack
 *   (if one exists), or unlinked so NO network endpoint ever connects directly to a Rack.
 */
export function sanitizeRackDataCablesAcrossSites(sites: SiteFloorPlan[]): SiteFloorPlan[] {
  const elementById = new Map<string, NetworkElement>();
  for (const s of sites) {
    for (const el of s.elements) {
      elementById.set(el.id, el);
    }
  }

  // First pass: check if any cable touches a rack at all (fast no-op for clean projects)
  let needsSanitization = false;
  for (const s of sites) {
    for (const c of s.cables) {
      const src = elementById.get(c.sourceSwitchId);
      const tgt = elementById.get(c.targetElementId);
      if (src?.type === 'rack' || tgt?.type === 'rack') {
        needsSanitization = true;
        break;
      }
    }
    if (needsSanitization) break;
    for (const el of s.elements) {
      if (el.connectedSwitchId && elementById.get(el.connectedSwitchId)?.type === 'rack') {
        needsSanitization = true;
        break;
      }
      if (el.type === 'rack' && (el.connectedSwitchId || (el.connectedSwitchIds?.length ?? 0) > 0)) {
        needsSanitization = true;
        break;
      }
    }
    if (needsSanitization) break;
  }

  if (!needsSanitization) return sites;

  const extraRackMounts = new Map<string, string>(); // deviceId -> rackId

  // Pass 1: discover switch/server <-> rack cables and convert them into rackId mounts
  for (const s of sites) {
    for (const c of s.cables) {
      const src = elementById.get(c.sourceSwitchId);
      const tgt = elementById.get(c.targetElementId);
      if (src?.type === 'rack' && tgt && canMountInsideRack(tgt)) {
        extraRackMounts.set(tgt.id, src.id);
      } else if (tgt?.type === 'rack' && src && canMountInsideRack(src)) {
        extraRackMounts.set(src.id, tgt.id);
      }
    }
  }

  // Build updated elements with newly converted rack mounts so findSwitchInsideRack sees them
  const withMounts = sites.map((s) => ({
    ...s,
    elements: s.elements.map((el) => {
      const mountedRackId = extraRackMounts.get(el.id);
      if (mountedRackId && !el.rackId) {
        return {
          ...el,
          rackId: mountedRackId,
          rackPowerSource: el.rackPowerSource ?? ('rack_pdu' as const),
        };
      }
      return el;
    }),
  }));

  // Pass 2: sanitize cables and connectedSwitchId references
  return withMounts.map((s) => {
    const rehomedTargetSource = new Map<string, string | undefined>();
    const nextCables: CableLink[] = [];

    for (const c of s.cables) {
      const src = elementById.get(c.sourceSwitchId);
      const tgt = elementById.get(c.targetElementId);

      // Drop any cable where target is a rack (rack never accepts data cables)
      if (tgt?.type === 'rack') {
        continue;
      }

      if (src?.type === 'rack') {
        // Switch/server <-> rack is already converted to rackId + PDU power
        if (tgt && canMountInsideRack(tgt)) {
          rehomedTargetSource.set(tgt.id, undefined);
          continue;
        }
        // Wall jack / AP / PC / Printer -> re-home to a switch inside this rack if available
        const hostSw = findSwitchInsideRack(src.id, s, withMounts);
        if (hostSw && tgt && hostSw.id !== tgt.id) {
          nextCables.push({
            ...c,
            sourceSwitchId: hostSw.id,
          });
          rehomedTargetSource.set(tgt.id, hostSw.id);
        } else if (tgt) {
          rehomedTargetSource.set(tgt.id, undefined);
        }
        continue;
      }

      nextCables.push(c);
    }

    const nextElements = s.elements.map((el) => {
      if (el.type === 'rack') {
        if (el.connectedSwitchId || el.connectedSwitchIds) {
          return { ...el, connectedSwitchId: undefined, connectedSwitchIds: undefined };
        }
        return el;
      }

      let nextConnId = el.connectedSwitchId;
      if (rehomedTargetSource.has(el.id)) {
        nextConnId = rehomedTargetSource.get(el.id);
      } else if (nextConnId && elementById.get(nextConnId)?.type === 'rack') {
        const hostSw = findSwitchInsideRack(nextConnId, s, withMounts);
        nextConnId = hostSw && hostSw.id !== el.id ? hostSw.id : undefined;
      }

      const nextConnIds = el.connectedSwitchIds
        ? el.connectedSwitchIds
            .map((id) => {
              if (elementById.get(id)?.type === 'rack') {
                const sw = findSwitchInsideRack(id, s, withMounts);
                return sw && sw.id !== el.id ? sw.id : null;
              }
              return id;
            })
            .filter((id): id is string => Boolean(id))
        : undefined;

      if (nextConnId === el.connectedSwitchId && nextConnIds === el.connectedSwitchIds) {
        return el;
      }
      return {
        ...el,
        connectedSwitchId: nextConnId,
        ...(nextConnIds ? { connectedSwitchIds: Array.from(new Set(nextConnIds)) } : {}),
      };
    });

    return {
      ...s,
      elements: nextElements,
      cables: nextCables,
    };
  });
}
