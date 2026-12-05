// El «Atras» de la cabecera de pantalla (.vt-volver en theme.css).
//
// A donde vuelve, por orden:
// 1. El ?volver= de quien enlazo, si es una ruta de este sitio: empieza por
//    / y no por // (un //otro.com seria un redirect abierto).
// 2. Si no, el data-volver del boton, que es la pantalla madre.
// 3. Si no, la portada.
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

  function destino(boton) {
    const pedido = new URLSearchParams(location.search).get('volver');
    if (valida(pedido)) return pedido;
    return valida(boton.dataset.volver) ? boton.dataset.volver : '/';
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
