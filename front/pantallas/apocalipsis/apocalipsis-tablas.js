// Las tablas de /apocalipsis: la clasificacion de cada grupo, el cuadro
// eliminatorio, la clasificacion final y las reglas con que se juega. Usa
// las piezas de apocalipsis.js (el, titulo, estado...).
//
// Detalle: ai_context/torneo_apocalipsis.md

// --- Grupos ----------------------------------------------------------------

// JF y JC se esconden en el movil (.vt-solo-ancho): la fila ya dice su
// diferencia, y con ellas la tabla no cabia en 375 px.
const SOLO_ANCHO = ['JF', 'JC'];

function celdaNum(texto, soloAncho = false) {
  return el('td', { class: 'vt-num' + (soloAncho ? ' vt-solo-ancho' : ''), texto: String(texto) });
}

function claseDeColumna(t, i) {
  if (i === 1) return '';
  return 'vt-num' + (SOLO_ANCHO.includes(t) ? ' vt-solo-ancho' : '');
}

function filaDeGrupo(f) {
  const d = estado.datos;
  const pasa = f.puesto <= 2 && !f.empate;
  const clase = [pasa ? 'apo__fila--pasa' : '', f.n === d.yo.pareja ? 'apo__fila--mia' : ''].filter(Boolean).join(' ') || null;
  return el('tr', { class: clase },
    celdaNum(f.puesto),
    el('td', {}, nombresDePareja(f.pareja), ' ',
      f.porOrdenar ? el('span', { class: 'vt-chip vt-chip--rojo', texto: 'empate' }) : null),
    celdaNum(f.jugados), celdaNum(f.ganados), celdaNum(f.perdidos),
    celdaNum(f.favor, true), celdaNum(f.contra, true), celdaNum(conSigno(f.favor - f.contra)), celdaNum(f.puntos));
}

function tablaDeGrupo(letra, filas) {
  // Sin columna de empatados: un empate a juegos no se puede apuntar.
  const cabeza = ['#', 'Pareja', 'PJ', 'G', 'P', 'JF', 'JC', 'Dif', 'Pts'];
  return el('div', {},
    el('h4', { class: 'apo__sub', texto: 'Grupo ' + letra }),
    el('div', { class: 'vt-table-wrap' },
      el('table', { class: 'vt-table apo__tabla' },
        el('thead', {}, el('tr', {}, cabeza.map((t, i) => el('th', { class: claseDeColumna(t, i), texto: t })))),
        el('tbody', {}, filas.map(filaDeGrupo)))));
}

// Lo que sigue empatado despues de todos los criterios lo ordena un
// administrador, pareja a pareja: «¿cual va primero?» hasta que queda una.
// Devuelve el orden, o null si cierra el dialogo. Lo usa tambien escribir(),
// cuando corregir un resultado deja un empate con el cuadro ya formado.
async function pedirOrden(letra, empatadas, explicacion) {
  const quedan = [...empatadas];
  const orden = [];
  while (quedan.length > 1) {
    const n = await vtDialogo.elegir({
      titulo: `Grupo ${letra}: ¿quién va por delante?`,
      texto: orden.length ? `Ya ordenadas: ${orden.map((x) => etiquetaDePareja(parejaPorN(x))).join(', ')}.` : explicacion,
      opciones: quedan.map((x) => ({ texto: etiquetaDePareja(parejaPorN(x)), valor: x }))
    });
    if (n === null) return null;
    orden.push(n);
    quedan.splice(quedan.indexOf(n), 1);
  }
  return [...orden, ...quedan];
}

async function ordenarEmpatadas(letra) {
  const empatadas = estado.datos.clasificaciones[letra].filter((f) => f.porOrdenar).map((f) => f.n);
  const orden = await pedirOrden(letra, empatadas, 'Empatan en todos los criterios. Elige la que queda mejor clasificada.');
  if (orden && await escribir('desempate', { grupo: letra, orden })) { window.vtToast('Empate resuelto'); await recargar(); }
}

function pintarClasificaciones() {
  const d = estado.datos;
  const caja = vaciar('clasificaciones');
  caja.hidden = !d.parejasConfirmadas || !d.grupos.A.length;
  if (caja.hidden) return;
  caja.append(titulo('Grupos'));
  const rejilla = el('div', { class: 'apo__grupos' });
  for (const letra of ['A', 'B']) {
    const caja2 = tablaDeGrupo(letra, d.clasificaciones[letra]);
    if (puede('desempate') && d.clasificaciones[letra].some((f) => f.porOrdenar)) {
      caja2.append(el('div', { class: 'vt-acciones' },
        el('button', { type: 'button', class: 'vt-btn vt-btn--ghost vt-btn--sm', onclick: () => ordenarEmpatadas(letra) }, icono('sort'), 'Ordenar las empatadas')));
    }
    rejilla.append(caja2);
  }
  caja.append(rejilla, el('p', { class: 'vt-small vt-mt-sm',
    texto: `En la fase de grupos cada pareja juega contra las del otro grupo y suma en el suyo. Orden: ${d.criterios.join(' → ')}. Lo que siga empatado lo ordena un administrador. Los dos primeros de cada grupo juegan las semifinales (sombreados).` }));
}

// --- Cuadro ------------------------------------------------------------------

// Lo que se juega en cada cruce antes de saber quien: las mismas reglas que
// api/_apocalipsis-cuadro.js, escritas para leer.
function cruceSinFormar(fase, pista, parejasPorGrupo) {
  if (fase === 'semifinales') {
    if (pista === 1) return 'Semifinal 1: 1.º A contra 2.º B';
    if (pista === 2) return 'Semifinal 2: 1.º B contra 2.º A';
    return `${pista}.º A contra ${pista}.º B`;
  }
  const veinte = parejasPorGrupo === 5;
  return [
    'Final: las ganadoras de las semifinales',
    'Puestos 3.º y 4.º: las perdedoras de las semifinales',
    'Puestos 5.º y 6.º: las ganadoras de los cruces de terceros y cuartos',
    veinte ? 'Puestos 7.º y 8.º: dos de las perdedoras de terceros y cuartos y la ganadora de quintos' : 'Puestos 7.º y 8.º: las perdedoras de los cruces de terceros y cuartos',
    'Puestos 9.º y 10.º: la que queda fuera del 7.º y 8.º y la perdedora de quintos'
  ][pista - 1];
}

function pintarCuadro() {
  const d = estado.datos;
  const caja = vaciar('cuadro');
  caja.hidden = !d.parejasConfirmadas || !d.grupos.A.length;
  if (caja.hidden) return;
  const cabeza = titulo('Cuadro');
  const volver = encodeURIComponent(`/apocalipsis?id=${d.evento.id}`);
  cabeza.append(el('a', { class: 'vt-btn vt-btn--quiet vt-btn--sm apo__cartel', href: `/apocalipsis-cartel?id=${d.evento.id}&volver=${volver}` },
    icono('emoji_events'), 'Ver cartel'));
  caja.append(cabeza);
  for (const j of d.jornadas.filter((x) => x.fase !== 'clasificatoria')) {
    caja.append(el('h4', { class: 'apo__sub', texto: `${j.fase === 'semifinales' ? 'Semifinales y cruces' : 'Jornada final'}${j.horario ? ' · ' + j.horario : ''}` }));
    if (j.formada) { for (const p of j.partidos) caja.append(filaDePartido(p, false)); continue; }
    for (let pista = 1; pista <= d.formato.pistas; pista++) {
      caja.append(el('div', { class: 'partido' },
        el('span', { class: 'partido__pista', texto: String(pista) }),
        el('span', { class: 'partido__equipo', texto: cruceSinFormar(j.fase, pista, d.formato.porGrupo) })));
    }
  }
  caja.append(el('p', { class: 'vt-small vt-mt-sm', texto: 'Nadie queda eliminado: todas las parejas juegan las dos jornadas y acaban con un puesto.' }));
}

// --- Clasificacion final -------------------------------------------------------

function resultadosDePareja(n) {
  const salida = [];
  for (const j of estado.datos.jornadas) {
    for (const p of j.partidos) {
      if (![p.pareja1, p.pareja2].some((x) => x && x.n === n) || p.juegos1 === null) continue;
      const soy1 = p.pareja1.n === n;
      const rival = parejaPorN((soy1 ? p.pareja2 : p.pareja1).n);
      const marcador = soy1 ? `${p.juegos1} – ${p.juegos2}` : `${p.juegos2} – ${p.juegos1}`;
      const color = p.gana === n ? 'vt-chip--verde' : (p.gana === null ? 'vt-chip--apagado' : 'vt-chip--rojo');
      salida.push(el('li', {}, `Jornada ${j.numero}${p.cruce ? ' (' + p.cruce + ')' : ''}: contra ${etiquetaDePareja(rival)} `,
        el('span', { class: 'vt-chip ' + color, texto: marcador })));
    }
  }
  return el('ul', { class: 'vt-small' }, salida);
}

function filaFinal(f) {
  const medalla = f.puesto <= 3 ? ' vt-puesto--' + f.puesto : '';
  return el('tr', { class: f.n === estado.datos.yo.pareja ? 'apo__fila--mia' : null },
    el('td', { class: 'vt-num' }, el('span', { class: 'vt-puesto' + medalla, texto: String(f.puesto) })),
    el('td', { texto: nombresDePareja(f.pareja) }),
    el('td', { class: 'vt-num', texto: f.pareja.grupo || '' }),
    celdaNum(f.jugados), celdaNum(f.ganados), celdaNum(f.perdidos),
    celdaNum(f.favor, true), celdaNum(f.contra, true), celdaNum(conSigno(f.favor - f.contra)));
}

function pintarFinal() {
  const d = estado.datos;
  const caja = vaciar('final');
  caja.hidden = !d.final;
  if (!d.final) return;
  const cabeza = ['#', 'Pareja', 'Grupo', 'PJ', 'G', 'P', 'JF', 'JC', 'Dif'];
  const podio = d.final.slice(0, 3).map((f) => el('p', {}, el('span', { class: `vt-puesto vt-puesto--${f.puesto}`, texto: String(f.puesto) }), ' ', nombresDePareja(f.pareja)));
  caja.append(titulo('Clasificación final'), ...podio,
    el('div', { class: 'vt-table-wrap vt-mt-md' },
      el('table', { class: 'vt-table apo__tabla' },
        el('thead', {}, el('tr', {}, cabeza.map((t, i) => el('th', { class: claseDeColumna(t, i), texto: t })))),
        el('tbody', {}, d.final.map(filaFinal)))),
    el('p', { class: 'vt-small vt-mt-sm', texto: 'El puesto lo decide el último partido de cada pareja. Los dos de una pareja comparten puesto.' }));
  for (const f of d.final) {
    caja.append(el('details', { class: 'ronda vt-plegable' },
      el('summary', {}, el('h4', { texto: `${f.puesto}.º · ${nombresDePareja(f.pareja)}` })),
      el('div', { class: 'vt-mt-sm' }, resultadosDePareja(f.n))));
  }
}

// --- Reglas --------------------------------------------------------------------

function pintarReglas() {
  const d = estado.datos;
  const caja = vaciar('reglas');
  caja.hidden = false;
  const p = d.config.puntuacion;
  const lineas = [
    `Fase de grupos: ${d.config.jornadas} jornadas. Cada pareja juega una vez por jornada contra una del otro grupo, sin repetir rival.`,
    `Puntos: ganar ${p.victoria}, perder ${p.derrota}. Desempates: ${d.criterios.join(' → ')}; lo que siga empatado, a mano.`,
    'Semifinales: 1.º A contra 2.º B y 1.º B contra 2.º A. El resto, 3.º contra 3.º, 4.º contra 4.º…',
    'Un empate a juegos no vale: se juega la bola de oro y se apunta cómo queda.',
    d.formato.porGrupo === 5 ? 'Puestos 7.º y 8.º: de las tres candidatas pasan dos de grupos distintos; si se repite grupo, la mejor clasificada en la fase de grupos.' : null,
    'Los partidos no cuentan para el rating. El torneo cuenta su punto de Actividad en el ranking, como un pozo.'
  ].filter(Boolean);
  caja.append(titulo('Reglas de este torneo'),
    el('p', { class: 'vt-nota-aviso', texto: 'Provisionales: la puntuación, los desempates, cómo se forman parejas y grupos y quién juega por el 7.º y 8.º están pendientes de que el grupo los confirme.' }),
    el('ul', { class: 'vt-small' }, lineas.map((t) => el('li', { texto: t }))));
}
