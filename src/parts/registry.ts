import { basicParts } from './basic';
import { chips74 } from './chips74';
import { chipsSap } from './chipsSap';
import { displays } from './displays';
import type { PartDef } from './types';

export const allParts: PartDef[] = [...basicParts, ...chips74, ...chipsSap, ...displays];

export function createRegistry(parts: PartDef[] = allParts): Map<string, PartDef> {
  const map = new Map<string, PartDef>();
  for (const p of parts) {
    if (map.has(p.type)) throw new Error(`Duplicate part type ${p.type}`);
    map.set(p.type, p);
  }
  return map;
}
