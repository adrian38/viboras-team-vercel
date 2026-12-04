(function publicarApi(global) {
  async function pedir(url, opciones, mensajePorDefecto) {
    const res = await fetch(url, opciones);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) {
      throw new Error(json.message || mensajePorDefecto || 'No se pudo completar. Inténtalo otra vez.');
    }
    return json;
  }

  // Lo mismo sin lanzar: para la pantalla que decide segun el codigo HTTP o
  // lee el cuerpo de un rechazo (/pozo, /apocalipsis). `ok` exige las dos
  // cosas, respuesta 2xx y un cuerpo que no diga ok:false.
  async function respuesta(url, opciones) {
    const res = await fetch(url, opciones);
    let cuerpo = null;
    try { cuerpo = await res.json(); } catch { cuerpo = null; }
    return { ok: res.ok && cuerpo && cuerpo.ok !== false, status: res.status, cuerpo };
  }

  global.vtApi = Object.freeze({ pedir, respuesta });
})(window);
