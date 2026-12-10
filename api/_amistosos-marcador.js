// El marcador de un amistoso. A diferencia del de ranking (`api/_score.js`)
// puede quedarse a medias: 6-4 3-6 y se acabo la hora, o 4-3 en el primer set.
// Las reglas de lo que es un set terminado y de lo que no puede ser son las de
// `_score.js`; aqui solo se decide que un partido sin terminar tambien vale:
//
// - Los sets van en orden y cada uno con sus dos cifras.
// - Solo el ultimo set apuntado puede estar sin terminar: despues de uno a
//   medias no se juega otro.
// - Lo que no puede ser en ningun momento del set, tampoco: mas de 7 juegos,
//   o un 7 que no sale de 7-5 ni de 7-6. En un super tie-break, pasarse de
//   los dos puntos de diferencia despues de 9-9.
// - Un tercer set despues de que la misma pareja ganara los dos primeros
//   sobra, como en ranking.
//
// Detalle: ai_context/amistosos.md
import { toScore, setProblema, tiebreakProblema } from './_score.js';

const CAMPOS = [['s11', 's21'], ['s12', 's22'], ['s13', 's23']];

function imposible(a, b, esStb) {
  const w = Math.max(a, b);
  const l = Math.min(a, b);
  if (esStb) return w > 99 || (w > 10 && w - l > 2) ? 'no puede ser: después de 9-9 se acaba en cuanto hay dos puntos de diferencia' : null;
  if (w > 7) return 'no puede ser: un set no pasa de 7 juegos, que a 6-6 se juega el tie-break';
  if (w === 7 && (l < 5 || l === 7)) return 'no puede ser: un 7 solo sale de un 7-5 o de un 7-6';
  return null;
}

const terminado = (a, b, esStb) => (esStb ? tiebreakProblema(a, b) : setProblema(a, b)) === null;

function leerSets(data) {
  const sets = CAMPOS.map(([x, y]) => [toScore(data?.[x]), toScore(data?.[y])]);
  for (let i = 0; i < 3; i++) {
    const [a, b] = sets[i];
    if (Number.isNaN(a) || Number.isNaN(b)) return { problema: `Los juegos del set ${i + 1} tienen que ser números enteros.` };
    if ((a === null) !== (b === null)) return { problema: `Falta un marcador en el set ${i + 1}.` };
  }
  const jugados = sets.filter(([a]) => a !== null);
  if (!jugados.length) return { problema: 'Apunta al menos el primer set, o di que se jugó sin marcador.' };
  if (sets.slice(0, jugados.length).some(([a]) => a === null)) return { problema: 'Apunta los sets en orden, sin saltarte ninguno.' };
  return { jugados };
}

// { sets: [[a, b], ...] (solo los jugados), formato, terminado } o { problema }.
export function leerMarcadorAmistoso(data) {
  const leidos = leerSets(data);
  if (leidos.problema) return leidos;
  const { jugados } = leidos;
  const stb = String(data?.format || '') === 'bo3_stb' && jugados.length === 3;
  for (let i = 0; i < jugados.length; i++) {
    const [a, b] = jugados[i];
    const esStb = stb && i === 2;
    const problema = imposible(a, b, esStb);
    if (problema) return { problema: `El set ${i + 1} (${a}-${b}) ${problema}.` };
    if (i < jugados.length - 1 && !terminado(a, b, esStb)) {
      return { problema: `El set ${i + 1} (${a}-${b}) no está terminado, así que después no se jugó otro.` };
    }
  }
  const ganaUno = (i) => jugados[i][0] > jugados[i][1];
  if (jugados.length === 3 && ganaUno(0) === ganaUno(1)) {
    return { problema: `La misma pareja ganó los dos primeros sets: ahí se acabó el partido, el set 3 (${jugados[2][0]}-${jugados[2][1]}) sobra.` };
  }
  return { sets: jugados, formato: stb ? 'bo3_stb' : 'bo3', terminado: acabado(jugados, stb) };
}

// Un partido terminado: dos sets de la misma pareja, o tres, con el ultimo
// acabado. Lo demas es un amistoso a medias.
function acabado(sets, stb) {
  const ultimo = sets.length - 1;
  const gana = (i) => sets[i][0] > sets[i][1];
  return terminado(...sets[ultimo], stb && ultimo === 2)
    && (sets.length === 3 || (sets.length === 2 && gana(0) === gana(1)));
}

// La fila de `amistoso_partidos` como la leen las pantallas, con las parejas
// ya nombradas a partir de las plazas. Null si no hay resultado.
export function resultadoDe(fila, plazas) {
  if (!fila || !fila.resultado_id) return null;
  const nombre = (puesto) => plazas.find((p) => p.puesto === puesto)?.nombre || 'Invitado';
  const otros = [2, 3, 4].filter((p) => p !== fila.pareja_de_1);
  const puestos = [[1, fila.pareja_de_1], otros];
  const equipos = puestos.map((par) => par.map(nombre).join(' y '));
  if (fila.sin_marcador) return { sinMarcador: true, equipos, puestos, dice: 'Se jugó sin marcador.' };
  const sets = CAMPOS.map(([x, y]) => [fila[x], fila[y]]).filter(([a]) => a !== null);
  const entero = acabado(sets, fila.formato === 'bo3_stb');
  const marcador = sets.map(([a, b]) => `${a}-${b}`).join(' ');
  return {
    sinMarcador: false, equipos, puestos, sets, formato: fila.formato, terminado: entero,
    dice: `${equipos[0]} ${marcador} ${equipos[1]}${entero ? '' : ' (a medias)'}.`
  };
}
