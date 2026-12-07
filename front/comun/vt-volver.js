// El «Atras» de la cabecera de pantalla (.vt-volver en theme.css).
//
// A donde vuelve, por orden:
// 1. El ?volver= de quien enlazo, si es una ruta de este sitio: empieza por
//    / y no por // (un //otro.com seria un redirect abierto).
// 2. Si no, el data-volver del boton, que es la pantalla madre.
// 3. Si no, la portada.
// En los tres casos, si la pantalla de antes es esa misma ruta, se vuelve a
// su URL completa (document.referrer), con los filtros que llevaba.
//
// Las pestañas directas de la barra inferior no llevan el botón en su HTML.
// Una pantalla secundaria lo muestra también si vuelve a una pestaña.
//
// Sustituye a las cuatro lineas que cada pagina repetia con su nombre
// (goBack, volverAtras, volver...). Detalle:
// ai_context/boton_atras_y_parametro_volver.md
//
// Una pagina que calcule su destino en el momento llama a
// vtVolver.poner(boton, ruta); el resto no tiene que hacer nada.
(function () {
  function valida(ruta) {
    if (typeof ruta !== 'string' || !ruta.startsWith('/') || ruta.startsWith('//')) return false;
    try { return new URL(ruta, location.origin).origin === location.origin; }
    catch { return false; }
  }

  // Si se llego desde esa misma pantalla, su URL completa: lleva los filtros
  // que dejo puestos (vt-estado-url.js). Sin esto «Atras» la abria limpia.
  function conSuEstado(ruta) {
    try {
      const antes = new URL(document.referrer);
      const ir = new URL(ruta, location.origin);
      if (antes.origin === location.origin && antes.pathname === ir.pathname && antes.search) {
        return antes.pathname + antes.search;
      }
    } catch { /* sin referrer */ }
    return ruta;
  }

  function destino(boton) {
    const pedido = new URLSearchParams(location.search).get('volver');
    if (valida(pedido)) return conSuEstado(pedido);
    return conSuEstado(valida(boton.dataset.volver) ? boton.dataset.volver : '/');
  }

  function poner(boton, porDefecto) {
    if (porDefecto) boton.dataset.volver = porDefecto;
    const ruta = destino(boton);
    boton.onclick = () => { window.location.href = ruta; };
    return ruta;
  }

  document.querySelectorAll('.vt-volver').forEach((boton) => poner(boton));
  window.vtVolver = { poner };
})();
