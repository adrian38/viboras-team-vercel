// Las llamadas al API. Todas ensenan el velo de «cargando» mientras duran
// (vtCargando.peticion); con `velo: false` en las opciones, no.
(function publicarApi(global) {
  const pedir = (url, opciones, mensaje) => global.vtCargando.peticion(opciones, () => pedirYa(url, opciones, mensaje));
  const respuesta = (url, opciones) => global.vtCargando.peticion(opciones, () => respuestaYa(url, opciones));

  async function pedirYa(url, opciones, mensajePorDefecto) {
    const mensaje = mensajePorDefecto || 'No se pudo completar. Inténtalo otra vez.';
    const res = await fetch(url, opciones).catch(() => { throw new Error(mensaje); });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      throw Object.assign(new Error(json?.message || mensaje), { status: res.status });
    }
    return json;
  }

  // Para decidir segun el codigo HTTP o leer el cuerpo de un rechazo
  // (/pozo, /apocalipsis). Un fallo de red rechaza la promesa, con el motivo
  // en castellano: el del navegador («Failed to fetch») llegaba a la pantalla.
  // `ok` exige una respuesta 2xx y un cuerpo que no diga ok:false.
  async function respuestaYa(url, opciones) {
    const res = await fetch(url, opciones).catch(() => { throw new Error('No hay conexión. Inténtalo otra vez.'); });
    let cuerpo = null;
    try { cuerpo = await res.json(); } catch { cuerpo = null; }
    return { ok: res.ok && cuerpo && cuerpo.ok !== false, status: res.status, cuerpo };
  }

  // Una lectura cuyo cuerpo no lleva `ok` (getNames devuelve {names},
  // getResults {matches, events}): con `pedir` saldria como fallida. Devuelve
  // el cuerpo, o lanza un Error con el mensaje si falla la red o el codigo.
  async function leer(url, opciones, mensajePorDefecto) {
    const mensaje = mensajePorDefecto || 'No se pudo cargar. Inténtalo otra vez.';
    const r = await respuesta(url, opciones).catch(() => { throw new Error(mensaje); });
    if (!r.ok) throw Object.assign(new Error((r.cuerpo && r.cuerpo.message) || mensaje), { status: r.status });
    return r.cuerpo;
  }

  global.vtApi = Object.freeze({ pedir, respuesta, leer });
})(window);
