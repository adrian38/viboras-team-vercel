// Las acciones del Apocalipsis. Viven aqui y no en read.js y write.js para que
// esos dos no crezcan: alli solo esta el `case` que llama.
//
//   read  getApocalipsisLista   los torneos, con su estado
//   read  getApocalipsis        uno entero, listo para pintar
//   write apocalipsis           todas las escrituras, con `op`
//
// Quien puede que: leer, cualquiera con sesion; escribir, solo un
// administrador, igual que el pozo (api/_pozo-api.js). Cada `op` se comprueba
// ademas contra el estado del torneo (PERMITIDAS en _apocalipsis-motor.js):
// por ejemplo, las parejas no se tocan despues de empezar.
//
// Detalle: ai_context/torneo_apocalipsis.md
import { ensureSchema, readBody, toInt } from './_db.js';
import { ensureAuthSchema } from './_auth.js';
import { ensureRatingSchema } from './_rating.js';
import { fechaValida, nombreLibre } from './_pozo-api.js';
import { GRUPOS } from './_apocalipsis-reglas.js';
import { PERMITIDAS, estadoDe, esEliminatoria, parejaDelEquipo, problemasParaEmpezar, clasificacionCerrada } from './_apocalipsis-motor.js';
import { clasificacionFinal } from './_apocalipsis-cuadro.js';
import {
  Conflicto, aplicar, crearEvento, empezar, ensureApocalipsisSchema, fichasDe, guardarConfig, guardarMarcador,
  leerEvento, listaDeEventos, nombresDeInvitados, partidosDe, simular, torneoDe
} from './_apocalipsis.js';
import * as preparar from './_apocalipsis-preparar.js';
import { construirVista } from './_apocalipsis-vista.js';

const JUEGOS_MAX = 99;

async function listos() {
  await ensureSchema();
  await ensureAuthSchema();
  await ensureRatingSchema();
  await ensureApocalipsisSchema();
}

function estadoCon(config, partidos) {
  const t = torneoDe(config);
  return estadoDe(t, partidos, Boolean(clasificacionFinal(t, partidos)));
}

function falla(res, err, donde) {
  console.error(`apocalipsis:${donde} error`, err?.code || '', err?.constraint || '', err);
  res.status(500).json({ ok: false, error: 'server_error' });
}

// --- Lectura ---------------------------------------------------------------

export async function getApocalipsisLista(req, res) {
  try {
    await listos();
    const torneos = [];
    for (const e of await listaDeEventos()) {
      const estado = estadoCon(e.config, await partidosDe(e.id));
      torneos.push({ id: e.id, nombre: e.nombre, fecha: e.fecha, participantes: e.config.participantes, estado });
    }
    res.setHeader('cache-control', 'no-store');
    res.status(200).json({ ok: true, torneos });
  } catch (err) {
    falla(res, err, 'getApocalipsisLista');
  }
}

export async function getApocalipsis(req, res, user) {
  try {
    await listos();
    const evento = await leerEvento(toInt(req.query?.id || req.body?.id));
    if (!evento) { res.status(404).json({ ok: false, error: 'no_existe' }); return; }
    const partidos = await partidosDe(evento.id);
    const c = evento.config;
    const ids = [...c.jugadores, ...(c.reservas || [])].map((j) => j.id);
    for (const p of partidos) ids.push(...p.team1, ...p.team2);
    const fichas = await fichasDe([...new Set(ids)]);
    res.setHeader('cache-control', 'no-store');
    const vista = construirVista(evento, partidos, fichas, user);
    if (user.role === 'admin') vista.invitados = await nombresDeInvitados();
    res.status(200).json(vista);
  } catch (err) {
    falla(res, err, 'getApocalipsis');
  }
}

// --- Crear -----------------------------------------------------------------

async function crear(body, res) {
  const nombre = String(body?.nombre || '').trim();
  const fecha = String(body?.fecha || '').trim();
  if (!nombre || nombre.length > 120 || /[<>"'`&]/.test(nombre)) {
    res.status(400).json({ ok: false, error: 'datos', message: 'El torneo necesita un nombre, sin símbolos.' });
    return;
  }
  if (!fechaValida(fecha)) { res.status(400).json({ ok: false, error: 'datos', message: 'La fecha no vale. Tiene que ser DD/MM/AAAA.' }); return; }
  const campos = preparar.leerConfiguracion(body);
  if (campos.error) { res.status(400).json({ ok: false, error: 'datos', message: campos.error }); return; }
  const config = { ...preparar.configuracionInicial(campos.participantes), ...campos };
  try {
    const id = await crearEvento(nombre, fecha, config);
    res.status(200).json({ ok: true, id });
  } catch (err) {
    if (err?.constraint !== 'events_name_key') throw err;
    const sugerencia = await nombreLibre(nombre).catch(() => null);
    res.status(409).json({ ok: false, error: 'repetido', sugerencia: sugerencia === nombre ? null : sugerencia, message: 'Ya hay un torneo con ese nombre. Ponle otro.' });
  }
}

// --- Resultados y fases ----------------------------------------------------

function problemaDelMarcador(juegos1, juegos2) {
  for (const n of [juegos1, juegos2]) {
    if (!Number.isInteger(n) || n < 0 || n > JUEGOS_MAX) return `Los juegos son números enteros de 0 a ${JUEGOS_MAX}.`;
  }
  return null;
}

// Antes de escribir: si poner al dia las eliminatorias va a borrar
// marcadores ya apuntados, se para y se pregunta. Con `confirmar` se hace.
async function conDependientes(res, evento, config, partidos, body, escribir) {
  const simulado = simular(config, partidos);
  if (simulado.plan.perdidos && !body?.confirmar) {
    res.status(409).json({
      ok: false, error: 'dependientes', perdidos: simulado.plan.perdidos,
      message: `Esto cambia cruces que ya tienen resultado: se perderían ${simulado.plan.perdidos}.`
    });
    return;
  }
  const hecho = await aplicar(evento, config, simulado, escribir);
  res.status(200).json({ ok: true, ...hecho });
}

// Un orden a mano valido: parejas de ese grupo, cada una una vez.
function ordenValido(config, grupo, orden) {
  const delGrupo = (config.grupos || {})[grupo] || [];
  return GRUPOS.includes(grupo) && orden.length >= 2 && new Set(orden).size === orden.length && orden.every((n) => delGrupo.includes(n));
}

function conOrden(manual, grupo, orden) {
  const previo = ((manual || {})[grupo] || []).filter((n) => !orden.includes(n));
  return { ...(manual || {}), [grupo]: [...previo, ...orden] };
}

// Los desempates a mano que trae la correccion de un resultado, si los trae:
// { A: [n, n...], B: [...] }. null si alguno no vale.
function manualConCorreccion(config, desempates) {
  let manual = config.manual || {};
  for (const [grupo, lista] of Object.entries(desempates || {})) {
    const orden = (Array.isArray(lista) ? lista : []).map(toInt);
    if (!ordenValido(config, grupo, orden)) return null;
    manual = conOrden(manual, grupo, orden);
  }
  return manual;
}

// Con el cuadro ya formado, una correccion que deja parejas empatadas en todo
// en su grupo lo desharia entero hasta ordenarlas, con todos sus marcadores.
// En vez de eso se pide el orden antes de guardar: si el cuadro sale el
// mismo, no se pierde nada.
function empateQueDeshace(res, config, partidos) {
  const t = torneoDe(config);
  if (!t.fases.semis) return false;
  const cerrada = clasificacionCerrada(t, partidos);
  if (!cerrada.grupo) return false;
  res.status(409).json({
    ok: false, error: 'empate', grupo: cerrada.grupo, parejas: cerrada.parejas,
    message: `Con este resultado hay parejas empatadas en todo en el grupo ${cerrada.grupo}. Ordénalas y se guarda; si el cuadro no cambia, no se pierde nada.`
  });
  return true;
}

async function resultado(body, res, evento, partidos) {
  const partido = partidos.find((p) => p.id === toInt(body?.matchId));
  if (!partido) { res.status(404).json({ ok: false, error: 'no_existe' }); return; }
  const t = torneoDe(evento.config);
  const borrar = Boolean(body?.borrar);
  const juegos1 = borrar ? null : toInt(body?.juegos1);
  const juegos2 = borrar ? null : toInt(body?.juegos2);
  const problema = borrar ? null : problemaDelMarcador(juegos1, juegos2);
  if (problema) { res.status(400).json({ ok: false, error: 'marcador', message: problema }); return; }
  const resoluciones = { ...(evento.config.resoluciones || {}) };
  delete resoluciones[partido.id];
  if (!borrar && juegos1 === juegos2 && esEliminatoria(t, partido.round)) {
    const ns = [parejaDelEquipo(t, partido.team1)?.n, parejaDelEquipo(t, partido.team2)?.n];
    const ganador = toInt(body?.ganador);
    if (!ns.includes(ganador)) {
      res.status(400).json({ ok: false, error: 'falta_ganador', message: 'En la eliminatoria alguien tiene que pasar: di qué pareja gana el desempate.' });
      return;
    }
    resoluciones[partido.id] = ganador;
  }
  const manual = manualConCorreccion(evento.config, body?.desempates);
  if (!manual) { res.status(400).json({ ok: false, error: 'datos', message: 'El orden tiene que ser de parejas de ese grupo, cada una una vez.' }); return; }
  const config = { ...evento.config, resoluciones, manual };
  const nuevos = partidos.map((p) => (p.id === partido.id ? { ...p, juegos1, juegos2 } : p));
  if (empateQueDeshace(res, config, nuevos)) return;
  await conDependientes(res, evento, config, nuevos, body, async () => {
    await guardarMarcador(partido.id, juegos1, juegos2);
  });
}

// El orden a mano de unas parejas que siguen empatadas en su grupo.
async function desempate(body, res, evento, partidos) {
  const grupo = String(body?.grupo || '');
  const orden = (Array.isArray(body?.orden) ? body.orden : []).map(toInt);
  if (!ordenValido(evento.config, grupo, orden)) {
    res.status(400).json({ ok: false, error: 'datos', message: 'El orden tiene que ser de parejas de ese grupo, cada una una vez.' });
    return;
  }
  const config = { ...evento.config, manual: conOrden(evento.config.manual, grupo, orden) };
  await conDependientes(res, evento, config, partidos, body, async () => {});
}

async function abrirFase(res, evento, partidos, fase) {
  const t = torneoDe(evento.config);
  if (fase === 'semis') {
    const cerrada = clasificacionCerrada(t, partidos);
    if (!cerrada.ok) { res.status(409).json({ ok: false, error: 'no_se_puede', message: cerrada.motivo }); return; }
  }
  const config = { ...evento.config, fases: { ...t.fases, [fase]: true } };
  const simulado = simular(config, partidos);
  if (!simulado.fases[fase]) {
    res.status(409).json({ ok: false, error: 'no_se_puede', message: 'Faltan resultados de la jornada de semifinales.' });
    return;
  }
  res.status(200).json({ ok: true, ...(await aplicar(evento, config, simulado)) });
}

// --- Escrituras ------------------------------------------------------------

// Que permiso del estado pide cada `op`.
const PERMISO = {
  configurar: 'configurar', jugadores: 'jugadores', invitado: 'jugadores',
  generarParejas: 'parejas', guardarParejas: 'parejas', confirmarParejas: 'parejas',
  generarGrupos: 'grupos', guardarGrupos: 'grupos',
  iniciar: 'iniciar', cancelar: 'cancelar',
  resultado: 'resultado', desempate: 'desempate', generarSemis: 'generarSemis', generarFinal: 'generarFinal'
};

const PREPARAR = {
  configurar: preparar.configurar,
  jugadores: preparar.cambiarJugadores,
  generarParejas: preparar.generarParejas,
  guardarParejas: preparar.guardarParejas,
  confirmarParejas: preparar.confirmarParejas,
  generarGrupos: preparar.generarGrupos,
  guardarGrupos: preparar.guardarGrupos,
  cancelar: (body, previa) => ({ config: { ...previa, cancelado: true } })
};

async function iniciar(res, evento) {
  const problemas = problemasParaEmpezar(torneoDe(evento.config));
  if (problemas.length) { res.status(409).json({ ok: false, error: 'no_se_puede', message: problemas[0] }); return; }
  const creados = await empezar(evento);
  res.status(200).json({ ok: true, creados });
}

async function ejecutar(op, body, res, evento, partidos) {
  if (PREPARAR[op]) {
    const r = await PREPARAR[op](body, evento.config);
    if (!r.config) { const { status, ...resto } = r; res.status(status).json({ ok: false, ...resto }); return; }
    await guardarConfig(evento, r.config);
    res.status(200).json({ ok: true, deshechas: Boolean(r.deshechas) });
    return;
  }
  if (op === 'invitado') {
    const r = await preparar.crearInvitado(body);
    if (r.nombre) res.status(200).json({ ok: true, nombre: r.nombre });
    else { const { status, ...resto } = r; res.status(status).json({ ok: false, ...resto }); }
    return;
  }
  if (op === 'iniciar') return iniciar(res, evento);
  if (op === 'resultado') return resultado(body, res, evento, partidos);
  if (op === 'desempate') return desempate(body, res, evento, partidos);
  if (op === 'generarSemis') return abrirFase(res, evento, partidos, 'semis');
  return abrirFase(res, evento, partidos, 'final');
}

export async function escribirApocalipsis(req, res, user) {
  if (user.role !== 'admin') { res.status(403).json({ ok: false, error: 'forbidden' }); return; }
  try {
    await listos();
    const body = await readBody(req);
    const op = String(body?.op || '');
    if (op === 'crear') return await crear(body, res);
    if (!PERMISO[op]) { res.status(404).json({ ok: false, error: 'unknown_op' }); return; }
    const evento = await leerEvento(toInt(body?.eventId));
    if (!evento) { res.status(404).json({ ok: false, error: 'no_existe' }); return; }
    const partidos = await partidosDe(evento.id);
    const estado = estadoCon(evento.config, partidos);
    if (!PERMITIDAS[estado].includes(PERMISO[op])) {
      res.status(409).json({ ok: false, error: 'estado', estado, message: 'Eso no se puede hacer con el torneo en este estado.' });
      return;
    }
    await ejecutar(op, body, res, evento, partidos);
  } catch (err) {
    if (err instanceof Conflicto) {
      res.status(409).json({ ok: false, error: 'conflicto', message: 'Alguien acaba de cambiar este torneo. Recarga y vuelve a intentarlo.' });
      return;
    }
    falla(res, err, 'escribirApocalipsis');
  }
}

