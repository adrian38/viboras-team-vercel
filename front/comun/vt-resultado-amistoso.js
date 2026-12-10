// Apuntar cómo quedó un amistoso jugado (fase 4 de ai_context/amistosos.md),
// en el panel de /partido, o corregirlo ya apuntado desde el Historial (fase
// 5, `corregir`). No pasa por /submit-result: aquello escribe en `matches`,
// y un amistoso no sale nunca de sus tablas.
//
// - La pareja: el del primer puesto y con quién jugó, elegido entre los otros
//   tres, marcada la del dibujo de la tarjeta, que es el orden en que se
//   apuntaron y no tiene por qué ser como jugaron. Casillas de radio y no
//   `.vt-segmentos`: son nombres, y uno largo no cabe en un tercio de fila
//   (a 375 px, «Prueba Cuatro» ya se cortaba).
// - El marcador, con `vtMarcador`, el de /submit-result. Puede quedarse a
//   medias; lo que no puede ser lo rechaza el servidor
//   (`api/_amistosos-marcador.js`) y su mensaje sale en la nota del panel.
// - Con los cuatro socios, si cuenta para el ranking (`.vt-segmentos`,
//   Amistoso por defecto, que es lo que se convocó). Entonces hace falta el
//   marcador completo y el partido se muda a ranking al guardarlo
//   (`api/_amistosos-a-ranking.js`). Con un invitado no sale: no puede ser.
//   Al corregir tampoco: el cambio de tipo tiene su boton en el Historial.
(function () {
  const el = vtDom.el;

  const nombreEn = (partido, puesto) => partido.plazas.find((p) => p.puesto === puesto)?.nombre || 'Invitado';

  function parejas(partido, alCambiar, marcada) {
    const caja = el('div', { class: 'vt-casillas' });
    for (const puesto of [2, 3, 4]) {
      caja.append(el('label', { class: 'vt-casilla' },
        el('input', { type: 'radio', name: 'pareja', value: puesto, checked: puesto === marcada, onchange: alCambiar }),
        ' ', el('span', {}, nombreEn(partido, puesto))));
    }
    return el('fieldset', { class: 'vt-field' }, el('legend', {}, `Pareja de ${nombreEn(partido, 1)}`), caja);
  }

  // Solo con los cuatro socios: una plaza de invitado no tiene `playerId`.
  const puedeSerRanking = (partido) => partido.plazas.every((p) => p.playerId);

  function tipos(alCambiar) {
    const caja = el('div', { class: 'vt-segmentos' });
    for (const [valor, texto] of [['amistoso', 'Amistoso'], ['ranking', 'Ranking']]) {
      caja.append(
        el('input', { type: 'radio', name: 'tipoResultado', id: `tipo-${valor}`, value: valor, checked: valor === 'amistoso', onchange: alCambiar }),
        el('label', { class: 'vt-segmentos__opcion', for: `tipo-${valor}` }, texto));
    }
    return el('fieldset', { class: 'vt-field' }, el('legend', {}, 'Tipo de partido'), caja);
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

  // Lo ya apuntado, para corregirlo: la pareja y los juegos como estaban.
  function apuntado(partido) {
    const r = partido.resultado || {};
    const valores = {};
    (r.sets || []).forEach(([a, b], i) => { valores[`s1${i + 1}`] = a; valores[`s2${i + 1}`] = b; });
    return { pareja: r.puestos?.[0]?.[1] || 2, valores, stb: r.formato === 'bo3_stb' };
  }

  // `alGuardar()` cuando el servidor lo acepta; `cerrar()` en «Cancelar».
  // `llamar` es la del API de partidos (`vtPartido.llamar` en /partido).
  function abrir(caja, partido, { alGuardar, cerrar, corregir = false, llamar = (...a) => window.vtPartido.llamar(...a) }) {
    const antes = corregir ? apuntado(partido) : { pareja: 2, valores: {}, stb: false };
    const error = nota();
    const equipos = el('p', { class: 'vt-small vt-mb-0' });
    const ayuda = el('p', { class: 'vt-small vt-muted vt-mb-0' });
    const elegida = () => Number(caja.querySelector('input[name=pareja]:checked')?.value) || 2;
    const tipo = () => caja.querySelector('input[name=tipoResultado]:checked')?.value || 'amistoso';
    const repintar = () => {
      equipos.textContent = equiposDice(partido, elegida());
      ayuda.textContent = tipo() === 'ranking'
        ? 'Cuenta para el ranking: hace falta el marcador completo, y pasa a ser un partido de ranking.'
        : 'Si se quedó a medias, apunta hasta donde llegasteis.';
    };
    const marcador = vtMarcador.crear({ valores: antes.valores, stb: antes.stb, alAvisar: (texto) => decir(error, texto) });
    const guardar = el('button', { type: 'button', class: 'vt-btn', onclick: async () => {
      guardar.disabled = true;
      const cuerpo = { id: partido.id, parejaDe1: elegida(), ...vtMarcador.leer(marcador) };
      const r = await llamar('resultado-amistoso', corregir ? { ...cuerpo, corregir: true } : { ...cuerpo, tipo: tipo() });
      guardar.disabled = false;
      if (!r.ok) { decir(error, r.mensaje); return; }
      await alGuardar(r.datos);
    } }, 'Guardar resultado');
    caja.replaceChildren(el('div', { class: 'vt-campos' },
      el('h2', { class: 'vt-sec-title vt-mb-0', tabindex: '-1' }, corregir ? 'Corregir el resultado' : '¿Cómo quedó?'),
      parejas(partido, repintar, antes.pareja), equipos, !corregir && puedeSerRanking(partido) ? tipos(repintar) : null, marcador, ayuda,
      error,
      el('div', { class: 'vt-partido__acciones' }, guardar,
        el('button', { type: 'button', class: 'vt-btn vt-btn--ghost', onclick: cerrar }, 'Cancelar'))));
    repintar();
    caja.hidden = false;
    caja.scrollIntoView({ block: 'nearest' });
  }

  window.vtResultadoAmistoso = { abrir };
})();
