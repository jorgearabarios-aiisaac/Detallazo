(() => {
  const hashCarta = location.hash.startsWith('#carta=');
  const rutaCarta = location.pathname === '/carta';
  if (hashCarta || rutaCarta || window.__DETALLAZO_VIEW_ONLY__) {
    window.__DETALLAZO_VIEW_ONLY__ = true;
    document.documentElement.classList.add('view-only');
    addEventListener('DOMContentLoaded', () => document.body.classList.add('view-only'), { once: true });
  }

  async function copiar(texto) {
    try {
      await navigator.clipboard.writeText(texto);
      return true;
    } catch {
      const input = document.createElement('textarea');
      input.value = texto;
      input.style.cssText = 'position:fixed;opacity:0';
      document.body.append(input);
      input.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      } finally {
        input.remove();
      }
      return ok;
    }
  }

  window.__DETALLAZOO_SHARE_CARD__ = async carta => {
    let response;
    try {
      response = await fetch('/api/regalo?id=' + encodeURIComponent(crypto.randomUUID()) + '&tipo=carta', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ d: carta })
      });
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      const fallback = location.origin + '/#carta=' + encodeURIComponent(JSON.stringify(carta));
      const copied = await copiar(fallback);
      return {
        url: fallback,
        message: copied ? 'La red no respondió; se copió el enlace de emergencia.' : 'La red no respondió. Copia el enlace de emergencia del recuadro.'
      };
    }

    if (!response.ok) throw new Error(`No se pudo guardar la carta (HTTP ${response.status}).`);
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error('El servidor devolvió una respuesta inválida al guardar la carta.');
    }
    if (typeof result.id !== 'string' || typeof result.url !== 'string') {
      throw new Error('El servidor no devolvió un enlace válido para la carta.');
    }

    const url = new URL(result.url, location.origin).href;
    const copied = await copiar(url);
    return {
      url,
      message: copied ? 'Enlace corto copiado. ¡Envíaselo!' : 'No se pudo copiar automáticamente. Copia el enlace del recuadro.'
    };
  };
})();
