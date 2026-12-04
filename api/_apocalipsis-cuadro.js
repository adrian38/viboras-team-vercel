// El cuadro eliminatorio del Apocalipsis: la jornada de semifinales, la
// jornada final, la clasificacion definitiva y como se ponen al dia los
// partidos guardados cuando cambia un resultado anterior.
//
// Todas las parejas juegan las dos jornadas: nadie queda eliminado. La pista
// de la app es el numero del cruce (la 1 es la semifinal 1, la 3 el cruce de
// terceros...), no la pista del club, que es `config.pistas[pista - 1]`.
//
// Sin base de datos ni HTTP. Detalle: ai_context/torneo_apocalipsis.md
import { seleccionPuestos7y8 } from './_apocalipsis-reglas.js';
import {
  aPartido, clasificacionCerrada, clasificacionDeGrupo, resultadoDe, rondaDeSemis, rondaFinal
} from './_apocalipsis-motor.js';

// Primera jornada eliminatoria, con las tablas de los dos grupos ya cerradas:
//
//   pista 1  1.º A contra 2.º B     semifinal 1
//   pista 2  1.º B contra 2.º A     semifinal 2
//   pista k  k.º A contra k.º B     del 3.º al ultimo de grupo
export function cruces(t, tablaA, tablaB) {
  const ronda = rondaDeSemis(t);
  const salida = [
    { round: ronda, court: 1, p1: tablaA[0].n, p2: tablaB[1].n },
    { round: ronda, court: 2, p1: tablaB[0].n, p2: tablaA[1].n }
  ];
  for (let k = 3; k <= tablaA.length; k++) {
    salida.push({ round: ronda, court: k, p1: tablaA[k - 1].n, p2: tablaB[k - 1].n });
  }
  return salida;
}

export function nombreDelCruce(t, round, court) {
  if (round === rondaDeSemis(t)) {
    if (court <= 2) return `Semifinal ${court}`;
    return `${['', '', '', 'Terceros', 'Cuartos', 'Quintos'][court] || court + '.º'} de grupo`;
  }
  if (round === rondaFinal(t)) {
    if (court === 1) return 'Final';
    return `Puestos ${2 * court - 1}.º y ${2 * court}.º`;
  }
  return null;
}

// Jornada final. Con los resultados de la jornada de semifinales:
//
//   pista 1  ganadoras de las semifinales        1.º y 2.º
//   pista 2  perdedoras de las semifinales       3.º y 4.º
//   pista 3  ganadoras de los cruces 3 y 4       5.º y 6.º
//   16 jugadores:
//   pista 4  perdedoras de los cruces 3 y 4      7.º y 8.º
//   20 jugadores (PROVISIONAL, seleccionPuestos7y8):
//   pista 4  dos de: perdedoras de 3 y 4, ganadora de 5      7.º y 8.º
//   pista 5  la que queda fuera y la perdedora de 5          9.º y 10.º
//
// `porCruce` es el resultado de cada pista de semifinales; `puestoEnGrupo`,
// el grupo y el puesto de liguilla de cada pareja.
export function finales(t, porCruce, puestoEnGrupo) {
  const ronda = rondaFinal(t);
  const r = (k) => porCruce.get(k);
  const salida = [
    { round: ronda, court: 1, p1: r(1).gana, p2: r(2).gana },
    { round: ronda, court: 2, p1: r(1).pierde, p2: r(2).pierde },
    { round: ronda, court: 3, p1: r(3).gana, p2: r(4).gana }
  ];
  if (!r(5)) {
    salida.push({ round: ronda, court: 4, p1: r(3).pierde, p2: r(4).pierde });
    return salida;
  }
  const candidata = (n) => ({ pareja: n, ...puestoEnGrupo.get(n) });
  const { elegidas, fuera } = seleccionPuestos7y8([candidata(r(3).pierde), candidata(r(4).pierde), candidata(r(5).gana)]);
  salida.push({ round: ronda, court: 4, p1: elegidas[0].pareja, p2: elegidas[1].pareja });
  salida.push({ round: ronda, court: 5, p1: fuera.pareja, p2: r(5).pierde });
  return salida;
}

function resultadosDeLaRonda(t, partidos, round) {
  const deLaRonda = partidos.filter((p) => p.round === round);
  const porCruce = new Map();
  for (const p of deLaRonda) {
    const r = resultadoDe(t, p);
    if (!r) return null;
    porCruce.set(p.court, r);
  }
  return porCruce.size === t.grupos.A.length ? porCruce : null;
}

function puestosEnGrupo(tablas) {
  return new Map(tablas.flat().map((f) => [f.n, { grupo: f.grupo, puesto: f.puesto }]));
}

// Lo que deberian ser las jornadas eliminatorias con lo que hay ahora. Solo
// las que el administrador ya abrio (`t.fases`): una jornada que no se puede
// formar devuelve su fase como cerrada, y quien llama la borra.
export function eliminatoriasDeseadas(t, partidos) {
  const salida = { partidos: [], fases: { semis: false, final: false } };
  if (!t.fases?.semis || !clasificacionCerrada(t, partidos).ok) return salida;
  const tablas = ['A', 'B'].map((l) => clasificacionDeGrupo(t, partidos, l));
  salida.partidos.push(...cruces(t, tablas[0], tablas[1]).map((e) => aPartido(t, e)));
  salida.fases.semis = true;
  if (!t.fases.final) return salida;
  const enGuardados = partidos.filter((p) => p.round === rondaDeSemis(t));
  const mismos = salida.partidos.every((d) => enGuardados.some((g) => g.court === d.court && mismoEquipo(g, d)));
  const porCruce = mismos ? resultadosDeLaRonda(t, partidos, rondaDeSemis(t)) : null;
  if (!porCruce) return salida;
  salida.partidos.push(...finales(t, porCruce, puestosEnGrupo(tablas)).map((e) => aPartido(t, e)));
  salida.fases.final = true;
  return salida;
}

// La clasificacion definitiva: el que gana en la pista k de la final queda
// (2k - 1).º y el que pierde, 2k.º. null mientras falte algun resultado.
export function clasificacionFinal(t, partidos) {
  if (!t.fases?.final) return null;
  const porCruce = resultadosDeLaRonda(t, partidos, rondaFinal(t));
  if (!porCruce) return null;
  const salida = [];
  for (const [court, r] of [...porCruce].sort((a, b) => a[0] - b[0])) {
    salida.push({ puesto: 2 * court - 1, n: r.gana }, { puesto: 2 * court, n: r.pierde });
  }
  return salida;
}

// --- Poner al dia lo guardado ---------------------------------------------

export function mismoEquipo(a, b) {
  return a.team1[0] === b.team1[0] && a.team1[1] === b.team1[1]
    && a.team2[0] === b.team2[0] && a.team2[1] === b.team2[1];
}

const conMarcador = (p) => p.juegos1 !== null && p.juegos1 !== undefined;

// Que hay que cambiar en las jornadas eliminatorias guardadas para que sean
// las deseadas. Por jornada y pista: si el cruce es el mismo se queda con su
// marcador; si cambia, se reescribe y pierde el marcador, porque ya no es el
// mismo partido. Devuelve tambien cuantos marcadores se perderian, que es lo
// que hay que preguntar antes de hacerlo.
export function planDeSincronizacion(t, guardados, deseados) {
  const eliminatorios = guardados.filter((p) => p.round > t.jornadas);
  const clave = (p) => `${p.round}:${p.court}`;
  const porClave = new Map(eliminatorios.map((p) => [clave(p), p]));
  const plan = { actualizar: [], insertar: [], borrar: [], perdidos: 0 };
  for (const d of deseados) {
    const g = porClave.get(clave(d));
    porClave.delete(clave(d));
    if (!g) { plan.insertar.push(d); continue; }
    if (mismoEquipo(g, d)) continue;
    plan.actualizar.push({ id: g.id, ...d });
    if (conMarcador(g)) plan.perdidos += 1;
  }
  for (const g of porClave.values()) {
    plan.borrar.push(g.id);
    if (conMarcador(g)) plan.perdidos += 1;
  }
  return plan;
}
