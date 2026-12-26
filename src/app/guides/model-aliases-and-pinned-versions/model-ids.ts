/**
 * The aliases guide's live table and the sentence above it, built from the site summary. Pure, so the
 * rules can be tested without a database.
 */
import { baseModelName } from '@/components/models/reading';
import type { ModelSummary } from '@/db/read-models';

/** Groups of two or more tracked models that are the same open model on different hosts, in list order. */
export function sameModelGroups<T extends Pick<ModelSummary, 'name'>>(models: readonly T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const m of models) {
    const key = baseModelName(m.name);
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

/**
 * The second half of "{name} tracks {n} API model ids, and …": how many are pinned snapshots, with the
 * FAQ's wording ("according to whoever serves it"), and what that means for the rest.
 */
export function pinnedClause(total: number, pinned: number): string {
  if (pinned === 0) return 'none of them is a pinned snapshot according to whoever serves it, so each can be pointed at a newer model';
  if (pinned >= total) return 'all of them are pinned snapshots according to whoever serves them';
  const one = pinned === 1;
  return `${pinned} of them ${one ? 'is a pinned snapshot' : 'are pinned snapshots'} according to whoever serves ${one ? 'it' : 'them'}, so the rest can be pointed at a newer model`;
}
