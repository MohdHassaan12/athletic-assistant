/**
 * Parse a JSON body, or return null. Requiring the JSON content type stops
 * other websites from posting to this local server without a CORS preflight.
 */
export async function readJson(request: Request): Promise<unknown> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null;
  return request.json().catch(() => null);
}
