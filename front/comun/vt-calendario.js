// «Añadir al calendario»: el boton de un partido completo, para quien juega.
//
// Es un enlace y no un boton con JavaScript: abrir otra app o descargar un
// fichero es navegar, y asi ningun navegador lo bloquea. El servidor decide si
// se puede y compone los dos destinos (`partido.calendario`, api/_calendario.js);
// aqui solo se elige. En iPhone y iPad, el .ics, que abre su calendario; en
// lo demas, Google Calendar con el evento relleno.
//
// Detalle: ai_context/anadir_al_calendario.md
(function () {
  // La misma deteccion que instalar.js: el iPad se declara MacIntel.
  const esIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const escapar = (texto) => texto.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

  function boton(partido) {
    if (!partido.calendario) return '';
    const destino = esIOS ? `href="${escapar(partido.calendario.ics)}"`
      : `href="${escapar(partido.calendario.google)}" target="_blank" rel="noopener"`;
    return `<a class="vt-btn vt-btn--ghost vt-btn--ancho" ${destino}>
      <span class="ms ms--sm notranslate" translate="no" aria-hidden="true">calendar_month</span>Añadir al calendario</a>`;
  }

  window.vtCalendario = { boton };
})();
