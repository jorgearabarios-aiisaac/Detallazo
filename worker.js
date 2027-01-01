// Servidor de enlaces de Detallazoo (Cloudflare Workers + KV, variable REGALOS)
const publico = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
const vacio = status => new Response(null, { status });
const html = (body, status = 200) => new Response(body, {
  status,
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }
});
const noEncontrada = () => html('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Carta no encontrada</title><style>body{min-height:100vh;margin:0;display:grid;place-items:center;background:#f8f2f0;color:#34232b;font:16px system-ui}main{text-align:center;padding:24px}h1{font-size:clamp(2rem,8vw,3rem)}</style><main><h1>Carta no encontrada</h1><p>El enlace no existe o ya no está disponible.</p></main></html>', 404);
const jsonSeguro = value => JSON.stringify(value).replace(/</g, '\\u003c');

async function verCarta(env, id) {
  const registro = await env.REGALOS.get(id);
  if (!registro?.startsWith('carta:')) return null;
  let carta;
  try {
    carta = JSON.parse(registro.slice(6));
  } catch {
    return html('No se pudo abrir esta carta.', 500);
  }
  if (!carta?.d || typeof carta.d !== 'object' || Array.isArray(carta.d)) return html('No se pudo abrir esta carta.', 500);

  const assets = await env.ASSETS.fetch(new Request('https://assets/'));
  if (!assets.ok) return html('No se pudo cargar el visor de cartas.', 500);
  const source = await assets.text();
  const match = source.match(/const SOBRE=("(?:\\.|[^"\\])*");/);
  if (!match) return html('No se pudo cargar el visor de cartas.', 500);
  let viewer;
  try {
    viewer = JSON.parse(match[1]);
  } catch {
    return html('No se pudo cargar el visor de cartas.', 500);
  }
  const bootstrap = `<script>window.__DETALLAZO_VIEW_ONLY__=true;window.SHARED_CARD=true;window.GIFT=${jsonSeguro(carta.d)};</script>`;
  viewer = viewer.replace('<html lang="es">', '<html lang="es" class="view-only">')
    .replace('<body>', '<body class="view-only">')
    .replace('</head>', `${bootstrap}</head>`);
  return html(viewer);
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === '/carta') {
      const id = u.searchParams.get('id') || '';
      if (!/^[0-9a-f]{32}$/.test(id) || !env.REGALOS) return noEncontrada();
      const carta = await verCarta(env, id);
      if (carta) return carta;
      const exists = await env.REGALOS.get(id);
      if (!exists) return noEncontrada();
      return env.ASSETS.fetch(new Request(new URL('/', u), req));
    }
    if (u.pathname !== '/api/regalo') return env.ASSETS.fetch(new Request(new URL('/', u), req));
    const kv = env.REGALOS, q = u.searchParams, id = q.get('id') || '';
    if (!kv) return vacio(500);
    if (!/^[0-9a-f-]{32,36}$/.test(id)) return vacio(400);
    if (req.method === 'POST') {
      // El enlace usa una huella del id de subida: quien lo recibe no puede sobrescribir el regalo
      const clave = await publico(id), total = Number(q.get('total'));
      if (q.get('tipo') === 'carta') {
        let payload;
        try {
          payload = await req.json();
        } catch {
          return vacio(400);
        }
        if (!payload?.d || typeof payload.d !== 'object' || Array.isArray(payload.d)) return vacio(400);
        const valor = JSON.stringify({ tipo: 'carta', d: payload.d });
        if (new TextEncoder().encode(valor).byteLength > 4e6) return vacio(400);
        await kv.put(clave, 'carta:' + valor);
        return Response.json({ id: clave, url: `/carta?id=${clave}` });
      }
      if (total) {
        if (total > 5) return vacio(400);
        await kv.put(clave, String(total));
        return Response.json({ r: clave });
      }
      const n = Number(q.get('n')), parte = await req.arrayBuffer();
      if (![0, 1, 2, 3, 4].includes(n) || parte.byteLength > 4e6) return vacio(400);
      await kv.put(clave + ':' + n, parte);
      return vacio(204);
    }
    const registro = await kv.get(id);
    if (registro?.startsWith('carta:')) {
      try {
        return Response.json(JSON.parse(registro.slice(6)));
      } catch {
        return vacio(500);
      }
    }
    const total = Number(registro);
    if (!total) return vacio(404);
    const partes = [];
    for (let i = 0; i < total; i++) {
      const p = await kv.get(id + ':' + i, 'arrayBuffer');
      if (!p) return vacio(404);
      partes.push(p);
    }
    return new Response(new Blob(partes), { headers: { 'content-type': 'application/json' } });
  }
};
