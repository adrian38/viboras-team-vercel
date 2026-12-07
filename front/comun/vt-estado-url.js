// Los filtros de una pantalla, en su propia URL.
//
// Al cambiar un filtro, la pantalla lo escribe con vtEstadoUrl.poner() y al
// arrancar lo lee con vtEstadoUrl.leer(). Asi «Atras» (vt-volver.js, que
// vuelve a la URL completa de la pantalla de antes), recargar y el gesto de
// volver del movil la devuelven como se dejo. Antes «Atras» iba a la ruta
// madre a secas y el filtro elegido se perdia.
//
// replaceState y no pushState: cambiar de filtro no es una pantalla nueva, y
// con pushState el «atras» del movil iria deshaciendo filtros uno a uno.
// El valor por defecto no se escribe (null o ''), para que la URL quede
// limpia y entrar desde la barra inferior siga dando la pantalla de siempre.
// Detalle: ai_context/boton_atras_y_parametro_volver.md
(function () {
  function leer(clave) {
    return new URLSearchParams(location.search).get(clave);
  }

  function poner(cambios) {
    const url = new URL(location.href);
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor === null || valor === undefined || valor === '') url.searchParams.delete(clave);
      else url.searchParams.set(clave, String(valor));
    }
    const nueva = url.pathname + url.search + url.hash;
    if (nueva !== location.pathname + location.search + location.hash) {
      history.replaceState(history.state, '', nueva);
    }
  }

  // La URL de esta pantalla tal como esta, para el ?volver= de un enlace.
  function aqui() {
    return location.pathname + location.search;
  }

  window.vtEstadoUrl = { leer, poner, aqui };
})();
