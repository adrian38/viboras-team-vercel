// Preparar un Apocalipsis antes de empezar: configuracion, jugadores y
// reservas, parejas y grupos. Todo esto se puede cambiar hasta que el torneo
// empieza; despues, nada (lo comprueba el estado en _apocalipsis-api.js).
//
// Cada funcion recibe el cuerpo de la peticion y la configuracion guardada, y
// devuelve { config } con la nueva o { status, error, ... } sin tocar nada.
//
// Detalle: ai_context/torneo_apocalipsis.md
import { sql } from './_sql.js';
import { getPlayerId, jugadorConEseNombre, nombreDeJugadorValido, toInt } from './_db.js';
import { RATING_DE_PARTIDA } from './_inscripcion.js';
import { recalcularSinRuido } from './_rating.js';
import {
  CRITERIOS, DESEMPATES_PROVISIONALES, DURACION_POR_DEFECTO, FORMATOS, JORNADAS_CLASIFICATORIAS,
  JORNADAS_POR_DEFECTO, MARCADORES, PUNTUACION_PROVISIONAL
} from './_apocalipsis-reglas.js';
import { LADOS, METODOS_AUTOMATICOS_DE_PAREJAS, formarParejas, repartirGrupos, revisarParejas } from './_apocalipsis-parejas.js';
import { fichasDe } from './_apocalipsis.js';
import { horarioDelDia, horarioDice, minutosDe } from './_horario.js';

const METODOS_DE_PAREJAS = [...METODOS_AUTOMATICOS_DE_PAREJAS, 'manual'];
const METODOS_DE_GRUPOS = ['equilibrado', 'aleatorio', 'manual'];
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const mal = (message, extra = {}) => ({ status: 400, error: 'datos', message, ...extra });

// --- Configuracion ---------------------------------------------------------

export function configuracionInicial(participantes) {
  const formato = FORMATOS[participantes];
  return {
    version: 1, participantes,
    pistas: Array.from({ length: formato.pistas }, (_, i) => String(i + 1)),
    horaInicio: '', horaFin: '', duracion: DURACION_POR_DEFECTO, jornadas: JORNADAS_POR_DEFECTO, precio: null,
    metodoParejas: 'equilibrado', metodoGrupos: 'equilibrado',
    puntuacion: { ...PUNTUACION_PROVISIONAL }, desempates: [...DESEMPATES_PROVISIONALES], marcador: MARCADORES[0],
    afectaRanking: false,
    jugadores: [], reservas: [], parejas: [], parejasConfirmadas: false, grupos: { A: [], B: [] },
    manual: {}, resoluciones: {}, fases: { semis: false, final: false }, iniciado: false, cancelado: false
  };
}

function leerPistas(lista, formato) {
  const pistas = (Array.isArray(lista) ? lista : []).map((x) => String(x ?? '').trim());
  if (pistas.length !== formato.pistas) return { error: `Hacen falta ${formato.pistas} pistas.` };
  if (pistas.some((p) => !p || p.length > 20 || /[<>"'`&]/.test(p))) return { error: 'Cada pista necesita un nombre corto, sin símbolos.' };
  if (new Set(pistas).size !== pistas.length) return { error: 'Hay dos pistas con el mismo nombre.' };
  return { pistas };
}

function leerPuntuacion(p) {
  const v = { victoria: toInt(p?.victoria), empate: toInt(p?.empate), derrota: toInt(p?.derrota) };
  if (Object.values(v).some((n) => n === null || n < 0 || n > 10)) return { error: 'Los puntos son números enteros de 0 a 10.' };
  if (!(v.victoria >= v.empate && v.empate >= v.derrota)) return { error: 'Ganar no puede valer menos que empatar, ni empatar menos que perder.' };
  return { puntuacion: v };
}

function leerDesempates(lista) {
  const d = Array.isArray(lista) ? lista.map(String) : [];
  const todos = Object.keys(CRITERIOS);
  if (d.length !== todos.length || todos.some((c) => !d.includes(c))) return { error: 'Los criterios de desempate van todos, cada uno una vez.' };
  return { desempates: d };
}

function leerPrecio(valor) {
  if (valor === null || valor === undefined || String(valor).trim() === '') return { precio: null };
  const n = Number(String(valor).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 1000) return { error: 'El precio es un número de 0 a 1000.' };
  return { precio: Math.round(n * 100) / 100 };
}

// Los campos que se pueden tocar antes de empezar. Devuelve los campos
// validados o { error }.
// Las horas, dentro del horario de las pistas de ese dia (api/_horario.js):
// se empieza hasta una hora antes de cerrar y se acaba desde una hora despues
// de abrir, igual que las listas de /apocalipsis-nuevo. Una hora que ya estaba
// guardada se acepta tal cual: abrir la configuracion no la puede invalidar.
// Devuelve el texto del rechazo o null.
function horaFueraDelHorario(fecha, horaInicio, horaFin, previa) {
  const h = horarioDelDia(fecha);
  if (!h) return null;
  const fuera = (hora, desde, hasta, guardada) => hora && hora !== guardada
    && !(minutosDe(hora) >= desde && minutosDe(hora) <= hasta);
  if (fuera(horaInicio, h.abre, h.cierra - 60, previa?.horaInicio)
    || fuera(horaFin, h.abre + 60, h.cierra, previa?.horaFin)) {
    return `Esa hora está fuera del horario de las pistas: ${horarioDice(fecha)}.`;
  }
  return null;
}

// `contexto` es { fecha, previa }: la fecha del torneo (DD/MM/AAAA) para el
// horario y la configuracion que habia, si la habia.
export function leerConfiguracion(body, contexto = {}) {
  const participantes = toInt(body?.participantes);
  const formato = FORMATOS[participantes];
  if (!formato) return { error: 'El torneo se juega con 16 o 20 jugadores.' };
  const jornadas = toInt(body?.jornadas);
  if (!JORNADAS_CLASIFICATORIAS.includes(jornadas) || jornadas > formato.porGrupo) {
    return { error: `La fase clasificatoria tiene ${JORNADAS_CLASIFICATORIAS.join(' o ')} jornadas.` };
  }
  const duracion = toInt(body?.duracion);
  if (duracion === null || duracion < 5 || duracion > 90) return { error: 'Cada partido dura de 5 a 90 minutos.' };
  const horaInicio = String(body?.horaInicio || '').trim();
  const horaFin = String(body?.horaFin || '').trim();
  if ((horaInicio && !HORA.test(horaInicio)) || (horaFin && !HORA.test(horaFin))) return { error: 'Las horas van como HH:MM.' };
  const fueraDeHorario = horaFueraDelHorario(contexto.fecha, horaInicio, horaFin, contexto.previa);
  if (fueraDeHorario) return { error: fueraDeHorario };
  const metodoParejas = String(body?.metodoParejas || 'equilibrado');
  const metodoGrupos = String(body?.metodoGrupos || 'equilibrado');
  if (!METODOS_DE_PAREJAS.includes(metodoParejas) || !METODOS_DE_GRUPOS.includes(metodoGrupos)) return { error: 'Ese método no existe.' };
  const partes = [leerPistas(body?.pistas, formato), leerPuntuacion(body?.puntuacion), leerDesempates(body?.desempates), leerPrecio(body?.precio)];
  const fallo = partes.find((p) => p.error);
  if (fallo) return fallo;
  return Object.assign({ participantes, jornadas, duracion, horaInicio, horaFin, metodoParejas, metodoGrupos }, ...partes);
}

// Cambiar el numero de jugadores deshace parejas y grupos: ya no caben.
export function configurar(body, previa, evento) {
  const campos = leerConfiguracion(body, { fecha: evento?.fecha, previa });
  if (campos.error) return mal(campos.error);
  const plazas = FORMATOS[campos.participantes].jugadores;
  if (previa.jugadores.length > plazas) return mal(`Hay ${previa.jugadores.length} jugadores apuntados y caben ${plazas}: quita antes a los que sobran.`);
  const config = { ...previa, ...campos };
  if (campos.participantes !== previa.participantes) Object.assign(config, sinParejas());
  return { config, deshechas: campos.participantes !== previa.participantes && previa.parejas.length > 0 };
}

const sinParejas = () => ({ parejas: [], parejasConfirmadas: false, grupos: { A: [], B: [] }, manual: {} });

// --- Jugadores -------------------------------------------------------------

// Quien llega sin lado (recien anadido) arranca con el de su perfil; sin
// perfil, 'ambos', que es lo que vale un perfil sin lado para quien pregunta
// (api/perfil.js). Despues el lado es del torneo y el perfil no se toca.
async function idsDeNombres(lista) {
  const salida = [];
  for (const fila of Array.isArray(lista) ? lista : []) {
    const nombre = String(fila?.nombre || '').trim();
    const id = nombre ? await getPlayerId(nombre) : null;
    if (!id) return { error: `«${nombre || '(vacío)'}» no está en la lista de jugadores.` };
    const lado = fila?.lado ? String(fila.lado) : null;
    if (lado !== null && !LADOS.includes(lado)) return { error: `El lado de ${nombre} no vale.` };
    salida.push({ id, lado });
  }
  const sinLado = salida.filter((j) => j.lado === null);
  if (sinLado.length) {
    const fichas = await fichasDe(sinLado.map((j) => j.id));
    for (const j of sinLado) j.lado = fichas.get(j.id)?.ladoPerfil || 'ambos';
  }
  return { lista: salida };
}

// Un cambio en la lista es una sustitucion si en cada puesto que cambia sale
// alguien que ya no esta y entra alguien que no estaba. Entonces las parejas y
// los grupos se conservan, con el nuevo en el sitio del que sale, y hay que
// volver a confirmar las parejas. Cualquier otro cambio en quienes juegan
// deshace las parejas: ya no son las mismas.
function parejasTrasElCambio(previa, nuevos) {
  const antes = previa.jugadores.map((j) => j.id);
  const ahora = nuevos.map((j) => j.id);
  const mismos = antes.length === ahora.length && antes.every((id) => ahora.includes(id));
  if (mismos || !previa.parejas.length) return { cambio: {}, deshechas: false };
  const cambios = new Map();
  const sustitucion = antes.length === ahora.length && antes.every((id, i) => id === ahora[i]
    || (!ahora.includes(id) && !antes.includes(ahora[i]) && cambios.set(id, ahora[i])));
  if (!sustitucion) return { cambio: sinParejas(), deshechas: true };
  const cambia = (id) => cambios.get(id) ?? id;
  return {
    cambio: { parejas: previa.parejas.map((p) => ({ ...p, drive: cambia(p.drive), reves: cambia(p.reves) })), parejasConfirmadas: false },
    deshechas: false
  };
}

// --- Invitados -------------------------------------------------------------

// Alguien de fuera del grupo. Los partidos apuntan a `players`, asi que
// necesita su ficha: inactiva, para que no salga en las listas, el rating ni
// el ranking del grupo, y marcada como invitado. Lo minimo es el nivel, que
// le da el rating de salida de la prueba de BK (RATING_DE_PARTIDA), y la
// posicion, que es su lado. Solo crea la ficha: al torneo entra al guardar
// los participantes, como cualquier otro nombre.
function problemaDelInvitado(nombre, nivel, lado) {
  if (!nombreDeJugadorValido(nombre)) return 'El nombre tiene que tener entre 2 y 60 caracteres, sin < > " \' ` ni &.';
  if (!Object.hasOwn(RATING_DE_PARTIDA, nivel)) return 'Falta el nivel.';
  if (!LADOS.includes(lado)) return 'Falta la posición.';
  return null;
}

export async function crearInvitado(body) {
  const nombre = String(body?.nombre || '').trim().replace(/\s+/g, ' ');
  const nivel = String(body?.nivel || '');
  const lado = String(body?.lado || '');
  const problema = problemaDelInvitado(nombre, nivel, lado);
  if (problema) return mal(problema);
  const ya = await jugadorConEseNombre(nombre);
  if (ya) {
    if (ya.active) return mal(`${ya.name} ya es del grupo: búscalo en «Añadir jugador».`);
    if (ya.invitado) return mal(`${ya.name} ya vino de invitado: búscalo en «Añadir jugador».`);
    return mal(`Hay un jugador dado de baja que se llama ${ya.name}. Si es otra persona, ponle un nombre distinto.`);
  }
  await sql`
    INSERT INTO players (name, active, invitado, initial_rating, court_side)
    VALUES (${nombre}, FALSE, TRUE, ${RATING_DE_PARTIDA[nivel]}, ${lado})
    ON CONFLICT (name) DO NOTHING`;
  // El rating guardado sale del motor, como el de todos; sin esto el
  // invitado no tendria numero hasta la siguiente pasada del cron.
  await recalcularSinRuido('invitado nuevo');
  return { nombre };
}

export async function cambiarJugadores(body, previa) {
  const jugadores = await idsDeNombres(body?.jugadores);
  if (jugadores.error) return mal(jugadores.error);
  const reservas = await idsDeNombres(body?.reservas);
  if (reservas.error) return mal(reservas.error);
  const todos = [...jugadores.lista, ...reservas.lista].map((j) => j.id);
  if (new Set(todos).size !== todos.length) return mal('Hay un jugador repetido entre los inscritos y las reservas.');
  const plazas = FORMATOS[previa.participantes].jugadores;
  if (jugadores.lista.length > plazas) return mal(`Caben ${plazas} jugadores; el resto, a reservas.`);
  const { cambio, deshechas } = parejasTrasElCambio(previa, jugadores.lista);
  return { config: { ...previa, jugadores: jugadores.lista, reservas: reservas.lista, ...cambio }, deshechas };
}

// La configuracion sin el, o null si no estaba apuntado ni en reserva. Si
// jugaba, sus parejas se deshacen, como al quitarlo de la lista.
export function sinJugador(previa, playerId) {
  const sin = (lista) => (lista || []).filter((j) => j.id !== playerId);
  const jugadores = sin(previa.jugadores);
  const reservas = sin(previa.reservas);
  if (jugadores.length === previa.jugadores.length && reservas.length === (previa.reservas || []).length) return null;
  return { ...previa, jugadores, reservas, ...parejasTrasElCambio(previa, jugadores).cambio };
}

// --- Parejas ---------------------------------------------------------------

async function conRating(jugadores) {
  const fichas = await fichasDe(jugadores.map((j) => j.id));
  return { fichas, lista: jugadores.map((j) => ({ ...j, rating: fichas.get(j.id)?.rating ?? null })) };
}

// Numera las parejas por su media, de la mas fuerte a la mas floja. Sin
// rating de alguno, su pareja va al final y conserva el orden en que llego.
function numerar(parejas, fichas) {
  const media = (p) => ((fichas.get(p.drive)?.rating ?? NaN) + (fichas.get(p.reves)?.rating ?? NaN)) / 2;
  const orden = parejas.map((p, i) => ({ p, i, m: media(p) }))
    .sort((a, b) => ((Number.isFinite(b.m) ? b.m : -Infinity) - (Number.isFinite(a.m) ? a.m : -Infinity)) || (a.i - b.i));
  return orden.map(({ p }, k) => ({ n: k + 1, drive: p.drive, reves: p.reves }));
}

export async function generarParejas(body, previa) {
  const metodo = String(body?.metodo || previa.metodoParejas);
  if (!METODOS_AUTOMATICOS_DE_PAREJAS.includes(metodo)) return mal('Las parejas a mano se hacen en la lista, no se generan.');
  const { fichas, lista } = await conRating(previa.jugadores);
  const r = formarParejas(lista, FORMATOS[previa.participantes].parejas, metodo);
  if (r.conflicto) {
    const nombres = (r.conflicto.jugadores || []).map((id) => fichas.get(id)?.nombre || String(id));
    return { status: 409, error: 'parejas_imposibles', conflicto: { ...r.conflicto, nombres }, message: mensajeDeConflicto(r.conflicto, nombres) };
  }
  return { config: { ...previa, ...sinParejas(), metodoParejas: metodo, parejas: numerar(r.parejas, fichas) } };
}

function mensajeDeConflicto(c, nombres) {
  if (c.tipo === 'lados') {
    const lado = c.lado === 'drive' ? 'drive' : 'revés';
    return `Hay más jugadores que solo juegan al ${lado} que parejas: ${c.sobran === 1 ? 'sobra 1' : `sobran ${c.sobran}`}. Cambia el lado de alguno para este torneo o haz las parejas a mano. Son: ${nombres.join(', ')}.`;
  }
  if (c.tipo === 'rating') return `Falta el rating de ${nombres.join(', ')}. Usa el sorteo libre o haz las parejas a mano.`;
  return c.mensaje || 'No salen las parejas.';
}

export async function guardarParejas(body, previa) {
  const parejas = (Array.isArray(body?.parejas) ? body.parejas : []).map((p) => ({ drive: toInt(p?.drive), reves: toInt(p?.reves) }));
  const formato = FORMATOS[previa.participantes];
  if (parejas.length !== formato.parejas) return mal(`Hacen falta ${formato.parejas} parejas.`);
  const r = revisarParejas(parejas, previa.jugadores);
  if (r.repetidos.length || r.ajenos.length || r.sinPareja.length || parejas.some((p) => p.drive === p.reves)) {
    return mal('Cada inscrito tiene que estar en una pareja, y en una sola.');
  }
  const { fichas } = await conRating(previa.jugadores);
  return { config: { ...previa, ...sinParejas(), metodoParejas: 'manual', parejas: numerar(parejas, fichas) } };
}

// Confirmadas las parejas, los grupos salen solos, con el metodo de la
// configuracion (a mano parte de los equilibrados, que es de donde se
// cambian). Sin ese paso el torneo se quedaba en «Faltan los grupos» y no se
// veia que el paso siguiente eran sus dos botones (Silvia, 2026-12-03). Si ya habia grupos, porque se
// vuelve a confirmar tras sustituir a alguien, se quedan como estaban.
export async function confirmarParejas(body, previa) {
  const formato = FORMATOS[previa.participantes];
  if (previa.jugadores.length !== formato.jugadores) return mal('Faltan jugadores por inscribir.');
  const r = revisarParejas(previa.parejas, previa.jugadores);
  if (previa.parejas.length !== formato.parejas || r.repetidos.length || r.sinPareja.length || r.ajenos.length) {
    return mal('Las parejas no están completas.');
  }
  const config = { ...previa, parejasConfirmadas: true };
  if (config.grupos.A.length) return { config };
  const metodo = previa.metodoGrupos === 'aleatorio' ? 'aleatorio' : 'equilibrado';
  const grupos = (await repartir(config, metodo)) || (await repartir(config, 'aleatorio'));
  return { config: { ...config, ...grupos } };
}

// --- Grupos ----------------------------------------------------------------

// null si se pide equilibrar y falta el rating de alguien.
async function repartir(config, metodo) {
  const { fichas } = await conRating(config.jugadores);
  const conMedia = config.parejas.map((p) => ({ n: p.n, media: ((fichas.get(p.drive)?.rating ?? NaN) + (fichas.get(p.reves)?.rating ?? NaN)) / 2 }));
  if (metodo === 'equilibrado' && conMedia.some((p) => !Number.isFinite(p.media))) return null;
  return { metodoGrupos: metodo, grupos: repartirGrupos(conMedia, metodo), manual: {} };
}

export async function generarGrupos(body, previa) {
  if (!previa.parejasConfirmadas) return mal('Primero hay que confirmar las parejas.');
  const metodo = String(body?.metodo || previa.metodoGrupos);
  if (!['equilibrado', 'aleatorio'].includes(metodo)) return mal('Los grupos a mano se hacen en la lista, no se generan.');
  const grupos = await repartir(previa, metodo);
  if (!grupos) return mal('Hay jugadores sin rating: usa el sorteo o haz los grupos a mano.');
  return { config: { ...previa, ...grupos } };
}

export function guardarGrupos(body, previa) {
  if (!previa.parejasConfirmadas) return mal('Primero hay que confirmar las parejas.');
  const porGrupo = FORMATOS[previa.participantes].porGrupo;
  const leer = (v) => (Array.isArray(v) ? v.map(toInt) : []);
  const grupos = { A: leer(body?.grupos?.A), B: leer(body?.grupos?.B) };
  const todas = [...grupos.A, ...grupos.B];
  const ns = previa.parejas.map((p) => p.n);
  if (grupos.A.length !== porGrupo || grupos.B.length !== porGrupo || new Set(todas).size !== todas.length
    || todas.some((n) => !ns.includes(n))) {
    return mal(`Cada grupo lleva ${porGrupo} parejas, y cada pareja va en un grupo.`);
  }
  return { config: { ...previa, metodoGrupos: 'manual', grupos, manual: {} } };
}
