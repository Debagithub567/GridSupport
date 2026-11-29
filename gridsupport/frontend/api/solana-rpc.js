export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rpcUrl = process.env.SOLANA_RPC_URL;

  if (!rpcUrl) {
    return res.status(500).json({ error: 'RPC endpoint is not configured' });
  }

  try {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req.body),
    });

    const body = await response.text();
    res.setHeader('Content-Type', response.headers.get('content-type') || 'application/json');
    return res.status(response.status).send(body);
  } catch {
    return res.status(502).json({ error: 'RPC upstream request failed' });
  }
}
