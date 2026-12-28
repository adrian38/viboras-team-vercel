// /apocalipsis-cartel?id=N: el cuadro de un Apocalipsis pintado como el
// cartel del grupo, sobre su fondo. Solo pinta: los resultados se apuntan en
// /apocalipsis. Lo que todavia no se ha jugado sale en blanco, como en el
// cartel en papel; nada se rellena con un dato que la base no tenga.
//
// De donde sale cada casilla (todo de getApocalipsis):
// - centro: las clasificaciones de los dos grupos, cuando ya estan cerrados
//   (la jornada de semifinales esta formada); antes, solo el puesto;
// - cajas de pista: la jornada de semifinales y cruces, pista a pista;
// - cajas de puesto: la jornada final, pista a pista (1 = final, 2 = bronce,
//   3 = 5.º, 4 = 7.º y, con 20 jugadores, 5 = 9.º);
// - medallas: quien gana cada partido de la jornada final;
// - clasificacion final: `final`, que el API da al terminar el torneo.
// Detalle: ai_context/torneo_apocalipsis.md.

const el = vtDom.el;

const PUESTOS = ['Final', 'Partido por el bronce', 'Partido por el puesto 5.º', 'Partido por el puesto 7.º', 'Partido por el puesto 9.º'];
const MEDALLAS = [1, 3, 5, 7, 9];
const CRUCES = ['Semifinal 1', 'Semifinal 2', 'Terceros de grupo', 'Cuartos de grupo', 'Quintos de grupo'];

// Lo mismo que /apocalipsis cuando el cruce aun no esta formado
// (cruceSinFormar en apocalipsis-tablas.js).
function cruceSinFormar(pista) {
  if (pista === 1) return [['1.º A'], ['2.º B']];
  if (pista === 2) return [['1.º B'], ['2.º A']];
  return [[`${pista}.º A`], [`${pista}.º B`]];
}

const nombresDe = (equipo) => (equipo || []).map((j) => j.nombre);
const nombresDePareja = (p) => (p ? [p.drive && p.drive.nombre, p.reves && p.reves.nombre].filter(Boolean) : []);

// La pista como la apunto el administrador, sin repetir «pista».
function pistaDe(partido) {
  const club = partido && partido.pistaClub;
  if (!club) return partido ? `Pista ${partido.pista}` : null;
  return /^pista\b/i.test(club) ? club : `Pista ${club}`;
}

// Una casilla: un nombre por linea y, si lo hay, el marcador.
function hueco(nombres, opciones = {}) {
  const { juegos = null, gana = false, vacio = false, antes = null } = opciones;
  return el('div', { class: 'cartel__hueco' + (gana ? ' cartel__hueco--gana' : '') + (vacio ? ' cartel__hueco--vacio' : '') },
    antes ? el('span', { class: 'cartel__orden', texto: antes }) : null,
    el('span', { class: 'cartel__nombres' }, nombres.map((n) => el('span', { texto: n }))),
    juegos === null ? null : el('span', { class: 'cartel__juegos', texto: String(juegos) }));
}

function huecosDePartido(partido, sinFormar) {
  if (!partido) return (sinFormar || [[], []]).map((n) => hueco(n, { vacio: true }));
  const gana = (pareja) => Boolean(partido.gana && pareja && partido.gana === pareja.n);
  return [
    hueco(nombresDe(partido.team1), { juegos: partido.juegos1, gana: gana(partido.pareja1) }),
    hueco(nombresDe(partido.team2), { juegos: partido.juegos2, gana: gana(partido.pareja2) })
  ];
}

function caja(titulo, clase, sub, ...huecos) {
  return el('div', { class: 'cartel__caja' + (clase ? ' ' + clase : '') },
    titulo ? el('div', { class: 'cartel__cabeza', texto: titulo }) : null,
    sub ? el('div', { class: 'cartel__pista', texto: sub }) : null,
    ...huecos);
}

function cajaDeCruce(jornada, pista) {
  const partido = jornada && jornada.formada ? jornada.partidos.find((p) => p.pista === pista) : null;
  const titulo = (partido && partido.cruce) || CRUCES[pista - 1];
  return caja(titulo, 'cartel__caja--pista', pistaDe(partido), ...huecosDePartido(partido, cruceSinFormar(pista)));
}

function cajaDePuesto(jornada, pista) {
  const partido = jornada && jornada.formada ? jornada.partidos.find((p) => p.pista === pista) : null;
  return caja(PUESTOS[pista - 1], null, pistaDe(partido), ...huecosDePartido(partido));
}

function medalla(jornada, pista) {
  const n = MEDALLAS[pista - 1];
  const partido = jornada && jornada.formada ? jornada.partidos.find((p) => p.pista === pista) : null;
  let nombres = [];
  if (partido && partido.gana) nombres = nombresDe(partido.gana === partido.pareja1.n ? partido.team1 : partido.team2);
  const metal = n === 1 ? 'oro' : (n === 3 ? 'bronce' : 'plata');
  return el('div', { class: 'cartel__premio' },
    el('span', { class: `cartel__medalla cartel__medalla--${metal}`, 'aria-label': `Puesto ${n}`, texto: String(n) }),
    caja(null, null, null, hueco(nombres, { vacio: !nombres.length })));
}

function cajaDeGrupo(d, grupo, cerrados) {
  const filas = cerrados ? (d.clasificaciones[grupo] || []) : (d.grupos[grupo] || []).map((_, i) => ({ puesto: i + 1 }));
  return caja(`Grupo ${grupo}`, 'cartel__caja--grupo', null,
    ...filas.map((f) => hueco(nombresDePareja(f.pareja), { antes: `${f.puesto}.º`, vacio: !cerrados })));
}

function clasificacionFinal(d) {
  const filas = [];
  for (let puesto = 1; puesto <= d.formato.parejas; puesto++) {
    const f = (d.final || []).find((x) => x.puesto === puesto);
    filas.push(el('div', { class: 'cartel__fila' },
      el('span', { class: 'cartel__num', texto: String(puesto).padStart(2, '0') }),
      el('span', { class: 'cartel__fila-nombre', texto: f ? nombresDePareja(f.pareja).join(' y ') : '' })));
  }
  return el('div', { class: 'cartel__clasificacion' },
    el('div', { class: 'cartel__cabeza cartel__cabeza--grande', texto: 'Clasificación final' }), ...filas);
}

function columna(lado, piezas) {
  return el('div', { class: `cartel__col cartel__col--${lado}` }, piezas);
}

function pintarCartel(d) {
  const semis = d.jornadas.find((j) => j.fase === 'semifinales');
  const final = d.jornadas.find((j) => j.fase === 'final');
  const pistas = Array.from({ length: d.formato.pistas }, (_, i) => i + 1);
  const izquierda = pistas.slice(0, 2);
  const derecha = pistas.slice(2);
  const cerrados = Boolean(semis && semis.formada);
  return el('div', { class: 'cartel' },
    el('div', { class: 'cartel__titulo' }, el('span', { texto: d.evento.nombre }), el('span', { texto: d.evento.fecha })),
    el('div', { class: 'cartel__cuadro' },
      columna('izq', izquierda.map((p) => medalla(final, p))),
      columna('izq', izquierda.map((p) => cajaDePuesto(final, p))),
      columna('izq', izquierda.map((p) => cajaDeCruce(semis, p))),
      columna('centro', ['A', 'B'].map((g) => cajaDeGrupo(d, g, cerrados))),
      columna('der', derecha.map((p) => cajaDeCruce(semis, p))),
      columna('der', derecha.map((p) => cajaDePuesto(final, p))),
      columna('der', derecha.map((p) => medalla(final, p)))),
    clasificacionFinal(d));
}

function avisar(texto) {
  const aviso = document.getElementById('aviso');
  aviso.textContent = texto;
}

// La imagen se prepara nada mas pintar el cartel, no al pulsar: Safari solo
// deja abrir la hoja de compartir justo despues del toque. Si falla, el
// siguiente toque lo vuelve a intentar.
function montarCompartir(cartel, evento) {
  const boton = document.getElementById('compartir');
  const nombre = `cartel-apocalipsis-${evento.fecha.replace(/\D+/g, '-')}`;
  let imagen = null;
  const preparar = () => {
    if (!imagen) {
      imagen = cartelImagen.archivo(cartel, nombre, vtCompartirPartido.tipoDeImagen());
      imagen.catch(() => { imagen = null; });
    }
    return imagen;
  };
  const compartir = async () => {
    avisar('');
    try {
      await vtCompartirPartido.compartirImagen(await preparar());
    } catch (error) {
      avisar('No se pudo preparar la imagen del cartel. Inténtalo otra vez.');
    }
  };
  boton.append(
    el('span', { class: 'ms ms--sm notranslate', translate: 'no', 'aria-hidden': 'true', texto: 'share' }),
    vtCompartirPartido.etiqueta());
  boton.addEventListener('click', () => vtDom.unaVez(boton, compartir));
  boton.hidden = false;
  preparar();
}

async function arrancar() {
  const id = Number(new URLSearchParams(location.search).get('id'));
  if (!Number.isInteger(id) || id <= 0) { avisar('Falta el torneo: entra desde su pantalla, en «Cuadro».'); return; }
  let torneo;
  try {
    torneo = await vtApi.pedir(`/api/read?action=getApocalipsis&id=${id}&ts=${Date.now()}`, undefined,
      'No se pudo cargar el torneo.');
  } catch (error) {
    vtCargando.fallo(document.getElementById('cartel'), error, arrancar);
    return;
  }
  const cartel = pintarCartel(torneo);
  const ampliar = document.getElementById('ampliar');
  const abrir = () => vtVisor.abrir(cartel, 'Cartel del Apocalipsis');
  cartel.addEventListener('click', abrir);
  ampliar.addEventListener('click', abrir);
  document.getElementById('cartel').replaceWith(cartel);
  ampliar.hidden = false;
  montarCompartir(cartel, torneo.evento);
  document.getElementById('nota').hidden = torneo.estado === 'finalizado';
}

document.addEventListener('DOMContentLoaded', () => {
  window.vtCargando.arranque(arrancar, 'Pintando el cartel');
});
