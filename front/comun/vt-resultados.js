(function publicarResultados(global) {
  const fechaMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });
  const fechaEnMadrid = (instante) => fechaMadrid.format(new Date(instante));
  const hoy = () => fechaEnMadrid(Date.now());

  // El de los amistosos subidos a mano va a otra direccion
  // (submit-amistoso.js); la regla del lote es la misma.
  function prepararLote(url = '/api/write?action=submitResults') {
    let instantanea;
    let lote;
    return (resultados, previsto = null) => {
      const datos = JSON.stringify({ previsto, resultados });
      if (datos !== instantanea) {
        lote = crypto.randomUUID();
        instantanea = datos;
      }
      return global.vtApi.respuesta(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lote, previsto, resultados })
      });
    };
  }

  function montarJugador(select, nombres, elegido) {
    select.replaceChildren(new Option('Buscar jugador', ''), ...nombres.map((nombre) => new Option(nombre, nombre)));
    select.value = nombres.includes(elegido) ? elegido : '';
    global.vtCombo.montar(select);
  }

  // Quien gano un partido: 'team1', 'team2' o 'tie'. La misma cuenta para
  // /history y /tournaments. Gana quien tiene mas sets; hasta el 2026-12-28
  // /history pedia dos y un partido al mejor de uno salia sin ganador. En los
  // de juegos por tiempo el segundo set no es un set: lleva un 1 quien gano el
  // desempate. Un amistoso a medias (`aMedias`) no tiene ganador.
  function ganador(m) {
    if (m.aMedias) return 'tie';
    const porTiempo = String(m.format).startsWith('timed_games');
    let ventaja = 0;
    for (let i = 1; i <= 3; i += 1) {
      const a = parseInt(m[`s1${i}`], 10);
      const b = parseInt(m[`s2${i}`], 10);
      if (!(porTiempo && i === 2) && !Number.isNaN(a) && !Number.isNaN(b)) ventaja += Math.sign(a - b);
    }
    // Sin mirar el formato: hay torneos antiguos con esa marca y otro formato.
    if (!ventaja) ventaja = (String(m.s12) === '1' && !Number(m.s22)) - (String(m.s22) === '1' && !Number(m.s12));
    if (!ventaja) return 'tie';
    return ventaja > 0 ? 'team1' : 'team2';
  }

  function claseDeResultado(resultado, equipo) {
    if (resultado === 'tie') return 'vt-chip--apagado';
    return resultado === `team${equipo}` ? 'vt-chip--verde' : 'vt-chip--rojo';
  }

  function crearChip(texto, equipo, resultado, claseExtra) {
    const chip = document.createElement('span');
    chip.className = `vt-chip ${claseDeResultado(resultado, equipo)}`;
    if (claseExtra) chip.classList.add(claseExtra);
    chip.innerText = texto;
    return chip;
  }

  // Los partidos de getResults con su fecha en `__date`; sin fecha, fuera.
  function conFecha(partidos) {
    return (partidos || []).map((m) => {
      const [dia = 0, mes = 0, anio = 0] = String(m.date || '').split('/').map((n) => parseInt(n || 0, 10));
      return { ...m, __date: new Date(anio, mes - 1, dia) };
    }).filter((m) => !Number.isNaN(m.__date.getTime()));
  }

  // En escritorio, una etiqueta por jugador; en el movil, una por pareja.
  function celdaDeJugadores(m) {
    const quienGana = ganador(m);
    const parejas = [[m.p1a, m.p1b], [m.p2a, m.p2b]];
    const sueltos = parejas.map((pareja, i) => pareja.map((n) => crearChip(n || '', i + 1, quienGana, 'desktop-only')));
    const juntos = parejas.map((pareja, i) => crearChip(pareja.map((n) => (n || '').trim()).join(' / '), i + 1, quienGana, 'mobile-only'));
    const vs = document.createElement('strong');
    vs.className = 'desktop-only vs';
    vs.innerText = 'VS';
    const td = document.createElement('td');
    td.append(...sueltos[0], vs, ...sueltos[1], ...juntos);
    return td;
  }

  // El super tie-break va entre corchetes, y la marca del desempate de los de
  // juegos por tiempo (ver `ganador`) no se ensena.
  function setsDe(m) {
    if (m.sinMarcador) return ['Sin marcador'];
    const sets = [];
    for (let i = 1; i <= 3; i += 1) {
      const a = m[`s1${i}`] || '';
      const b = m[`s2${i}`] || '';
      if ((a === '' && b === '') || (i === 2 && String(m.format).startsWith('timed_games'))) continue;
      sets.push(m.format === 'bo3_stb' && i === 3 ? `[${a}-${b}]` : `${a}-${b}`);
    }
    return sets;
  }

  function celdaDeMarcador(m) {
    const lista = document.createElement('div');
    lista.className = 'set-list';
    lista.append(...setsDe(m).map((set) => {
      const item = document.createElement('span');
      item.className = 'set-item';
      item.innerText = set.replace(/-/g, '\u2011');
      return item;
    }));
    const td = document.createElement('td');
    td.appendChild(lista);
    return td;
  }

  // Las dos celdas de un partido, iguales en /history y /tournaments. Hasta el
  // 2026-12-28 eran dos copias, y solo una sabia de los partidos a un set.
  const celdas = (m) => [celdaDeJugadores(m), celdaDeMarcador(m)];

  async function leerNombres({ incluirInactivos = false } = {}) {
    const url = '/api/read?action=getNames&ts=' + Date.now() + (incluirInactivos ? '&includeInactive=1' : '');
    // Sin red, `respuesta` rechaza con el texto del navegador, en ingles.
    const { ok, cuerpo } = await global.vtApi.respuesta(url).catch(() => ({ ok: false }));
    if (!ok || !Array.isArray(cuerpo.names)) throw new Error('No se pudo cargar la lista de jugadores.');
    return cuerpo.names;
  }

  // El filtro de jugador de /history y /tournaments: «Todos» o uno. Se monta
  // antes de pedir la lista, para que no se vea el desplegable del navegador.
  async function cargarNombres(select) {
    global.vtCombo.montar(select);
    const nombres = await leerNombres();
    const elegido = select.value;
    select.replaceChildren(new Option('Todos', ''), ...nombres.map((nombre) => new Option(nombre, nombre)));
    if (nombres.includes(elegido)) select.value = elegido;
    select.vtCombo.refrescar();
  }

  global.vtResultados = Object.freeze({ cargarNombres, celdas, conFecha, crearChip, fechaEnMadrid, ganador, hoy, leerNombres, montarJugador, prepararLote });
})(window);
