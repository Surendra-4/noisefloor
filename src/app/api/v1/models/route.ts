import { loadSiteSummary } from '@/app/_lib/data';
import { json } from '../_respond';

/** GET /api/v1/models: every tracked model with its latest readings (`ModelSummary[]`). */
export async function GET() {
  const { models, lastRunDay, suite } = await loadSiteSummary();
  return json({ lastRunDay, suite, models });
}
