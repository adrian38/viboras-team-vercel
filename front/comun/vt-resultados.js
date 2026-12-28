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

  global.vtResultados = Object.freeze({ cargarNombres, crearChip, fechaEnMadrid, hoy, leerNombres, montarJugador, prepararLote });
})(window);
