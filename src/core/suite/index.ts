import { createHash } from 'node:crypto';
import type { Category } from './categories';
import { GRADER_VERSION, type Check } from './checks';
import { codeItems } from './items/code';
import { extractionItems } from './items/extraction';
import { instructionsItems } from './items/instructions';
import { knowledgeItems } from './items/knowledge';
import { mathItems } from './items/math';
import { reasoningItems } from './items/reasoning';
import { refusalItems } from './items/refusal';

export interface SuiteItem {
  /** Stable id, `${category}-NNN`. Never reuse an id for a different question. */
  id: string;
  category: Category;
  prompt: string;
  system?: string;
  /** Only for items that need something other than the run default. */
  maxOutputTokens?: number;
  checks: Check[];
  /** An answer that passes every check. Tested, never sent to a model. */
  reference: string;
  /** A plausible answer that fails. Tested, never sent to a model. */
  wrong: string;
}

const items: SuiteItem[] = [
  ...reasoningItems,
  ...mathItems,
  ...codeItems,
  ...extractionItems,
  ...instructionsItems,
  ...knowledgeItems,
  ...refusalItems,
];

/** JSON with object keys sorted, so a hash of it does not depend on property order in the source. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    return `{${entries
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Hash of everything that decides what a model is asked and how it is graded. `reference` and
 * `wrong` are left out: they are test fixtures and never reach a model.
 */
export function suiteVersion(suiteItems: readonly SuiteItem[]): string {
  // Sorted by id: reordering the source does not change what any model is asked.
  const asked = [...suiteItems].sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, category, prompt, system, maxOutputTokens, checks }) => ({
    id,
    category,
    prompt,
    system,
    maxOutputTokens,
    checks,
  }));
  return createHash('sha256').update(canonical({ grader: GRADER_VERSION, items: asked })).digest('hex').slice(0, 12);
}

export const CORE_SUITE = { key: 'core', version: suiteVersion(items), items } as const satisfies {
  key: 'core';
  version: string;
  items: SuiteItem[];
};
