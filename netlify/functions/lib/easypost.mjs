// Minimal EasyPost client: create a Shipment to get rates. Creating a
// shipment only quotes; nothing is charged until a label is bought, which
// this site never does.
const API = 'https://api.easypost.com/v2';

export async function easypostRates(key, shipment, { timeoutMs = 8000 } = {}) {
  const res = await fetch(`${API}/shipments`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ shipment }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `EasyPost ${res.status}`);
    err.code = data?.error?.code;
    err.status = res.status;
    throw err;
  }
  return data.rates ?? [];
}
