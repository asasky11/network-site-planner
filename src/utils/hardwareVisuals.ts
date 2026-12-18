import { ElementType, NetworkElement } from '../types/network';

export type RealisticHardwareKind = 'rack' | 'switch' | 'server';

const SERVER_NAME_HINT_REGEX =
  /سيرفر|خادم|خوادم|server|poweredge|proliant|thinksystem|blade|nas|nvr/i;

/**
 * Returns true if the element type is one of the core infrastructure devices
 * rendered with realistic hardware graphics (Rack Cabinet, Network Switch, Enterprise Server).
 */
export function isRealisticHardwareType(type?: ElementType): boolean {
  return type === 'rack' || type === 'switch' || type === 'server';
}

/**
 * Resolves the realistic hardware illustration style for a placed NetworkElement.
 * Recognizes first-class `server`, `rack`, and `switch` elements as well as legacy
 * server entries previously stored with `type: 'rack'`.
 */
export function resolveHardwareVisualKind(
  el: Pick<NetworkElement, 'type' | 'name' | 'modelName' | 'partNumber'>
): RealisticHardwareKind | null {
  if (el.type === 'server') return 'server';
  if (el.type === 'switch') return 'switch';
  if (el.type === 'rack') {
    const combined = `${el.name ?? ''} ${el.modelName ?? ''} ${el.partNumber ?? ''}`;
    if (SERVER_NAME_HINT_REGEX.test(combined) && !/rack|راك|كبينة|كابينة|cabinet|mdf|idf|patch/i.test(combined)) {
      return 'server';
    }
    return 'rack';
  }
  return null;
}

/**
 * Returns the unscaled visual bounding box (in local px) for realistic hardware vector artwork
 * so selection frames, rotation handles, and hit-targets hug the hardware chassis accurately.
 */
export function getHardwareChassisMetrics(kind: RealisticHardwareKind): {
  width: number;
  height: number;
} {
  switch (kind) {
    case 'rack':
      return { width: 44, height: 64 };
    case 'switch':
      return { width: 66, height: 24 };
    case 'server':
      return { width: 62, height: 30 };
  }
}
