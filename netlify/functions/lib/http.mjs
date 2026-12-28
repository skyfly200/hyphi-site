// Small helpers shared by the shop's Netlify Functions.
export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

/** Read a JSON or form-encoded body into a plain object. Throws on anything else. */
export async function readBody(req) {
  const type = req.headers.get('content-type') ?? '';
  const text = (await req.text()).slice(0, 20_000);
  if (type.includes('application/json')) {
    const body = JSON.parse(text || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new SyntaxError('not an object');
    return body;
  }
  return Object.fromEntries(new URLSearchParams(text));
}

export const clientIp = (req, context) => context?.ip ?? req.headers.get('x-nf-client-connection-ip') ?? null;
