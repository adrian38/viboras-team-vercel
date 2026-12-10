// Apuntar cómo quedó un amistoso jugado (fase 4 de ai_context/amistosos.md),
// en el panel de /partido. No pasa por /submit-result: aquello escribe en
// `matches`, y un amistoso no sale nunca de sus tablas.
//
// - La pareja: el del primer puesto y con quién jugó, elegido entre los otros
//   tres, marcada la del dibujo de la tarjeta, que es el orden en que se
//   apuntaron y no tiene por qué ser como jugaron. Casillas de radio y no
//   `.vt-segmentos`: son nombres, y uno largo no cabe en un tercio de fila
//   (a 375 px, «Prueba Cuatro» ya se cortaba).
// - El marcador, con `vtMarcador`, el de /submit-result. Puede quedarse a
//   medias; lo que no puede ser lo rechaza el servidor
//   (`api/_amistosos-marcador.js`) y su mensaje sale en la nota del panel.
(function () {
  const el = vtDom.el;

  const nombreEn = (partido, puesto) => partido.plazas.find((p) => p.puesto === puesto)?.nombre || 'Invitado';

  function parejas(partido, alCambiar) {
    const caja = el('div', { class: 'vt-casillas' });
    for (const puesto of [2, 3, 4]) {
      caja.append(el('label', { class: 'vt-casilla' },
        el('input', { type: 'radio', name: 'pareja', value: puesto, checked: puesto === 2, onchange: alCambiar }),
        ' ', el('span', {}, nombreEn(partido, puesto))));
    }
    return el('fieldset', { class: 'vt-field' }, el('legend', {}, `Pareja de ${nombreEn(partido, 1)}`), caja);
  }

  function equiposDice(partido, pareja) {
    const otros = [2, 3, 4].filter((p) => p !== pareja);
    const equipo = (puestos) => puestos.map((p) => nombreEn(partido, p)).join(' y ');
    return `Equipo 1: ${equipo([1, pareja])}. Equipo 2: ${equipo(otros)}.`;
  }

  function nota() {
    return el('p', { class: 'vt-nota-aviso vt-nota-aviso--error vt-mb-0', role: 'alert', hidden: true },
      el('span', { class: 'ms notranslate', translate: 'no', 'aria-hidden': 'true' }, 'error'), el('span', {}));
  }

  function decir(caja, texto) {
    caja.lastElementChild.textContent = texto || '';
    caja.hidden = !texto;
  }

  // `alGuardar()` cuando el servidor lo acepta; `cerrar()` en «Cancelar».
  function abrir(caja, partido, { alGuardar, cerrar }) {
    const error = nota();
    const equipos = el('p', { class: 'vt-small vt-mb-0' });
    const elegida = () => Number(caja.querySelector('input[name=pareja]:checked')?.value) || 2;
    const repintar = () => { equipos.textContent = equiposDice(partido, elegida()); };
    const marcador = vtMarcador.crear({ stb: false, alAvisar: (texto) => decir(error, texto) });
    const guardar = el('button', { type: 'button', class: 'vt-btn', onclick: async () => {
      guardar.disabled = true;
      const r = await vtPartido.llamar('resultado-amistoso', { id: partido.id, parejaDe1: elegida(), ...vtMarcador.leer(marcador) });
      guardar.disabled = false;
      if (!r.ok) { decir(error, r.mensaje); return; }
      await alGuardar(r.datos);
    } }, 'Guardar resultado');
    caja.replaceChildren(el('div', { class: 'vt-campos' },
      el('h2', { class: 'vt-sec-title vt-mb-0' }, '¿Cómo quedó?'),
      parejas(partido, repintar), equipos, marcador,
      el('p', { class: 'vt-small vt-muted vt-mb-0' }, 'Si se quedó a medias, apunta hasta donde llegasteis.'),
      error,
      el('div', { class: 'vt-partido__acciones' }, guardar,
        el('button', { type: 'button', class: 'vt-btn vt-btn--ghost', onclick: cerrar }, 'Cancelar'))));
    repintar();
    caja.hidden = false;
    caja.scrollIntoView({ block: 'nearest' });
  }

  window.vtResultadoAmistoso = { abrir };
})();
