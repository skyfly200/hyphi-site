// Minimal EasyPost client. Checkout only asks for rates: creating a Shipment
// quotes, and nothing is charged. A label is bought only from the admin page,
// on a signed-in person's press (lib/labels.mjs).
const API = 'https://api.easypost.com/v2';

export async function easypost(key, method, path, body, { timeoutMs = 8000, fetch: f = fetch } = {}) {
  const res = await f(`${API}${path}`, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
      'content-type': 'application/json',
    },
    ...(body && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `EasyPost ${res.status}`);
    err.name = 'EasyPostError';
    err.code = data?.error?.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function easypostRates(key, shipment, opts) {
  return (await easypost(key, 'POST', '/shipments', { shipment }, opts)).rates ?? [];
}

/**
 * Sort an EasyPost failure for the buyer: 'address' when EasyPost says the
 * address is the problem (theirs to fix), 'unavailable' for anything else
 * (timeout, outage, bad key), which is ours.
 */
export function easypostErrorCode(err) {
  const code = String(err?.code ?? '').toUpperCase();
  if (err?.status === 422 || code.includes('ADDRESS')) return 'address';
  return 'unavailable';
}
