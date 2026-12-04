// Formar las parejas fijas del Apocalipsis y repartirlas en dos grupos.
//
// Esta separado del motor de competicion a proposito: el metodo de formar
// parejas y el de repartir grupos NO son reglas cerradas (documento de la
// modalidad, 2026-12-03), y cambiarlos no tiene que tocar ni el calendario ni
// el cuadro. El motor solo recibe parejas ya hechas y grupos ya hechos.
//
// Un jugador es { id, rating, lado }, con `lado` 'drive', 'reves' o 'ambos':
// el del torneo, que arranca del perfil (`players.court_side`) y el
// administrador puede cambiar para este torneo sin tocar el perfil.
// Una pareja es { drive, reves }, con los ids en su posicion.
//
// Nada de esto cambia el lado de nadie por su cuenta: si con los lados del
// torneo no salen las parejas, se dice que no salen y quienes son.
//
// Sin base de datos ni HTTP: entran y salen objetos.

export const LADOS = ['drive', 'reves', 'ambos'];
export const METODOS_AUTOMATICOS_DE_PAREJAS = ['equilibrado', 'aleatorio', 'sorteo_mitades'];

export const puedeDrive = (lado) => lado !== 'reves';
export const puedeReves = (lado) => lado !== 'drive';

// Con N parejas hay N sitios de drive y N de reves. Si los que solo juegan a
// un lado son mas de N, no hay manera: alguien tiene que cambiar de lado, y
// eso lo decide el administrador, no esto.
export function conflictoDeLados(jugadores, nParejas) {
  for (const lado of ['drive', 'reves']) {
    const fijos = jugadores.filter((j) => j.lado === lado);
    if (fijos.length > nParejas) {
      return { lado, sobran: fijos.length - nParejas, jugadores: fijos.map((j) => j.id) };
    }
  }
  return null;
}

// Un generador de azar que se puede sembrar, para que las pruebas repitan.
export function azarSembrado(semilla) {
  let s = semilla >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function barajar(lista, azar) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i--) {
    const k = Math.floor(azar() * (i + 1));
    [copia[i], copia[k]] = [copia[k], copia[i]];
  }
  return copia;
}

// Reparte los roles: los de un lado van a ese lado y los de «ambos» rellenan
// lo que falte. `ambos` llega en el orden en que se quieren colocar.
function repartirRoles(jugadores, nParejas, ambosEnOrden) {
  const drives = jugadores.filter((j) => j.lado === 'drive');
  const reves = jugadores.filter((j) => j.lado === 'reves');
  for (const j of ambosEnOrden) (drives.length < nParejas ? drives : reves).push(j);
  return { drives, reves };
}

export function parejasAleatorias(jugadores, nParejas, azar = Math.random) {
  const { drives, reves } = repartirRoles(jugadores, nParejas, barajar(jugadores.filter((j) => j.lado === 'ambos'), azar));
  const d = barajar(drives, azar);
  const r = barajar(reves, azar);
  return d.map((j, i) => ({ drive: j.id, reves: r[i].id }));
}

// Con 8 o 10 parejas, basta una máscara para los jugadores de la mitad baja
// ya usados. Contar las combinaciones restantes permite sortear sólo entre
// cruces completos compatibles, dando a cada emparejamiento la misma opción.
function sorteoPorMitades(jugadores, nParejas, azar) {
  const orden = [...jugadores].sort((a, b) => (b.rating - a.rating) || (a.id - b.id));
  const altos = orden.slice(0, nParejas);
  const bajos = orden.slice(nParejas);
  const compatibles = altos.map((alto) => bajos.map((bajo, i) => ({
    bajo, bit: 1 << i,
    altoDrive: puedeDrive(alto.lado) && puedeReves(bajo.lado),
    altoReves: puedeReves(alto.lado) && puedeDrive(bajo.lado)
  })).filter((cruce) => cruce.altoDrive || cruce.altoReves));
  const memo = new Map();
  function combinaciones(i, usados) {
    if (i === nParejas) return 1;
    if (!memo.has(usados)) {
      const total = compatibles[i].reduce((suma, { bit }) =>
        suma + ((usados & bit) ? 0 : combinaciones(i + 1, usados | bit)), 0);
      memo.set(usados, total);
    }
    return memo.get(usados);
  }
  // El reparto completo existe si hay como máximo nParejas fijos por lado:
  // cada fijo tiene suficientes candidatos del otro lado en la mitad opuesta.
  let usados = 0;
  return altos.map((alto, i) => {
    let boleto = Math.floor(azar() * combinaciones(i, usados));
    const cruce = compatibles[i].find(({ bit }) => {
      if (usados & bit) return false;
      boleto -= combinaciones(i + 1, usados | bit);
      return boleto < 0;
    });
    usados |= cruce.bit;
    const altoDrive = cruce.altoDrive && (!cruce.altoReves || azar() < 0.5);
    return altoDrive ? { drive: alto.id, reves: cruce.bajo.id } : { drive: cruce.bajo.id, reves: alto.id };
  });
}

// --- Sorteo equilibrado ----------------------------------------------------
//
// PROVISIONAL, como todo el metodo. El nivel de una pareja es la media del
// rating de sus dos jugadores. Se ordena a todos por rating y se parte en dos
// bloques iguales; lo que se busca, por este orden:
//
//   1. el menor numero de parejas con los dos del mismo bloque (dos de arriba
//      juntos o dos de abajo juntos);
//   2. la menor distancia entre la pareja mas fuerte y la mas floja;
//   3. la menor dispersion (suma de cuadrados respecto a la media).
//
// Siempre respetando los lados. Se arranca del mejor con el peor, y de ahi se
// mejora intercambiando companeros mientras alguna permuta mejore. Es
// determinista: con los mismos jugadores sale lo mismo.

function medidaDe(parejas, porId, arriba) {
  const medias = parejas.map((p) => (porId.get(p.drive).rating + porId.get(p.reves).rating) / 2);
  const media = medias.reduce((s, x) => s + x, 0) / medias.length;
  return [
    parejas.filter((p) => arriba.has(p.drive) === arriba.has(p.reves)).length,
    Math.max(...medias) - Math.min(...medias),
    medias.reduce((s, x) => s + (x - media) ** 2, 0)
  ];
}

function mejor(a, b) {
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i] - b[i]) > 1e-9) return a[i] < b[i];
  }
  return false;
}

// Las permutas que se prueban entre dos parejas p y q: cambiarse el reves, y
// si los dos que se mueven juegan a ambos lados, pasar el drive de una a
// reves de la otra.
function vecinos(parejas, p, q, porId) {
  const [a, b] = [parejas[p], parejas[q]];
  const salida = [[{ drive: a.drive, reves: b.reves }, { drive: b.drive, reves: a.reves }]];
  if (porId.get(a.drive).lado === 'ambos' && porId.get(b.reves).lado === 'ambos') {
    salida.push([{ drive: b.reves, reves: a.reves }, { drive: b.drive, reves: a.drive }]);
  }
  return salida;
}

function mejorarUnaVez(parejas, porId, arriba, actual) {
  for (let p = 0; p < parejas.length; p++) {
    for (let q = 0; q < parejas.length; q++) {
      if (p === q) continue;
      for (const [np, nq] of vecinos(parejas, p, q, porId)) {
        const prueba = parejas.map((x, i) => (i === p ? np : i === q ? nq : x));
        const medida = medidaDe(prueba, porId, arriba);
        if (mejor(medida, actual)) return { parejas: prueba, medida };
      }
    }
  }
  return null;
}

export function parejasEquilibradas(jugadores, nParejas) {
  const porRating = [...jugadores].sort((a, b) => (b.rating - a.rating) || (a.id - b.id));
  const arriba = new Set(porRating.slice(0, nParejas).map((j) => j.id));
  const porId = new Map(jugadores.map((j) => [j.id, j]));
  const { drives, reves } = repartirRoles(porRating, nParejas, porRating.filter((j) => j.lado === 'ambos'));
  const d = [...drives].sort((a, b) => b.rating - a.rating);
  const r = [...reves].sort((a, b) => a.rating - b.rating);
  let parejas = d.map((j, i) => ({ drive: j.id, reves: r[i].id }));
  let medida = medidaDe(parejas, porId, arriba);
  for (let vuelta = 0; vuelta < 500; vuelta++) {
    const siguiente = mejorarUnaVez(parejas, porId, arriba, medida);
    if (!siguiente) break;
    ({ parejas, medida } = siguiente);
  }
  return parejas;
}

// Forma las parejas con el metodo pedido. Devuelve { parejas } o
// { conflicto } sin tocar nada.
export function formarParejas(jugadores, nParejas, metodo, azar = Math.random) {
  if (jugadores.length !== nParejas * 2) {
    return { conflicto: { tipo: 'plazas', mensaje: `Hacen falta ${nParejas * 2} jugadores y hay ${jugadores.length}.` } };
  }
  const lados = conflictoDeLados(jugadores, nParejas);
  if (lados) return { conflicto: { tipo: 'lados', ...lados } };
  if (metodo === 'aleatorio') return { parejas: parejasAleatorias(jugadores, nParejas, azar) };
  if (metodo === 'equilibrado' || metodo === 'sorteo_mitades') {
    const sinRating = jugadores.filter((j) => !Number.isFinite(j.rating)).map((j) => j.id);
    if (sinRating.length) return { conflicto: { tipo: 'rating', jugadores: sinRating } };
    if (metodo === 'equilibrado') return { parejas: parejasEquilibradas(jugadores, nParejas) };
    return { parejas: sorteoPorMitades(jugadores, nParejas, azar) };
  }
  return { conflicto: { tipo: 'metodo', mensaje: 'Las parejas a mano se guardan, no se generan.' } };
}

// Lo que hay que saber de unas parejas antes de confirmarlas: quien esta en
// un lado que no es el suyo, quien falta y quien esta dos veces. Lo primero
// es un aviso (el administrador puede decidirlo); lo demas impide seguir.
export function revisarParejas(parejas, jugadores) {
  const porId = new Map(jugadores.map((j) => [j.id, j]));
  const vistos = new Map();
  const fueraDeLado = [];
  for (const p of parejas) {
    for (const [id, sitio] of [[p.drive, 'drive'], [p.reves, 'reves']]) {
      vistos.set(id, (vistos.get(id) || 0) + 1);
      const j = porId.get(id);
      if (j && (sitio === 'drive' ? !puedeDrive(j.lado) : !puedeReves(j.lado))) fueraDeLado.push(id);
    }
  }
  return {
    fueraDeLado,
    repetidos: [...vistos].filter(([, n]) => n > 1).map(([id]) => id),
    ajenos: [...vistos.keys()].filter((id) => !porId.has(id)),
    sinPareja: jugadores.filter((j) => !vistos.has(j.id)).map((j) => j.id)
  };
}

// --- Grupos ----------------------------------------------------------------

// PROVISIONAL, como el de parejas. Cada pareja entra con { n, media }.
// Equilibrado: por media de mayor a menor, en serpiente (A B B A A B ...),
// que deja las dos sumas lo mas parecidas posible sin mirar nada mas.
// Dentro de cada grupo quedan de mas fuerte a mas floja: ese orden solo decide
// el calendario (A1 contra B1 en la primera jornada), no ningun puesto.
export function repartirGrupos(parejas, metodo, azar = Math.random) {
  const orden = metodo === 'aleatorio'
    ? barajar(parejas, azar)
    : [...parejas].sort((a, b) => (b.media - a.media) || (a.n - b.n));
  const grupos = { A: [], B: [] };
  orden.forEach((p, i) => {
    const vuelta = Math.floor(i / 2);
    const primero = i % 2 === 0;
    const letra = (vuelta % 2 === 0) === primero ? 'A' : 'B';
    grupos[letra].push(p);
  });
  if (metodo !== 'aleatorio') {
    for (const letra of ['A', 'B']) grupos[letra].sort((a, b) => (b.media - a.media) || (a.n - b.n));
  }
  return { A: grupos.A.map((p) => p.n), B: grupos.B.map((p) => p.n) };
}
