import { loadModelDetail } from '@/app/_lib/data';
import { json } from '../../../_respond';

/** GET /api/v1/models/{provider}/{model}: one model's full daily series and events (`ModelDetail`). */
export async function GET(_request: Request, { params }: RouteContext<'/api/v1/models/[provider]/[model]'>) {
  const { provider, model } = await params;
  const detail = await loadModelDetail(`${provider}/${model}`);
  if (!detail) return json({ error: `No tracked model with id "${provider}/${model}".` }, 404);
  return json(detail);
}
