// Los amistosos son una copia de las convocatorias de ranking. Esta guarda
// impide que las dos copias se separen sin que nadie lo decida.
//
//   node tools/amistosos-paridad.mjs
//
// `api/_amistosos-api.js` repite los manejadores de `api/partidos.js` sobre
// las tablas de amistosos (ai_context/amistosos.md). Una regla nueva en uno
// —un error distinto, una accion mas— que no llegue al otro no da ningun
// fallo: simplemente el amistoso se comporta distinto, y nadie lo ve hasta que
// alguien del grupo lo sufre.
//
// Lo que comprueba, leyendo el texto de los dos ficheros:
//
//   1. Las mismas acciones. `mios` y `abiertos` no: las sirve `partidos.js`
//      juntando las dos listas.
//   2. Los mismos errores: codigo, estado HTTP y mensaje, en los dos sentidos.
//
// Una diferencia a proposito va en DIFERENCIAS, con su motivo. No mira la
// logica entre error y error: un resultado verde no prueba que se comporten
// igual, solo que dicen lo mismo.
import { readFileSync } from 'node:fs';

const RANKING = 'api/partidos.js';
const AMISTOSO = 'api/_amistosos-api.js';
const SOLO_RANKING = new Set(['mios', 'abiertos']);

// Errores que solo uno de los dos lanza, con su porque.
const DIFERENCIAS = new Map([
  ['guests 409', 'Solo un amistoso tiene invitados, y con ellos no puede pasar a ranking.']
]);

function leer(fichero) {
  return readFileSync(fichero, 'utf8');
}

function bloque(texto, inicio, fichero) {
  const desde = texto.indexOf(inicio);
  if (desde < 0) throw new Error(`${fichero}: no encuentro «${inicio}»`);
  return texto.slice(desde, texto.indexOf('};', desde));
}

// Claves de un objeto literal: `uno,`, `'apuntar-a': apuntarA`, `crear: [...]`.
function acciones(texto, inicio, fichero) {
  const cuerpo = bloque(texto, inicio, fichero).slice(inicio.length);
  const claves = cuerpo.match(/(?:^|[{,\n])\s*('[a-z-]+'|[a-z]+)(?=\s*[:,\n}]|\s*$)/gi) || [];
  return new Set(claves.map((c) => c.replace(/^[{,\s]+/, '').replace(/'/g, '').trim()));
}

function errores(texto) {
  const patron = /error\(res,\s*'([a-z_]+)',\s*(\d+)(?:,\s*'([^']*)')?/g;
  return new Set([...texto.matchAll(patron)].map((m) => `${m[1]} ${m[2]} ${m[3] ?? ''}`.trim()));
}

const ranking = leer(RANKING);
const amistoso = leer(AMISTOSO);
const fallos = [];

const deRanking = [...acciones(ranking, 'const ACCIONES = {', RANKING)].filter((a) => !SOLO_RANKING.has(a));
const deAmistoso = acciones(amistoso, 'export const ACCIONES_DE_AMISTOSO = {', AMISTOSO);
for (const a of deRanking) if (!deAmistoso.has(a)) fallos.push(`la accion «${a}» no la tiene ${AMISTOSO}`);
for (const a of deAmistoso) if (!deRanking.includes(a)) fallos.push(`la accion «${a}» no la tiene ${RANKING}`);

const errRanking = errores(ranking);
const errAmistoso = errores(amistoso);
const sobra = (e) => DIFERENCIAS.has(e);
for (const e of errRanking) if (!errAmistoso.has(e) && !sobra(e)) fallos.push(`solo en ${RANKING}: ${e}`);
for (const e of errAmistoso) if (!errRanking.has(e) && !sobra(e)) fallos.push(`solo en ${AMISTOSO}: ${e}`);
for (const e of DIFERENCIAS.keys()) {
  if (errRanking.has(e) === errAmistoso.has(e)) fallos.push(`DIFERENCIAS caducada (ya no es de uno solo): ${e}`);
}

if (deRanking.length < 10 || errRanking.size < 20) {
  fallos.push(`leo muy poco (${deRanking.length} acciones, ${errRanking.size} errores): ¿ha cambiado la forma de ${RANKING}?`);
}

if (fallos.length) {
  console.error('amistosos: las dos copias se han separado.');
  for (const f of fallos) console.error(`  - ${f}`);
  console.error('Lleva el cambio al otro fichero, o anota la diferencia en DIFERENCIAS con su motivo.');
  console.error('Detalle: ai_context/amistosos.md');
  process.exit(1);
}
console.log(`amistosos: ${deRanking.length} acciones y ${errRanking.size} errores iguales en las dos copias (${DIFERENCIAS.size} diferencias anotadas).`);
