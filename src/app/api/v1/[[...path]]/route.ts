import { json } from '../_respond';

/**
 * Any other path under /api/v1 (and /api/v1 itself): a JSON 404 in the API's own shape, instead of the
 * site's HTML not-found page. The named routes beside this folder (changes, models) are more specific,
 * so Next.js matches them first; this optional catch-all only answers what none of them match.
 */
const notFound = () => json({ error: 'No such endpoint. The read API is described at /docs/api.' }, 404);

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const PATCH = notFound;
export const DELETE = notFound;
