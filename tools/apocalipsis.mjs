// Pruebas del motor del Apocalipsis, sin base de datos: juega torneos enteros
// en memoria y comprueba lo que el documento de la modalidad exige.
//
//   node tools/apocalipsis.mjs
//
// Cubre los escenarios 1 a 6 (16 y 20 jugadores completos, puestos 7.º a
// 10.º, lados de pista, empates y resultados corregidos). La persistencia, la
// regresion del pozo y el rating se prueban contra el entorno local y estan
// contados en ai_context/torneo_apocalipsis.md.
import { FORMATOS, PUNTUACION_PROVISIONAL, DESEMPATES_PROVISIONALES, seleccionPuestos7y8 } from '../api/_apocalipsis-reglas.js';
import { azarSembrado, formarParejas, repartirGrupos, revisarParejas, conflictoDeLados } from '../api/_apocalipsis-parejas.js';
import {
  calendarioClasificatorio, aPartido, parejaDelEquipo, clasificacionDeGrupo, clasificacionCerrada, estadoDe, faltaEnClasificatoria,
  problemasParaEmpezar, resultadoDe, rondaDeSemis, rondaFinal
} from '../api/_apocalipsis-motor.js';
import { eliminatoriasDeseadas, clasificacionFinal, planDeSincronizacion } from '../api/_apocalipsis-cuadro.js';

const fallos = [];
let comprobadas = 0;
function ok(condicion, que) {
  comprobadas += 1;
  if (!condicion) fallos.push(que);
}

// --- Un torneo en memoria --------------------------------------------------

function jugadoresDePrueba(total, lados) {
  return Array.from({ length: total }, (_, i) => ({
    id: i + 1, rating: 2000 - i * 37, lado: lados ? lados[i] : (i % 2 ? 'reves' : 'drive')
  }));
}

function torneoListo(total, opciones = {}) {
  const formato = FORMATOS[total];
  const jugadores = opciones.jugadores || jugadoresDePrueba(total);
  const { parejas } = formarParejas(jugadores, formato.parejas, 'equilibrado');
  const porId = new Map(jugadores.map((j) => [j.id, j]));
  const numeradas = parejas.map((p, i) => ({ n: i + 1, ...p, media: (porId.get(p.drive).rating + porId.get(p.reves).rating) / 2 }));
  return {
    formato, jornadas: opciones.jornadas || 3, jugadores,
    parejas: numeradas.map(({ n, drive, reves }) => ({ n, drive, reves })),
    grupos: repartirGrupos(numeradas, 'equilibrado'),
    puntuacion: PUNTUACION_PROVISIONAL, desempates: DESEMPATES_PROVISIONALES,
    manual: {}, resoluciones: {}, fases: {}, parejasConfirmadas: true, iniciado: false
  };
}

let siguienteId = 1;
function iniciar(t) {
  t.iniciado = true;
  return calendarioClasificatorio(t.grupos, t.jornadas).map((e) => ({ id: siguienteId++, ...aPartido(t, e), juegos1: null, juegos2: null }));
}

// Lo mismo que hace _apocalipsis.js contra la base, sobre una lista.
function sincronizar(t, partidos) {
  const deseadas = eliminatoriasDeseadas(t, partidos);
  const plan = planDeSincronizacion(t, partidos, deseadas.partidos);
  let salida = partidos.filter((p) => !plan.borrar.includes(p.id));
  for (const a of plan.actualizar) {
    salida = salida.map((p) => (p.id === a.id ? { ...p, team1: a.team1, team2: a.team2, juegos1: null, juegos2: null } : p));
  }
  for (const d of plan.insertar) salida.push({ id: siguienteId++, ...d, juegos1: null, juegos2: null });
  t.fases = deseadas.fases;
  return { partidos: salida, perdidos: plan.perdidos };
}

function jugarRonda(partidos, round, marcador) {
  return partidos.map((p) => (p.round === round ? { ...p, ...marcador(p) } : p));
}

const ganaEl1 = () => ({ juegos1: 6, juegos2: 3 });

// La fase clasificatoria sin empates: gana siempre la del grupo A (el
// calendario la pone de equipo 1) y la del B saca tantos juegos como el
// puesto de su rival en el A. Asi las del A empatan a puntos pero no a
// diferencia, y cada una del B se cruza con tres rivales distintos.
function sinEmpates(t, ajuste = () => null) {
  return (p) => {
    const a = parejaDelEquipo(t, p.team1).n;
    const propio = ajuste(a);
    return { juegos1: 6, juegos2: propio === null ? 1 + t.grupos.A.indexOf(a) : propio };
  };
}

function torneoCompleto(total, marcadorEliminatoria = ganaEl1) {
  const t = torneoListo(total);
  let partidos = iniciar(t);
  for (let r = 1; r <= t.jornadas; r++) partidos = jugarRonda(partidos, r, sinEmpates(t));
  ok(clasificacionCerrada(t, partidos).ok, `${total}: sin empates, la fase clasificatoria se cierra sola`);
  t.fases.semis = true;
  ({ partidos } = sincronizar(t, partidos));
  partidos = jugarRonda(partidos, rondaDeSemis(t), marcadorEliminatoria);
  t.fases.final = true;
  ({ partidos } = sincronizar(t, partidos));
  partidos = jugarRonda(partidos, rondaFinal(t), ganaEl1);
  return { t, partidos };
}

// --- Escenarios 1 y 2: torneos completos ----------------------------------

function comprobarCompleto(total, esperado) {
  const { t, partidos } = torneoCompleto(total);
  const que = `${total} jugadores`;
  ok(t.parejas.length === esperado.parejas, `${que}: ${esperado.parejas} parejas`);
  ok(t.grupos.A.length === esperado.porGrupo && t.grupos.B.length === esperado.porGrupo, `${que}: grupos de ${esperado.porGrupo}`);
  const porRonda = (r) => partidos.filter((p) => p.round === r);
  ok(partidos.filter((p) => p.round <= 3).length === esperado.clasificatorios, `${que}: ${esperado.clasificatorios} partidos clasificatorios`);
  ok(porRonda(4).length === esperado.pistas && porRonda(5).length === esperado.pistas, `${que}: ${esperado.pistas} partidos por jornada eliminatoria`);
  ok(partidos.length === esperado.total, `${que}: ${esperado.total} partidos en total`);
  for (let r = 1; r <= 5; r++) {
    const deLaRonda = porRonda(r);
    const ns = deLaRonda.flatMap((p) => [resultadoDe(t, p).p1, resultadoDe(t, p).p2]);
    ok(new Set(ns).size === t.parejas.length, `${que}: jornada ${r}, cada pareja juega una vez`);
    ok(new Set(deLaRonda.map((p) => p.court)).size === esperado.pistas, `${que}: jornada ${r}, una pista por partido`);
    ok(deLaRonda.every((p) => resultadoDe(t, p).p1 !== resultadoDe(t, p).p2), `${que}: jornada ${r}, nadie contra si misma`);
  }
  const clasif = partidos.filter((p) => p.round <= 3).map((p) => resultadoDe(t, p));
  ok(clasif.every((r) => t.grupos.A.includes(r.p1) !== t.grupos.A.includes(r.p2)), `${que}: la fase clasificatoria cruza grupos`);
  ok(new Set(clasif.map((r) => [r.p1, r.p2].sort().join('-'))).size === clasif.length, `${que}: sin cruces repetidos`);
  const porPareja = new Map();
  for (const p of partidos) for (const n of [resultadoDe(t, p).p1, resultadoDe(t, p).p2]) porPareja.set(n, (porPareja.get(n) || 0) + 1);
  ok([...porPareja.values()].every((n) => n === 5), `${que}: 5 partidos por pareja`);
  const final = clasificacionFinal(t, partidos);
  ok(final && final.length === esperado.parejas, `${que}: clasificacion final completa`);
  ok(final && new Set(final.map((f) => f.n)).size === esperado.parejas && new Set(final.map((f) => f.puesto)).size === esperado.parejas,
    `${que}: puestos 1.º a ${esperado.parejas}.º sin repetir`);
  ok(estadoDe(t, partidos, Boolean(final)) === 'finalizado', `${que}: estado finalizado`);
}

comprobarCompleto(16, { parejas: 8, porGrupo: 4, pistas: 4, clasificatorios: 12, total: 20 });
comprobarCompleto(20, { parejas: 10, porGrupo: 5, pistas: 5, clasificatorios: 15, total: 25 });

// Cuatro jornadas clasificatorias tambien caben y siguen sin repetir cruces.
// Y con tres o con cuatro, las pistas rotan: ninguna pareja, de A ni de B,
// vuelve a una pista en la que ya jugo.
for (const total of [16, 20]) {
  const t = torneoListo(total, { jornadas: 4 });
  const cal = calendarioClasificatorio(t.grupos, 4);
  ok(new Set(cal.map((e) => `${e.p1}-${e.p2}`)).size === cal.length, `${total}: 4 jornadas sin repetir cruces`);
  ok(problemasParaEmpezar(t).length === 0, `${total}: 4 jornadas es una configuracion valida`);
  for (const jornadas of [3, 4]) {
    const deEsas = calendarioClasificatorio(t.grupos, jornadas);
    const pistas = new Map();
    for (const e of deEsas) for (const n of [e.p1, e.p2]) pistas.set(n, [...(pistas.get(n) || []), e.court]);
    ok([...pistas.values()].every((v) => v.length === jornadas && new Set(v).size === jornadas), `${total}: con ${jornadas} jornadas ninguna pareja repite pista`);
    for (let r = 1; r <= jornadas; r++) {
      const ronda = deEsas.filter((e) => e.round === r);
      ok(new Set(ronda.map((e) => e.court)).size === ronda.length, `${total}: jornada ${r} de ${jornadas}, una pista por partido`);
    }
  }
}
ok(problemasParaEmpezar({ ...torneoListo(16), jornadas: 5 }).length > 0, '16: 5 jornadas no caben');

// --- Escenario 3: puestos 7.º a 10.º ---------------------------------------

// Las ocho combinaciones de quien gana en los cruces de terceros, cuartos y
// quintos.
for (let mascara = 0; mascara < 8; mascara++) {
  const gana1 = (court) => ((mascara >> (court - 3)) & 1) === 0;
  const { t, partidos } = torneoCompleto(20, (p) => (p.court < 3 || gana1(p.court) ? { juegos1: 6, juegos2: 2 } : { juegos1: 2, juegos2: 6 }));
  const final = partidos.filter((p) => p.round === rondaFinal(t));
  const ns = final.flatMap((p) => [resultadoDe(t, p).p1, resultadoDe(t, p).p2]);
  ok(new Set(ns).size === 10, `7.º-10.º combinacion ${mascara}: nadie dos veces ni nadie fuera`);
}

// La regla de prioridad, sola, con todas las combinaciones de grupo.
for (const grupos of ['AAA', 'AAB', 'ABA', 'BAA', 'ABB', 'BAB', 'BBA', 'BBB']) {
  const c = [{ pareja: 1, grupo: grupos[0], puesto: 3 }, { pareja: 2, grupo: grupos[1], puesto: 4 }, { pareja: 3, grupo: grupos[2], puesto: 5 }];
  const { elegidas, fuera } = seleccionPuestos7y8(c);
  const letras = new Set(elegidas.map((e) => e.grupo));
  ok(elegidas.length === 2 && fuera && !elegidas.includes(fuera), `seleccion ${grupos}: dos dentro y una fuera`);
  if (grupos === 'AAA' || grupos === 'BBB') ok(fuera.puesto === 5, `seleccion ${grupos}: todas del mismo grupo, queda fuera la peor`);
  else ok(letras.size === 2, `seleccion ${grupos}: dos grupos distintos`);
  const mismoGrupo = c.filter((x) => x.grupo === fuera.grupo && x !== fuera);
  ok(mismoGrupo.every((x) => x.puesto < fuera.puesto), `seleccion ${grupos}: dentro de un grupo pasa la mejor clasificada`);
}

// --- Escenario 4: lados de pista ------------------------------------------

function lados(cadena) {
  return [...cadena].map((c) => ({ d: 'drive', r: 'reves', a: 'ambos' })[c]);
}

function parejasValidas(jugadores, parejas) {
  const r = revisarParejas(parejas, jugadores);
  return !r.fueraDeLado.length && !r.repetidos.length && !r.sinPareja.length && !r.ajenos.length;
}

for (const [nombre, cadena] of [
  ['equilibrado', 'drdrdrdrdrdrdrdr'], ['con ambos', 'dadarararadadaaa'],
  ['exceso de drive con ambos', 'ddddddddaaaarrrr'], ['exceso de reves con ambos', 'rrrrrrrraaaadddd'],
  ['todos ambos', 'aaaaaaaaaaaaaaaa']
]) {
  const jugadores = jugadoresDePrueba(16, lados(cadena));
  for (const metodo of ['equilibrado', 'aleatorio']) {
    const r = formarParejas(jugadores, 8, metodo, azarSembrado(7));
    ok(r.parejas && parejasValidas(jugadores, r.parejas), `lados ${nombre} (${metodo}): parejas validas`);
  }
}

{
  const jugadores = jugadoresDePrueba(16, lados('dddddddddrrrrrrr'));
  const r = formarParejas(jugadores, 8, 'equilibrado');
  ok(r.conflicto && r.conflicto.lado === 'drive' && r.conflicto.sobran === 1 && r.conflicto.jugadores.length === 9,
    'nueve que solo juegan al drive: conflicto con los nueve, sin parejas');
  ok(conflictoDeLados(jugadoresDePrueba(16, lados('rrrrrrrrrddddddd')), 8).lado === 'reves', 'nueve de reves: conflicto');
  const manual = [{ drive: 1, reves: 2 }, { drive: 3, reves: 4 }];
  ok(revisarParejas(manual, jugadoresDePrueba(4, lados('rddr'))).fueraDeLado.length === 2, 'a mano: avisa de quien juega fuera de su lado');
  ok(revisarParejas([{ drive: 1, reves: 2 }, { drive: 1, reves: 3 }], jugadoresDePrueba(4)).repetidos[0] === 1, 'a mano: detecta un repetido');
}

{
  // Equilibrado: nadie de arriba con otro de arriba si los lados lo permiten,
  // y las parejas mas parejas que el orden de la lista.
  const jugadores = jugadoresDePrueba(16, lados('drdrdrdrdrdrdrdr'));
  const { parejas } = formarParejas(jugadores, 8, 'equilibrado');
  const arriba = new Set([...jugadores].sort((a, b) => b.rating - a.rating).slice(0, 8).map((j) => j.id));
  ok(parejas.every((p) => arriba.has(p.drive) !== arriba.has(p.reves)), 'equilibrado: siempre uno de arriba y uno de abajo');
  const rating = new Map(jugadores.map((j) => [j.id, j.rating]));
  const medias = parejas.map((p) => (rating.get(p.drive) + rating.get(p.reves)) / 2);
  ok(Math.max(...medias) - Math.min(...medias) < 37, 'equilibrado: menos de un escalon de diferencia entre parejas');
}

// --- Sorteo por mitades ----------------------------------------------------

for (const total of [16, 20]) {
  const mitad = total / 2;
  const jugadores = jugadoresDePrueba(total, lados('drra'.repeat(total / 4)));
  const combinaciones = new Set();
  for (let semilla = 0; semilla < 16; semilla++) {
    const { parejas } = formarParejas(jugadores, mitad, 'sorteo_mitades', azarSembrado(semilla));
    ok(parejasValidas(jugadores, parejas), `sorteo de ${total}, semilla ${semilla}: respeta los lados y usa a todos`);
    ok(parejas.every((p) => (p.drive <= mitad) !== (p.reves <= mitad)),
      `sorteo de ${total}, semilla ${semilla}: una persona de cada mitad`);
    combinaciones.add(JSON.stringify(parejas.map((p) => [Math.min(p.drive, p.reves), Math.max(p.drive, p.reves)])));
  }
  ok(combinaciones.size > 1, `sorteo de ${total}: cambia quién juega con quién`);

  const fijos = jugadoresDePrueba(total, lados('d'.repeat(mitad) + 'r'.repeat(mitad)));
  const { parejas } = formarParejas(fijos, mitad, 'sorteo_mitades', azarSembrado(42));
  ok(parejas.length === mitad && parejas.every((p) => p.drive <= mitad && p.reves > mitad),
    `sorteo de ${total}: mitad alta entera de drive y baja de revés`);
  const alLimite = fijos.map((j) => ({ ...j, lado: j.id === mitad + 1 ? 'drive' : j.lado }));
  ok(formarParejas(alLimite, mitad, 'sorteo_mitades').conflicto?.tipo === 'lados', `sorteo de ${total}: detecta exceso de drives`);
  ok(formarParejas(fijos.slice(1), mitad, 'sorteo_mitades').conflicto?.tipo === 'plazas', `sorteo de ${total}: requiere todas las plazas`);
}

{
  const todosIguales = jugadoresDePrueba(16, lados('a'.repeat(16))).map((j) => ({ ...j, rating: 1000 }));
  const primero = formarParejas(todosIguales, 8, 'sorteo_mitades', azarSembrado(42));
  const inverso = formarParejas([...todosIguales].reverse(), 8, 'sorteo_mitades', azarSembrado(42));
  ok(JSON.stringify(primero) === JSON.stringify(inverso), 'sorteo por mitades: el empate de rating se resuelve por id');
  ok(primero.parejas.every((p) => (p.drive <= 8) !== (p.reves <= 8)), 'sorteo por mitades: corta bien con ratings iguales');
  const sinRating = todosIguales.map((j) => ({ ...j, rating: j.id === 8 ? null : j.rating }));
  ok(formarParejas(sinRating, 8, 'sorteo_mitades').conflicto?.jugadores.join() === '8', 'sorteo por mitades: identifica a quien no tiene rating');
  ok(parejasValidas(sinRating, formarParejas(sinRating, 8, 'aleatorio', azarSembrado(42)).parejas),
    'sorteo libre: sigue siendo posible sin rating');
}

// --- Escenario 5: empates ---------------------------------------------------

{
  const t = torneoListo(16);
  let partidos = iniciar(t);
  for (let r = 1; r <= 3; r++) partidos = jugarRonda(partidos, r, () => ({ juegos1: 4, juegos2: 4 }));
  const tabla = clasificacionDeGrupo(t, partidos, 'A');
  ok(tabla.every((f) => f.empate && f.puntos === 3 && f.empatados === 3), 'todo empatado: cuatro empatadas a 3 puntos');
  const cerrada = clasificacionCerrada(t, partidos);
  ok(!cerrada.ok && cerrada.grupo === 'A', 'empate sin resolver: no se cierra la fase');
  t.fases.semis = true;
  const sin = sincronizar(t, partidos);
  ok(!sin.partidos.some((p) => p.round === 4) && !t.fases.semis, 'empate sin resolver: no hay semifinales');
  t.manual = { A: [...t.grupos.A].reverse() };
  ok(!clasificacionCerrada(t, partidos).ok, 'resuelto solo el grupo A: sigue cerrada');
  t.manual.B = [...t.grupos.B];
  ok(clasificacionCerrada(t, partidos).ok, 'resueltos los dos grupos: se cierra');
  ok(clasificacionDeGrupo(t, partidos, 'A')[0].n === t.grupos.A[3], 'el orden manual manda');
  t.manual.B = [t.grupos.B[0], t.grupos.B[1]];
  ok(!clasificacionCerrada(t, partidos).ok, 'orden manual a medias: el empate de tres sigue abierto');
}

{
  const t = torneoListo(16);
  let partidos = iniciar(t);
  // A1 y A2 empatan a todo; el resto se distingue.
  const [a1, a2] = t.grupos.A;
  for (let r = 1; r <= 3; r++) partidos = jugarRonda(partidos, r, sinEmpates(t, (n) => (n === a2 ? 1 : null)));
  const tabla = clasificacionDeGrupo(t, partidos, 'A');
  const empatadas = tabla.filter((f) => f.empate).map((f) => f.n).sort();
  ok(empatadas.join() === [a1, a2].sort().join() && tabla[0].empate && tabla[1].empate, 'empate de dos en un grupo: se marcan esas dos, arriba');
  ok(!clasificacionCerrada(t, partidos).ok, 'empate que toca el acceso a semifinales: bloquea');
}

{
  // A 0-0 todas empatan en todo, pero no hay nada que ordenar todavia: la
  // pantalla solo pide el orden con la fase de grupos jugada entera.
  const t = torneoListo(16);
  let partidos = iniciar(t);
  ok(clasificacionDeGrupo(t, partidos, 'A').every((f) => f.empate), 'sin jugar: todas igualadas en todo');
  ok(faltaEnClasificatoria(t, partidos) !== null, 'sin jugar: la fase no esta jugada');
  for (let r = 1; r <= 2; r++) partidos = jugarRonda(partidos, r, sinEmpates(t));
  ok(faltaEnClasificatoria(t, partidos) !== null, 'a media fase: todavia no');
  partidos = jugarRonda(partidos, 3, sinEmpates(t));
  ok(faltaEnClasificatoria(t, partidos) === null, 'fase de grupos jugada: ya toca ordenar');
}

{
  const { t, partidos: antes } = torneoCompleto(16);
  let partidos = jugarRonda(antes, rondaDeSemis(t), (p) => (p.court === 1 ? { juegos1: 5, juegos2: 5 } : {}));
  ok(!resultadoDe(t, partidos.find((p) => p.round === 4 && p.court === 1)), 'semifinal empatada: sin resolver hasta que alguien decide');
  let s = sincronizar(t, partidos);
  ok(!s.partidos.some((p) => p.round === 5) && s.perdidos === 4, 'semifinal empatada: la final desaparece y avisa de 4 marcadores');
  partidos = s.partidos;
  const sf1 = partidos.find((p) => p.round === 4 && p.court === 1);
  t.resoluciones = { [sf1.id]: resultadoDe(t, { ...sf1, juegos1: 0, juegos2: 1 }).p2 };
  t.fases.final = true;
  s = sincronizar(t, partidos);
  ok(s.partidos.filter((p) => p.round === 5).length === 4, 'semifinal resuelta a mano: vuelve la final');
  const fin = s.partidos.find((p) => p.round === 5 && p.court === 1);
  ok([fin.team1, fin.team2].some((e) => parejaDelEquipo(t, e).n === t.resoluciones[sf1.id]), 'la final la juega la elegida');
  const empatada = jugarRonda(s.partidos, 5, () => ({ juegos1: 3, juegos2: 3 }));
  ok(clasificacionFinal(t, empatada) === null, 'final empatada sin resolver: no hay clasificacion definitiva');
}

// --- Escenario 6: corregir resultados --------------------------------------

{
  const t = torneoListo(16);
  let partidos = iniciar(t);
  for (let r = 1; r <= 3; r++) partidos = jugarRonda(partidos, r, sinEmpates(t));
  t.fases.semis = true;
  ({ partidos } = sincronizar(t, partidos));
  ok(partidos.filter((p) => p.round === 4).length === 4, 'abrir las semis crea sus cuatro partidos');
  const cuantos = partidos.length;
  const dos = sincronizar(t, partidos);
  ok(dos.partidos.length === cuantos && dos.perdidos === 0, 'sincronizar dos veces no duplica partidos');
  // Dar la vuelta a un resultado clasificatorio antes de jugar las semis.
  const uno = partidos.find((p) => p.round === 1 && p.court === 1);
  const vuelta = partidos.map((p) => (p.id === uno.id ? { ...p, juegos1: 0, juegos2: 9 } : p));
  const plan = planDeSincronizacion(t, vuelta, eliminatoriasDeseadas(t, vuelta).partidos);
  ok(plan.perdidos === 0, 'corregir antes de las semis: no se pierde nada');
  // Con las semis jugadas, la misma correccion avisa.
  const jugadas = jugarRonda(partidos, 4, ganaEl1).map((p) => (p.id === uno.id ? { ...p, juegos1: 0, juegos2: 9 } : p));
  const conPerdidas = planDeSincronizacion(t, jugadas, eliminatoriasDeseadas(t, jugadas).partidos);
  ok(conPerdidas.perdidos > 0 && conPerdidas.actualizar.length > 0, 'corregir con las semis jugadas: dice cuantos se pierden');
  // Borrar un marcador clasificatorio con las semis abiertas las cierra.
  const borrado = partidos.map((p) => (p.id === uno.id ? { ...p, juegos1: null, juegos2: null } : p));
  const sinSemis = sincronizar(t, borrado);
  ok(!sinSemis.partidos.some((p) => p.round === 4) && !t.fases.semis, 'borrar un resultado clasificatorio cierra las semis');
}

// --- Resultado -------------------------------------------------------------

if (fallos.length) {
  console.error(`apocalipsis: ${fallos.length} de ${comprobadas} comprobaciones fallan:`);
  for (const f of fallos) console.error('  - ' + f);
  process.exit(1);
}
console.log(`apocalipsis: ${comprobadas} comprobaciones, todas bien.`);
