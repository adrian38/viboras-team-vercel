(function publicarApi(global) {
  async function pedir(url, opciones, mensajePorDefecto) {
    const res = await fetch(url, opciones);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      throw new Error(json.message || mensajePorDefecto || 'No se pudo completar. Inténtalo otra vez.');
    }
    return json;
  }

  global.vtApi = Object.freeze({ pedir });
})(window);
