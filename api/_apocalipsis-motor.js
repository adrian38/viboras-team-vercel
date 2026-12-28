// El Apocalipsis: calendario de la fase clasificatoria, resultado de cada
// partido, clasificacion de los grupos, estado del torneo y lo que hay que
// comprobar antes de empezar. El cuadro eliminatorio esta en
// _apocalipsis-cuadro.js y las reglas sin cerrar en _apocalipsis-reglas.js.
//
// Sin base de datos ni HTTP: entran y salen objetos. Un torneo `t` es:
//
//   { formato, jornadas, parejas: [{ n, drive, reves }],
//     grupos: { A: [n...], B: [n...] }, puntuacion, desempates,
//     manual: { A: [n...], B: [n...] }, resoluciones: { [matchId]: n },
//     fases: { semis, final }, iniciado, cancelado, jugadores }
//
// y un partido { id, round, court, team1: [drive, reves], team2, juegos1,
// juegos2 }, que es la fila de `matches`.
//
// Detalle: ai_context/torneo_apocalipsis.md
import { comparaPorCriterios, FORMATOS, GRUPOS, JORNADAS_ELIMINATORIAS } from './_apocalipsis-reglas.js';

// --- Jornadas --------------------------------------------------------------

export const rondaDeSemis = (t) => t.jornadas + 1;
export const rondaFinal = (t) => t.jornadas + JORNADAS_ELIMINATORIAS;
export const esEliminatoria = (t, round) => round > t.jornadas;

// Cada pareja del grupo A se cruza con una del B en cada jornada. Con tantas
// jornadas como parejas por grupo como mucho, no se repite ningun cruce y
// nadie juega dos veces en la misma jornada. La primera jornada es la de la
// tabla del documento (A1-B1 en la pista 1).
//
// Rival y pista de la pareja i del grupo A en la jornada j (desde 0). Las dos
// cosas a la vez: ningun cruce se repite y ninguna pareja, de A ni de B,
// vuelve a una pista en la que ya jugo. Es un reparto razonable, no una regla.
//
// Con 5 por grupo basta sumar y restar (modulo 5): la pareja de B que juega
// en la pista c cambia de pista porque 2 es invertible modulo 5. Con 4 eso
// falla (B repetia pista en la 3.ª jornada), y la salida es contar en
// binario: rival i XOR j, pista i XOR SALTO_4[j]. Sale de buscar por fuerza
// bruta todas las combinaciones; aguanta las cuatro jornadas.
const SALTO_4 = [0, 2, 3, 1];

function cruceDeJornada(n, i, j) {
  if (n === 4) return { rival: i ^ j, pista: i ^ SALTO_4[j] };
  return { rival: (i + j) % n, pista: ((i - j) % n + n) % n };
}

export function calendarioClasificatorio(grupos, jornadas) {
  const n = grupos.A.length;
  const salida = [];
  for (let j = 0; j < jornadas; j++) {
    for (let i = 0; i < n; i++) {
      const { rival, pista } = cruceDeJornada(n, i, j);
      salida.push({ round: j + 1, court: pista + 1, p1: grupos.A[i], p2: grupos.B[rival] });
    }
  }
  return salida.sort((a, b) => (a.round - b.round) || (a.court - b.court));
}

export function equipoDe(pareja) {
  return [pareja.drive, pareja.reves];
}

export function parejaDelEquipo(t, equipo) {
  return t.parejas.find((p) => p.drive === equipo[0] && p.reves === equipo[1]) || null;
}

export function aPartido(t, enfrentamiento) {
  const porN = new Map(t.parejas.map((p) => [p.n, p]));
  return {
    round: enfrentamiento.round,
    court: enfrentamiento.court,
    team1: equipoDe(porN.get(enfrentamiento.p1)),
    team2: equipoDe(porN.get(enfrentamiento.p2))
  };
}

// --- Resultado de un partido ----------------------------------------------

// { p1, p2, gana, pierde, empate } con los numeros de pareja, o null si
// falta el marcador. En la fase clasificatoria un empate es un resultado. En
// la eliminatoria no: hace falta que un administrador diga quien pasa
// (`resoluciones`), y hasta entonces el partido no esta resuelto. No se elige
// a nadie por su cuenta.
export function resultadoDe(t, partido) {
  const a = parejaDelEquipo(t, partido.team1);
  const b = parejaDelEquipo(t, partido.team2);
  if (!a || !b) return null;
  const { juegos1: j1, juegos2: j2 } = partido;
  if (j1 === null || j1 === undefined || j2 === null || j2 === undefined) return null;
  const base = { p1: a.n, p2: b.n };
  if (j1 !== j2) {
    return { ...base, gana: j1 > j2 ? a.n : b.n, pierde: j1 > j2 ? b.n : a.n, empate: false };
  }
  if (!esEliminatoria(t, partido.round)) return { ...base, gana: null, pierde: null, empate: true };
  const elegido = (t.resoluciones || {})[partido.id];
  if (elegido !== a.n && elegido !== b.n) return null;
  return { ...base, gana: elegido, pierde: elegido === a.n ? b.n : a.n, empate: true };
}

// --- Clasificacion de un grupo ---------------------------------------------

function filaVacia(n) {
  return { n, jugados: 0, ganados: 0, empatados: 0, perdidos: 0, favor: 0, contra: 0, puntos: 0, partidos: [] };
}

function anota(fila, propios, ajenos, r, puntuacion, partido) {
  fila.jugados += 1;
  fila.favor += propios;
  fila.contra += ajenos;
  if (r.empate) { fila.empatados += 1; fila.puntos += puntuacion.empate; }
  else if (r.gana === fila.n) { fila.ganados += 1; fila.puntos += puntuacion.victoria; }
  else { fila.perdidos += 1; fila.puntos += puntuacion.derrota; }
  fila.partidos.push(partido.id);
}

// La tabla del grupo, solo con los partidos de la fase clasificatoria. Lo que
// siga empatado despues de todos los criterios lo ordena el orden manual del
// administrador; si no lo hay, las filas quedan marcadas `empate` y la
// clasificacion no esta cerrada.
export function clasificacionDeGrupo(t, partidos, letra) {
  const filas = new Map(t.grupos[letra].map((n) => [n, filaVacia(n)]));
  for (const partido of partidos) {
    if (esEliminatoria(t, partido.round)) continue;
    const r = resultadoDe(t, partido);
    if (!r) continue;
    if (filas.has(r.p1)) anota(filas.get(r.p1), partido.juegos1, partido.juegos2, r, t.puntuacion, partido);
    if (filas.has(r.p2)) anota(filas.get(r.p2), partido.juegos2, partido.juegos1, r, t.puntuacion, partido);
  }
  const manual = (t.manual || {})[letra] || [];
  const puestoManual = (n) => (manual.includes(n) ? manual.indexOf(n) : Infinity);
  const orden = [...filas.values()].sort((a, b) => comparaPorCriterios(a, b, t.desempates)
    || (puestoManual(a.n) - puestoManual(b.n) || 0)
    || (t.grupos[letra].indexOf(a.n) - t.grupos[letra].indexOf(b.n)));
  return marcarEmpates(orden, t.desempates, puestoManual).map((f, i) => ({ ...f, puesto: i + 1, grupo: letra }));
}

// Un bloque son las filas seguidas que empatan en todos los criterios. Esta
// resuelto solo si el administrador ha ordenado a todas las del bloque: con
// una sin ordenar, su sitio respecto a las demas no lo ha decidido nadie.
function marcarEmpates(orden, criterios, puestoManual) {
  const salida = orden.map((f) => ({ ...f, empate: false }));
  let inicio = 0;
  for (let i = 1; i <= salida.length; i++) {
    if (i < salida.length && comparaPorCriterios(salida[inicio], salida[i], criterios) === 0) continue;
    const bloque = salida.slice(inicio, i);
    if (bloque.length > 1 && !bloque.every((f) => Number.isFinite(puestoManual(f.n)))) {
      for (const f of bloque) f.empate = true;
    }
    inicio = i;
  }
  return salida;
}

// Los partidos de la fase clasificatoria que faltan por resolver.
export function pendientesClasificatoria(t, partidos) {
  return partidos.filter((p) => !esEliminatoria(t, p.round) && !resultadoDe(t, p));
}

// Lo que falta para que la fase clasificatoria este jugada entera, o null si
// no falta nada. Hasta entonces un empate en la tabla no se ordena: el
// calendario no depende de ella y un partido mas lo puede deshacer.
export function faltaEnClasificatoria(t, partidos) {
  const esperados = t.grupos.A.length * t.jornadas;
  const deLaFase = partidos.filter((p) => !esEliminatoria(t, p.round));
  if (deLaFase.length !== esperados) return 'Faltan partidos de la fase clasificatoria.';
  const pendientes = pendientesClasificatoria(t, partidos).length;
  if (pendientes) return `${pendientes === 1 ? 'Falta 1 resultado' : `Faltan ${pendientes} resultados`} de la fase clasificatoria.`;
  return null;
}

// La fase clasificatoria esta cerrada cuando estan todos sus partidos, todos
// tienen resultado y ningun puesto sigue empatado. Cualquier puesto cuenta:
// todos deciden un cruce de la jornada siguiente.
export function clasificacionCerrada(t, partidos) {
  const falta = faltaEnClasificatoria(t, partidos);
  if (falta) return { ok: false, motivo: falta };
  for (const letra of GRUPOS) {
    const empatadas = clasificacionDeGrupo(t, partidos, letra).filter((f) => f.empate);
    if (empatadas.length) {
      return { ok: false, motivo: `Hay un empate sin resolver en el grupo ${letra}.`, grupo: letra, parejas: empatadas.map((f) => f.n) };
    }
  }
  return { ok: true };
}

// --- Antes de empezar ------------------------------------------------------

// Todo lo que impide empezar, en el orden en que hay que arreglarlo.
export function problemasParaEmpezar(t) {
  const formato = FORMATOS[t.formato.jugadores];
  if (!formato) return ['El torneo solo se juega con 16 o 20 jugadores.'];
  const ids = t.jugadores.map((j) => j.id);
  if (ids.length !== formato.jugadores) return [`Faltan jugadores: hay ${ids.length} de ${formato.jugadores}.`];
  if (new Set(ids).size !== ids.length) return ['Hay un jugador repetido.'];
  if (t.parejas.length !== formato.parejas) return [`Faltan las parejas: hacen falta ${formato.parejas}.`];
  const enParejas = t.parejas.flatMap((p) => [p.drive, p.reves]);
  if (new Set(enParejas).size !== enParejas.length || enParejas.some((id) => !ids.includes(id))
    || enParejas.length !== ids.length) {
    return ['Cada jugador tiene que estar en una pareja, y en una sola.'];
  }
  if (!t.parejasConfirmadas) return ['Faltan por confirmar las parejas.'];
  return problemasDeLosGrupos(t, formato);
}

function problemasDeLosGrupos(t, formato) {
  const { A = [], B = [] } = t.grupos || {};
  if (A.length !== formato.porGrupo || B.length !== formato.porGrupo) {
    return [`Faltan los grupos: ${formato.porGrupo} parejas en cada uno.`];
  }
  const todas = [...A, ...B];
  const ns = t.parejas.map((p) => p.n);
  if (new Set(todas).size !== todas.length || todas.some((n) => !ns.includes(n))) {
    return ['Cada pareja tiene que estar en un grupo, y en uno solo.'];
  }
  if (t.jornadas > formato.porGrupo) return [`Con ${formato.porGrupo} parejas por grupo caben ${formato.porGrupo} jornadas como mucho.`];
  return [];
}

// --- Estado ------------------------------------------------------------------

// El estado no se guarda: sale de lo que hay. Asi no puede quedarse diciendo
// una cosa mientras los datos dicen otra.
export function estadoDe(t, partidos, finalCompleta) {
  if (t.cancelado) return 'cancelado';
  if (!t.iniciado) {
    if (!t.jugadores.length) return 'borrador';
    if (t.jugadores.length < t.formato.jugadores || !t.parejasConfirmadas) return 'inscripciones';
    return problemasParaEmpezar(t).length ? 'parejas' : 'preparado';
  }
  if (t.fases?.final) return finalCompleta ? 'finalizado' : 'final';
  if (t.fases?.semis) return 'semifinales';
  return 'clasificatoria';
}

export const ESTADOS = {
  borrador: 'Borrador',
  inscripciones: 'Inscripciones abiertas',
  parejas: 'Parejas configuradas',
  preparado: 'Preparado para empezar',
  clasificatoria: 'Fase clasificatoria',
  semifinales: 'Semifinales',
  final: 'Jornada final',
  finalizado: 'Torneo terminado',  // lo mismo que dice /pozo
  cancelado: 'Cancelado'
};

const PREPARACION = ['configurar', 'jugadores', 'parejas', 'grupos', 'cancelar'];

// Que se puede hacer en cada estado. El API lo comprueba antes de cada
// accion; la pantalla lo usa para no ensenar botones que no van a funcionar.
export const PERMITIDAS = {
  borrador: PREPARACION,
  inscripciones: PREPARACION,
  parejas: PREPARACION,
  preparado: [...PREPARACION, 'iniciar'],
  clasificatoria: ['resultado', 'desempate', 'generarSemis', 'cancelar'],
  semifinales: ['resultado', 'desempate', 'generarFinal', 'cancelar'],
  final: ['resultado', 'desempate', 'cancelar'],
  finalizado: ['resultado', 'desempate'],
  cancelado: []
};
