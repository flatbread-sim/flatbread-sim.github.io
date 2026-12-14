import { basicParts } from './basic';
import { chips74 } from './chips74';
import { chipsSap } from './chipsSap';
import { displays } from './displays';
import { gateParts } from './gates';
import type { PartDef } from './types';
import { BUILTINS } from '../lab/lsDesigns';
import { shellDef } from '../lab/model';

export const allParts: PartDef[] = [...basicParts, ...chips74, ...chipsSap, ...displays, ...gateParts];

export function createRegistry(parts: PartDef[] = allParts): Map<string, PartDef> {
  const map = new Map<string, PartDef>();
  for (const p of parts) {
    if (map.has(p.type)) throw new Error(`Duplicate part type ${p.type}`);
    map.set(p.type, p);
  }
  // The gate lab's ready-made blocks (D and JK flip-flops) are chips like any other.
  if (parts === allParts) for (const d of BUILTINS) map.set(`custom:${d.id}`, shellDef(d));
  return map;
}
