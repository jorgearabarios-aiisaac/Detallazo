// Servidor de enlaces de Detallazo (Cloudflare Pages + KV, variable REGALOS)
const publico = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))]
  .slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
const vacio = status => new Response(null, { status });

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname !== '/api/regalo') return env.ASSETS.fetch(new Request(new URL('/', u), req));
    const kv = env.REGALOS, q = u.searchParams, id = q.get('id') || '';
    if (!kv) return vacio(500);
    if (!/^[0-9a-f-]{32,36}$/.test(id)) return vacio(400);
    if (req.method === 'POST') {
      // El enlace usa una huella del id de subida: quien lo recibe no puede sobrescribir el regalo
      const clave = await publico(id), total = Number(q.get('total'));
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
    const total = Number(await kv.get(id));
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
