(function publicarApi(global) {
  async function pedir(url, opciones, mensajePorDefecto) {
    const mensaje = mensajePorDefecto || 'No se pudo completar. Inténtalo otra vez.';
    const res = await fetch(url, opciones).catch(() => { throw new Error(mensaje); });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      throw new Error(json?.message || mensaje);
    }
    return json;
  }

  // Para decidir segun el codigo HTTP o leer el cuerpo de un rechazo
  // (/pozo, /apocalipsis). Un fallo de red sigue rechazando la promesa.
  // `ok` exige una respuesta 2xx y un cuerpo que no diga ok:false.
  async function respuesta(url, opciones) {
    const res = await fetch(url, opciones);
    let cuerpo = null;
    try { cuerpo = await res.json(); } catch { cuerpo = null; }
    return { ok: res.ok && cuerpo && cuerpo.ok !== false, status: res.status, cuerpo };
  }

  global.vtApi = Object.freeze({ pedir, respuesta });
})(window);
