import type { NextRequest } from 'next/server';
import { loadChanges, loadModels } from '@/app/_lib/data';
import type { ChangeKind } from '@/db/read-models';
import { json } from '../_respond';

const KINDS: ChangeKind[] = ['shift', 'anomaly', 'alias'];
const MAX_LIMIT = 500;

/**
 * GET /api/v1/changes: flagged events, newest first (`ChangeSummary[]`).
 * Optional query: `model` (a model id), `kind` (shift, anomaly or alias), `limit` (1–500, default 500).
 * A `model` that is not a listed model answers 404, as /api/v1/models/{id} does, rather than an empty list.
 */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const kind = q.get('kind');
  if (kind !== null && !KINDS.includes(kind as ChangeKind)) {
    return json({ error: `kind must be one of ${KINDS.join(', ')}.` }, 400);
  }
  const limit = q.has('limit') ? Number(q.get('limit')) : MAX_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return json({ error: `limit must be a whole number from 1 to ${MAX_LIMIT}.` }, 400);
  }
  const modelId = q.get('model');
  if (modelId !== null && !(await loadModels()).some((m) => m.id === modelId)) {
    return json({ error: `No tracked model with id "${modelId}".` }, 404);
  }
  const all = await loadChanges({ modelId: modelId ?? undefined });
  const changes = (kind ? all.filter((c) => c.kind === kind) : all).slice(0, limit);
  return json({ changes });
}
