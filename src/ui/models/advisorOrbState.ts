export type OrbPlacement = { x: number; y: number; docked: boolean };

export const ADVISOR_ORB_STORAGE_KEY = 'sgk-rpg:advisor-orb-placement:v1';
export const DEFAULT_ORB_PLACEMENT: OrbPlacement = { x: 0.93, y: 0.72, docked: true };

const MIN_POSITION = 0.06;
const MAX_POSITION = 0.94;

export function clampOrbPosition(value: number): number {
  return Math.min(MAX_POSITION, Math.max(MIN_POSITION, value));
}

export function clampOrbPlacement(placement: OrbPlacement): OrbPlacement {
  return { x: clampOrbPosition(placement.x), y: clampOrbPosition(placement.y), docked: Boolean(placement.docked) };
}

export function settleOrbPlacement(placement: OrbPlacement): OrbPlacement {
  const clamped = clampOrbPlacement(placement);
  return { ...clamped, x: clamped.x < 0.5 ? MIN_POSITION : MAX_POSITION, docked: true };
}

export function parseOrbPlacement(raw: string | null): OrbPlacement {
  if (!raw) return DEFAULT_ORB_PLACEMENT;
  try {
    const parsed = JSON.parse(raw) as Partial<OrbPlacement>;
    if (typeof parsed.x !== 'number' || typeof parsed.y !== 'number' || typeof parsed.docked !== 'boolean') return DEFAULT_ORB_PLACEMENT;
    return clampOrbPlacement({ x: parsed.x, y: parsed.y, docked: parsed.docked });
  } catch {
    return DEFAULT_ORB_PLACEMENT;
  }
}

