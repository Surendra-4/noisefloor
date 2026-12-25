/**
 * The record line's geometry, shared by the server-drawn line (RecordLine) and its client layer
 * (RecordExplorer). Pure: no suite, no I/O, safe in a client bundle.
 */
import type { CSSProperties } from 'react';

/** Width of one question's slot, in viewBox units. */
export const RECORD_SLOT = 4;
/** y of the level line, in viewBox units (the viewBox is 28 tall). */
export const RECORD_BASE = 8;
/** Depth of a fully failed question's dip, in viewBox units. */
export const RECORD_DEPTH = 14;

/** Depth of a failed slot's dip: at least half depth, so a partly failed question still reads as a dip. */
export function dipDepth(failed: number): number {
  return RECORD_DEPTH * Math.max(0.5, Math.min(1, failed));
}

/** Path data for slot `index` alone, as a V from the level line: the dip a target names. */
export function dipPath(index: number, failed: number): string {
  const depth = dipDepth(failed);
  const half = RECORD_SLOT / 2;
  return `M${index * RECORD_SLOT} ${RECORD_BASE}l${half} ${depth}l${half} -${depth}`;
}

/** Where a slot's centre sits along the line, in % of its width (3 decimals). */
export function slotCentre(index: number, count: number): number {
  return count > 0 ? Math.round(((index + 0.5) / count) * 100_000) / 1000 : 0;
}

/**
 * Inline position of a target over slot `index`: `--slot-at` is its centre and `--slot-w` its width,
 * both in % of the line. The CSS centres the target there and keeps it at least --space-3 wide.
 */
export function slotStyle(index: number, count: number): CSSProperties {
  return {
    '--slot-at': slotCentre(index, count),
    '--slot-w': count > 0 ? Math.round(100_000 / count) / 1000 : 0,
  } as CSSProperties;
}
