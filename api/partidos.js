// Partidos previstos (/partidos): convocar, apuntarse y borrarse. Todo exige
// sesion; crear o apuntarse exige ademas ficha de jugador, porque una plaza es
// de un jugador y no de una cuenta.
//
// La prohibicion de crear en el pasado vive aqui y solo aqui: /submit-result y
// el resto de la app siguen aceptando fechas pasadas, que es lo que hacen.
// Detalle: ai_context/partidos_previstos.md
import { readBody, toInt } from './_db.js';
import { exigirSesion, sinCache } from './_auth.js';
import {
  ensurePartidosSchema, sedesParaLaPagina, nivelesParaLaPagina, sedeValida, nivelesParaGuardar, nivelQueFalta,
  tipoValido, tiposParaLaPagina, DURACIONES, SEDE_LIBRE_MAXIMA, MARGEN_MINUTOS, DIAS_MAXIMOS, POR_DIA,
  instanteDe, crearPartido, tomarPlaza, soltarPlaza,
  partidoVivo, partidoPasado, cancelarPartido, jugadoresDe, enEsperaDe,
  jugadorIncorporable, incorporables, cambiarDePlaza, ladoDe, ladoNormal, puestoQueTomaria, apuntadoEn, pasarOrganizacion
} from './_partidos.js';
import { misPartidos, partidosAbiertos, unPartido } from './_partidos-lista.js';
import {
  avisarApuntado, avisarBaja, avisarCancelado, avisarIncorporados, avisarQuitado, avisarNuevoOrganizador,
  avisarCanceladoVacio, avisarEnEspera, avisarAbierto
} from './_partidos-avisos.js';
import {
  editarPartido, avisarEdicion, cambios,
  entrarEnEspera, salirDeEspera, avisarPlazaLibre
} from './_partidos-editar.js';
import { sellarVencidos } from './_partidos-cron.js';
import { cabe, horarioDice } from './_horario.js';
import { calendarioDe, servirCalendario } from './_calendario.js';
import { conReservaPista } from './_reservas-pista.js';
import {
  ensureAmistososSchema, misAmistosos, amistososAbiertos, juntos, seSolapa, creadosHoyDeLosDos, algunoConAmistoso, deAmistoso,
  movidoDe
} from './_amistosos-reparto.js';
import { mudar, respuestaDeMudanza } from './_mudanza.js';
import { atenderSoloAmistosos } from './_amistosos-solo.js';
import { estaDeBaja } from './_baja.js';
import { fotoDe } from './_foto.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
// Hora EN PUNTO. Las pistas se reservan por franja horaria, asi que las y
// veinte no existen: no son una hora rara, son una hora que no se puede
// reservar. Y los recordatorios de la reserva cuentan franjas enteras.
// Y dentro del horario de las pistas, que cambia el domingo (api/_horario.js):
// el partido entero tiene que caber, no solo empezar. La pagina dice lo
// mismo con front/comun/vt-horario.js.
const HORA = /^\d{2}:00$/;
const horaEnMadrid = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fechaEnMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });

// Un partido guardado antes con otro horario lo conserva al editarlo si no se
// tocan ni el dia, ni la hora ni la duracion: cambiarle el nivel no puede
// obligar a moverlo. Es lo que hace la pagina. `guardado` es
// { fecha, hora, duracion }.
function horaPermitida(fecha, hora, duracion, guardado) {
  if (cabe(fecha, hora, duracion)) return true;
  return Boolean(guardado) && fecha === guardado.fecha && hora === guardado.hora && duracion === guardado.duracion;
}

function error(res, codigo, estado, mensaje) {
  res.status(estado).json({ ok: false, error: codigo, message: mensaje });
  return null;
}

// Quien provoca el movimiento, como lo nombran los avisos. El nombre sale de
// la ficha y no del correo: un aviso al grupo con un correo dentro seria
// repartir el correo de alguien.
function quienEs(user) {
  return { id: user.player_id, nombre: user.player_name || 'Alguien' };
}

// Nadie se apunta ni convoca sin ficha: la plaza se guarda contra players.
function exigirFicha(res, user) {
  if (user.player_id) return true;
  error(res, 'no_player', 403, 'Tu cuenta todavía no está enlazada con un jugador.');
  return false;
}

// Lee y valida el formulario. Devuelve los datos ya limpios o null, habiendo
// contestado ya el error. La sede libre es obligatoria con «otro» y tiene que
// faltar con cualquier otra: la misma regla de caracteres que un nombre de
// jugador, porque la sede se pinta con innerHTML y va en los avisos.
async function leerFormulario(req, res, guardado = null) {
  const data = await readBody(req);
  const fecha = String(data?.fecha || '').trim();
  const hora = String(data?.hora || '').trim();
  const duracion = toInt(data?.duracion);
  const sede = String(data?.sede || '').trim();
  const sedeLibre = String(data?.sedeLibre || '').trim();
  const niveles = nivelesParaGuardar(data?.niveles);
  if (!FECHA.test(fecha) || !HORA.test(hora)) {
    return error(res, 'bad_date', 400, 'Pon una fecha y una hora en punto.');
  }
  if (!DURACIONES.includes(duracion)) {
    return error(res, 'bad_duration', 400, 'El partido dura una hora o dos.');
  }
  if (!horaPermitida(fecha, hora, duracion, guardado)) {
    return error(res, 'bad_date', 400, `El partido tiene que caber entero en el horario de las pistas: ${horarioDice(fecha)}.`);
  }
  if (!sedeValida(sede)) return error(res, 'bad_venue', 400, 'Elige dónde se juega.');
  if (sede === 'otro' && (sedeLibre.length < 2 || sedeLibre.length > SEDE_LIBRE_MAXIMA || /[<>"'`&]/.test(sedeLibre))) {
    return error(res, 'bad_venue', 400, `Escribe dónde se juega, entre 2 y ${SEDE_LIBRE_MAXIMA} caracteres y sin signos raros.`);
  }
  if (niveles === false) return error(res, 'bad_level', 400, 'Ese nivel no existe.');
  // Sin `tipo` (una pagina vieja en cache) es null: crear pone el de por
  // defecto y editar deja el que tenia, en vez de cambiarlo por la espalda.
  const tipo = data?.tipo == null || data.tipo === '' ? null : String(data.tipo);
  if (tipo !== null && !tipoValido(tipo)) return error(res, 'bad_type', 400, 'Elige si es de ranking o amistoso.');
  return { fecha, hora, duracion, sede, sedeLibre: sede === 'otro' ? sedeLibre : null, niveles, tipo };
}

// El instante, con sus dos fronteras. Null si no cuadra, ya contestado.
async function leerInstante(res, fecha, hora) {
  let fila;
  try {
    fila = await instanteDe(fecha, hora);
  } catch {
    return error(res, 'bad_date', 400, 'Esa fecha no existe.');
  }
  if (fila.pronto) {
    return error(res, 'bad_date', 400, `Ese partido ya ha empezado o empieza en nada: pon al menos ${MARGEN_MINUTOS} minutos de margen.`);
  }
  if (fila.lejos) return error(res, 'bad_date', 400, `No se puede crear con más de ${DIAS_MAXIMOS} días.`);
  return fila.t;
}

async function mios(req, res, user) {
  if (!exigirFicha(res, user)) return;
  // `soyAdmin`, `calendario` y `puedoReservar`: la tarjeta solo ofrece lo que se va a aceptar.
  const partidos = await conReservaPista(juntos(await misPartidos(user.player_id), await misAmistosos(user.player_id))
    .map((p) => ({ ...p, calendario: calendarioDe(p) })), user);
  res.status(200).json({ ok: true, yo: user.player_id, soyAdmin: user.role === 'admin', partidos, sedes: sedesParaLaPagina(), niveles: nivelesParaLaPagina(), tipos: tiposParaLaPagina() });
}

async function abiertos(req, res, user) {
  if (!exigirFicha(res, user)) return;
  res.status(200).json({ ok: true, yo: user.player_id, soyAdmin: user.role === 'admin', partidos: juntos(await partidosAbiertos(user.player_id), await amistososAbiertos(user.player_id)) });
}

async function uno(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const partido = await unPartido(toInt(req.query?.id), user.player_id);
  if (!partido) return error(res, 'not_found', 404, 'Ese partido ya no existe.');
  // El hueco en el que entraria si se apuntara ahora, con su lado de pista:
  // la pantalla le pinta ahi su nombre «sin guardar», y tiene que ser el
  // mismo sitio en el que luego le pone el servidor.
  const propuesto = !partido.admiteCambios || partido.estoyDentro
    ? null : puestoQueTomaria(partido.plazas, await ladoDe(user.player_id));
  // `puedoQuitar` es la misma regla que comprueba `sacar`: la pantalla solo
  // ofrece lo que el servidor va a aceptar.
  const puedoQuitar = partido.admiteCambios && (partido.soyElCreador || user.role === 'admin');
  // Y `puedoApuntar`, la de `apuntar-a`: quien lo creo o ya juega en el.
  const puedoApuntar = partido.admiteCambios && (partido.soyElCreador || partido.estoyDentro);
  partido.calendario = calendarioDe(partido);
  res.status(200).json({ ok: true, yo: user.player_id, yoSoy: user.player_name, yoFoto: await fotoDe(user.player_id), soyAdmin: user.role === 'admin', partido, propuesto, puedoQuitar, puedoApuntar, sedes: sedesParaLaPagina(), niveles: nivelesParaLaPagina(), tipos: tiposParaLaPagina() });
}

async function crear(req, res, user) {
  if (!exigirFicha(res, user) || estaDeBaja(res, user)) return;
  const datos = await leerFormulario(req, res);
  if (!datos) return;
  const empieza = await leerInstante(res, datos.fecha, datos.hora);
  if (!empieza) return;
  if (user.role !== 'admin' && await creadosHoyDeLosDos(user.player_id) >= POR_DIA) {
    return error(res, 'too_many', 429, 'Has creado varios partidos seguidos. Prueba mañana.');
  }
  const choque = await seSolapa(user.player_id, empieza, datos.duracion, null);
  if (choque) return error(res, 'overlap', 409, 'Ya estás en otro partido a esa hora.');
  // Convocar te apunta (en un hueco de tu lado de pista), asi que el filtro
  // te alcanza a ti el primero: poner unos niveles en los que no estas te dejaria fuera de tu
  // propio partido. Se dice aqui, antes de crearlo.
  const yoNoEntro = await nivelQueFalta({ niveles: datos.niveles }, user.player_id);
  if (yoNoEntro) return error(res, 'bad_level', 400, `${yoNoEntro} Quítate o cambia los niveles.`);
  const id = await crearPartido({ ...datos, playerId: user.player_id, empieza });
  await sellarVencidos(id);
  await avisarAbierto(await partidoVivo(id), quienEs(user));
  res.status(200).json({ ok: true, id });
}

async function apuntarme(req, res, user) {
  if (!exigirFicha(res, user) || estaDeBaja(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya no admite gente.');
  const choque = await seSolapa(user.player_id, partido.empieza_at, partido.duracion_min, partido.id);
  if (choque) return error(res, 'overlap', 409, 'Ya estás en otro partido a esa hora.');
  const falta = await nivelQueFalta(partido, user.player_id);
  if (falta) return error(res, 'bad_level', 403, falta);
  const puesto = await tomarPlaza(partido.id, user.player_id);
  if (puesto === 'full') return error(res, 'full', 409, 'Se ha ocupado la última plaza.');
  if (puesto === 'already_in') return error(res, 'already_in', 409, 'Ya estabas apuntado.');
  await avisarApuntado(partido, quienEs(user), await jugadoresDe(partido.id));
  res.status(200).json({ ok: true, puesto });
}

async function borrarme(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya ha empezado o no existe.');
  await darmeDeBaja(res, partido, user);
}

// Un partido que se queda sin nadie se cancela solo: antes se quedaba ahi y
// habia que eliminarlo a mano (Adrian, 2026-11-30). Avisa a quien esperaba
// plaza. Devuelve si se cancelo.
async function cancelarSiVacio(partido, quedan) {
  if (quedan.length) return false;
  const esperando = await enEsperaDe(partido.id);
  if (!await cancelarPartido(partido.id)) return false;
  await avisarCanceladoVacio(partido, esperando);
  return true;
}

// La baja de uno mismo, con su aviso. La usan `borrarme` y `sacar` cuando
// quien quita y quien sale son el mismo: uno siempre puede quitarse.
async function darmeDeBaja(res, partido, user) {
  const estaba = await jugadoresDe(partido.id);
  if (!await soltarPlaza(partido.id, user.player_id)) {
    return error(res, 'not_joined', 409, 'No estabas apuntado a ese partido.');
  }
  const quedan = await jugadoresDe(partido.id);
  if (await cancelarSiVacio(partido, quedan)) {
    return res.status(200).json({ ok: true, cancelado: true, nuevoOrganizador: null });
  }
  // Si se va el organizador, organiza otro de los que quedan.
  const nuevo = partido.creador_player_id === user.player_id
    ? await pasarOrganizacion(partido.id, user.player_id, quedan) : null;
  await avisarBaja(partido, quienEs(user), quedan, nuevo);
  if (nuevo) await avisarNuevoOrganizador(partido, nuevo, `${quienEs(user).nombre} se ha borrado`);
  // Solo si el partido estaba lleno: si ya tenia huecos, los que esperan no
  // esperaban nada y un aviso de «ha quedado una plaza» seria mentira.
  if (estaba.length === 4) await avisarPlazaLibre(partido, await enEsperaDe(partido.id));
  // El nombre de quien organiza ahora, para que la pantalla lo diga al irse.
  const organiza = nuevo ? await apuntadoEn(partido.id, nuevo) : null;
  res.status(200).json({ ok: true, nuevoOrganizador: organiza ? organiza.name : null });
}

// Quitar a alguien del partido. Lo pueden hacer quien lo creo y los
// administradores, decision de Adrian: el que se apunta por error, o el que
// no va a venir y no se borra, dejaba el partido atascado hasta que el
// quisiera.
//
// A diferencia de `apuntar-a`, aqui SI valen los administradores y NO los
// demas apuntados: incorporar dice «he quedado con este», que lo sabe quien
// juega; quitar es poner orden, que es lo que hace un administrador.
//
// Quitarse a uno mismo siempre se puede, aqui tambien: es una baja, con el
// aviso de «se ha borrado» y no el de «te ha quitado». Y quien lo hace no
// ocupa la plaza: queda libre, y si el partido estaba lleno se avisa a la
// lista de espera igual que en una baja.
async function sacar(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya ha empezado o no existe.');
  const playerId = toInt(data?.playerId);
  if (playerId === user.player_id) return darmeDeBaja(res, partido, user);
  if (partido.creador_player_id !== user.player_id && user.role !== 'admin') {
    return error(res, 'forbidden', 403, 'Solo pueden quitar a alguien quien creó el partido y los administradores.');
  }
  const jugador = await apuntadoEn(partido.id, playerId);
  if (!jugador) return error(res, 'not_joined', 409, 'Esa persona ya no está en el partido.');
  const estaba = await jugadoresDe(partido.id);
  if (!await soltarPlaza(partido.id, jugador.id)) {
    return error(res, 'not_joined', 409, `${jugador.name} ya no está en el partido.`);
  }
  const quedan = await jugadoresDe(partido.id);
  if (await cancelarSiVacio(partido, quedan)) {
    await avisarQuitado(partido, quienEs(user), { id: jugador.id, nombre: jugador.name }, quedan);
    return res.status(200).json({ ok: true, cancelado: true });
  }
  // Quitar al organizador solo puede un administrador (que el organizador se
  // quite a si mismo es una baja, arriba), y pasa lo mismo que si se borrara:
  // organiza otro de los que quedan, al azar. Lo decidio el grupo, 2026-11-30.
  const nuevo = jugador.id === partido.creador_player_id
    ? await pasarOrganizacion(partido.id, jugador.id, quedan) : null;
  await avisarQuitado(partido, quienEs(user), { id: jugador.id, nombre: jugador.name }, quedan, nuevo);
  if (nuevo) await avisarNuevoOrganizador(partido, nuevo, `${quienEs(user).nombre} ha quitado a ${jugador.name}`);
  if (estaba.length === 4) await avisarPlazaLibre(partido, await enEsperaDe(partido.id));
  res.status(200).json({ ok: true });
}

// Me cambio a otra plaza libre del mismo partido. Mueve solo al que lo pide
// y solo dentro de su partido: no saca a nadie ni mete a nadie.
//
// No avisa al grupo. Apuntarse y borrarse cambian quien juega, que es lo que
// el grupo necesita saber; cambiarse de hueco no cambia nada de eso, y un
// push por cada baile de sitio seria ruido.
async function moverme(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya ha empezado o no existe.');
  const puesto = toInt(data?.puesto);
  if (!(puesto >= 1 && puesto <= 4)) return error(res, 'bad_request', 400, 'Esa plaza no existe.');
  // Sin esto, quien no esta en el partido recibia «Esa plaza ya está
  // ocupada»: `cambiarDePlaza` no distingue los dos casos.
  if (!await apuntadoEn(partido.id, user.player_id)) return error(res, 'not_joined', 409, 'No estás apuntado a ese partido.');
  const r = await cambiarDePlaza(partido.id, user.player_id, puesto);
  if (r === 'ocupada') return error(res, 'taken', 409, 'Esa plaza ya está ocupada.');
  res.status(200).json({ ok: true, puesto });
}

// Quien juega o convoca incorpora a alguien con quien ya ha quedado. Es la
// UNICA via por la que una plaza la ocupa alguien que no la pidio, y por eso
// es una accion aparte en vez de un parametro de `apuntarme`: asi nadie
// puede apuntar a otro por descuido ni anadiendole un campo al cuerpo.
//
// Quien lo creo y cualquiera que ya tenga plaza en el (decision de Adrian,
// 2026-11-30; hasta entonces, solo quien lo creo). No los administradores
// por serlo: lo que esto dice es «he quedado con este», y eso lo sabe quien
// esta en el partido, no quien lo modera.
//
// Al incorporado se le aplican las mismas reglas que si se apuntara el: el
// solape con otro partido suyo y el nivel. No es burocracia —quien le apunta
// no sabe si el otro tiene ya partido a esa hora, y el filtro de nivel no se
// lo salta nadie—.
async function puedeApuntarA(partido, playerId) {
  return partido.creador_player_id === playerId || Boolean(await apuntadoEn(partido.id, playerId));
}

const NO_PUEDE_APUNTAR = 'Solo pueden apuntar a otros quien creó el partido y los que ya juegan en él.';

// Uno de los que se incorporan, con las mismas reglas que si se apuntara el.
// Devuelve { jugador, puesto } si entro, o { fallo: [codigo, estado, texto] }.
async function incorporarUno(partido, playerId) {
  const jugador = await jugadorIncorporable(playerId);
  if (!jugador) return { fallo: ['not_found', 404, 'Ese jugador no está disponible.'] };
  if (await seSolapa(jugador.id, partido.empieza_at, partido.duracion_min, partido.id)) {
    return { fallo: ['overlap', 409, `${jugador.name} ya tiene otro partido a esa hora.`] };
  }
  const falta = await nivelQueFalta(partido, jugador.id);
  if (falta) return { fallo: ['bad_level', 403, falta.replace('tu nivel ahora es', `el nivel de ${jugador.name} es`)] };
  const puesto = await tomarPlaza(partido.id, jugador.id);
  if (puesto === 'full') return { fallo: ['full', 409, `Ya no quedaba plaza para ${jugador.name}.`] };
  if (puesto === 'already_in') return { fallo: ['already_in', 409, `${jugador.name} ya estaba apuntado.`] };
  return { jugador, puesto };
}

// `playerIds`, hasta cuatro, o el `playerId` de siempre. Sin repetidos.
// Cuatro y no tres: quien organiza puede haberse borrado y quedarse sin
// plaza, y entonces caben los cuatro. Mas de los que caben no es un error
// aqui: `tomarPlaza` dice `full` para los que sobran.
function idsAIncorporar(data) {
  const crudos = Array.isArray(data?.playerIds) ? data.playerIds : [data?.playerId];
  const ids = [...new Set(crudos.map(toInt).filter((n) => n > 0))];
  return ids.length >= 1 && ids.length <= 4 ? ids : null;
}

// Varios de una vez (2026-11-30): se apuntan de uno en uno y en el orden
// elegido, que es el que uso `a-quien-apuntar` para pintar sus huecos. Si uno
// no entra, los demas si: la respuesta trae `apuntados` y `fallos`, y solo es
// un error si no entra ninguno.
async function apuntarA(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const ids = idsAIncorporar(data);
  if (!ids) return error(res, 'bad_request', 400, 'Elige de una a cuatro personas.');
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya no admite gente.');
  if (!await puedeApuntarA(partido, user.player_id)) return error(res, 'forbidden', 403, NO_PUEDE_APUNTAR);
  const apuntados = [];
  const fallos = [];
  for (const id of ids) {
    const r = await incorporarUno(partido, id);
    if (r.fallo) fallos.push(r.fallo);
    else apuntados.push({ id: r.jugador.id, nombre: r.jugador.name, puesto: r.puesto });
  }
  if (!apuntados.length) return error(res, fallos[0][0], fallos[0][1], fallos.map((f) => f[2]).join(' '));
  await avisarIncorporados(partido, quienEs(user), apuntados, await jugadoresDe(partido.id));
  res.status(200).json({ ok: true, apuntados, fallos: fallos.map((f) => f[2]) });
}

// Los huecos de los ya elegidos, en el orden en que se eligieron, y luego el
// de cada candidato que queda: `puestoQueTomaria` en cadena, igual que los
// ira apuntando `apuntar-a`. Un elegido que ya no es candidato se descarta.
function huecosEnCadena(plazasDeAhora, ya, candidatos) {
  let plazas = plazasDeAhora;
  const elegidos = [];
  for (const id of ya) {
    const c = candidatos.find((j) => j.id === id);
    const puesto = c && puestoQueTomaria(plazas, ladoNormal(c.lado));
    if (!puesto) continue;
    plazas = plazas.map((p) => (p.puesto === puesto ? { ...p, playerId: id } : p));
    elegidos.push({ id, nombre: c.nombre, foto: c.foto, puesto });
  }
  const jugadores = candidatos.filter((j) => !elegidos.some((e) => e.id === j.id))
    .map((j) => ({ id: j.id, nombre: j.nombre, puesto: puestoQueTomaria(plazas, ladoNormal(j.lado)) }));
  return { elegidos, jugadores, quedan: plazas.filter((p) => !p.playerId).length };
}

// A quien se puede incorporar: activos, con cuenta y que no esten ya dentro.
// Solo se la damos a quien puede usarla.
//
// Con cada uno va el `puesto` en el que entraria, con su lado de pista: la
// pantalla le pinta ahi «sin guardar» al elegirlo, y tiene que ser el mismo
// sitio en el que luego le pone `tomarPlaza`. Es la regla de `propuesto` en
// `uno`, aplicada al otro en vez de a mi. `ya` son los elegidos hasta ahora
// («&ya=12,7»): ocupan su hueco antes de calcular el de los demas.
async function aQuienApuntar(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const partido = await partidoVivo(toInt(req.query?.id));
  if (!partido) return error(res, 'not_found', 404, 'Ese partido ya no existe.');
  if (!await puedeApuntarA(partido, user.player_id)) return error(res, 'forbidden', 403, NO_PUEDE_APUNTAR);
  const ya = String(req.query?.ya || '').split(',').map(toInt).filter((n) => n > 0).slice(0, 4);
  const { plazas } = await unPartido(partido.id, user.player_id);
  res.status(200).json({ ok: true, ...huecosEnCadena(plazas, ya, await incorporables(partido.id)) });
}

// Los niveles nuevos tienen que dejar jugar a los que se quedan, igual que al
// crear no se aceptan unos que dejen fuera a quien convoca. Hasta el
// 2026-12-07 editar no lo miraba. Solo si los niveles cambian: el nivel de un
// apuntado se mueve con su rating y no se le echa por eso. Devuelve el texto
// del primero que no entra, o null.
const mismosNiveles = (a, b) => [...(a || [])].sort().join() === [...(b || [])].sort().join();

async function quienNoEntra(partido, niveles, aQuitar) {
  if (mismosNiveles(partido.niveles, niveles)) return null;
  for (const id of await jugadoresDe(partido.id)) {
    if (aQuitar.includes(id)) continue;
    const falta = await nivelQueFalta({ niveles }, id);
    if (!falta) continue;
    const jugador = await apuntadoEn(partido.id, id);
    return `${falta.replace('tu nivel ahora es', `el nivel de ${jugador ? jugador.name : 'un apuntado'} es`)} Quita a esa persona del partido o cambia los niveles.`;
  }
  return null;
}

// Quien esperaba plaza y con los niveles nuevos ya no entraria sale de la
// espera: si no, se le avisaria de una plaza que `apuntarme` le niega.
async function limpiarEspera(partidoId, niveles) {
  for (const id of await enEsperaDe(partidoId)) {
    if (await nivelQueFalta({ niveles }, id)) await salirDeEspera(partidoId, id);
  }
}

// La edición guarda los cambios y las bajas juntas. El solape sólo se
// comprueba para quienes conservan su plaza.
async function editar(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'not_found', 404, 'Ese partido ya no se puede cambiar.');
  if (partido.creador_player_id !== user.player_id && user.role !== 'admin') {
    return error(res, 'forbidden', 403, 'Solo pueden cambiarlo quien lo creó y los administradores.');
  }
  const datos = await leerFormulario(req, res, {
    fecha: fechaEnMadrid.format(new Date(partido.empieza_at)),
    hora: horaEnMadrid.format(new Date(partido.empieza_at)),
    duracion: partido.duracion_min
  });
  if (!datos) return;
  const empieza = await leerInstante(res, datos.fecha, datos.hora);
  if (!empieza) return;
  const aQuitar = data.quitar ?? [];
  if (!Array.isArray(aQuitar) || aQuitar.length > 4
    || aQuitar.some((id) => !Number.isInteger(id) || id < 1 || id > 2147483647 || id === user.player_id)
    || new Set(aQuitar).size !== aQuitar.length) {
    return error(res, 'bad_players', 400, 'Revisa a quién quieres quitar del partido.');
  }
  const fuera = await quienNoEntra(partido, datos.niveles, aQuitar);
  if (fuera) return error(res, 'bad_level', 400, fuera);
  if (await algunoConAmistoso(partido.id, aQuitar, empieza, datos.duracion)) {
    return error(res, 'overlap', 409, 'A esa hora alguno de vosotros ya tiene otro partido.');
  }
  // A amistoso no se cambia aqui: se edita con el tipo de antes y luego se
  // muda de tabla (`api/_mudanza.js`).
  const aAmistoso = datos.tipo === 'amistoso';
  const edicion = await editarPartido(partido.id, { ...datos, empieza, tipo: aAmistoso ? null : datos.tipo }, user, aQuitar);
  if (!edicion) return error(res, 'not_found', 404, 'Ese partido ya no se puede cambiar.');
  if (edicion.faltan) return error(res, 'not_joined', 409, 'Algún jugador ya no está apuntado. Recarga el partido antes de editarlo.');
  if (edicion.solape) return error(res, 'overlap', 409, 'A esa hora alguno de vosotros ya tiene otro partido.');
  if (!edicion.ahora) return error(res, 'not_found', 404, 'Ese partido ya no se puede cambiar.');
  if (!edicion.ahora.cancelado_at && !mismosNiveles(partido.niveles, datos.niveles)) await limpiarEspera(partido.id, datos.niveles);
  if (aAmistoso && !edicion.ahora.cancelado_at) {
    const movida = await mudar(edicion, quienEs(user));
    if (!movida) return error(res, 'not_found', 404, 'Ese partido ya no se puede cambiar.');
    return res.status(200).json(respuestaDeMudanza(movida));
  }
  await avisarEdicion(edicion, quienEs(user)).catch((err) => console.error('Avisos de edición', err));
  res.status(200).json({
    ok: true,
    cancelado: Boolean(edicion.ahora.cancelado_at),
    cambios: cambios(edicion.antes, edicion.ahora),
    quitados: edicion.quitados.map((j) => j.nombre)
  });
}

// Entrar en la lista de espera de un partido completo. No es apuntarse: al
// liberarse una plaza se avisa a todos los que esperan, a la vez.
async function esperarme(req, res, user) {
  if (!exigirFicha(res, user) || estaDeBaja(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya no admite gente.');
  const jugadores = await jugadoresDe(partido.id);
  if (jugadores.includes(user.player_id)) {
    return error(res, 'already_in', 409, 'Ya tienes plaza en ese partido.');
  }
  // Desde el 2026-12-06. Con hueco no hay nada que esperar, y el aviso de
  // plaza libre solo sale cuando se vacia una de un partido lleno: quien
  // entraba aqui con sitio libre se quedaba esperando un aviso que no llega.
  if (jugadores.length < 4) return error(res, 'not_full', 409, 'Ya ha quedado una plaza libre: apúntate.');
  // Y el nivel, el mismo filtro que al apuntarse: sin el, se avisaba de una
  // plaza que despues `apuntarme` le negaba.
  const falta = await nivelQueFalta(partido, user.player_id);
  if (falta) return error(res, 'bad_level', 403, falta);
  if (await entrarEnEspera(partido.id, user.player_id)) await avisarEnEspera(partido, quienEs(user), jugadores);
  res.status(200).json({ ok: true });
}

async function noEsperarme(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const id = toInt(data?.id);
  if (id > 0) await salirDeEspera(id, user.player_id);
  res.status(200).json({ ok: true });
}

// Cancelar es del creador o de un administrador. Borrarse uno mismo es otra
// cosa y la hace `borrarme`.
//
// Tambien quita uno que ya paso sin cerrar: «Quitarlo de aqui» si no llego
// a cuatro y «No se jugo» si llego pero no hay resultado (en /partidos). Ese
// lo puede quitar ademas cualquiera de los apuntados, decision de Adrian: no
// se jugo y no se le quita nada a nadie. No avisa: no
// se iba a jugar nada, y «ha cancelado el partido del lunes» un jueves no le
// dice nada util a nadie.
async function cancelar(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const vivo = await partidoVivo(toInt(data?.id));
  const partido = vivo || await partidoPasado(toInt(data?.id));
  if (!partido) return error(res, 'not_found', 404, 'Ese partido ya no existe.');
  const jugadores = await jugadoresDe(partido.id);
  // Terminado, no solo empezado: /partidos ofrece «No se jugó» y «Quitarlo de
  // aquí» a partir de `termina_at`. Hasta el 2026-12-07 cualquier apuntado
  // podía quitarlo mientras se estaba jugando.
  const terminado = !vivo && new Date(partido.empieza_at).getTime() + partido.duracion_min * 60000 <= Date.now();
  const apuntadoEnUnoPasado = terminado && jugadores.includes(user.player_id);
  if (partido.creador_player_id !== user.player_id && user.role !== 'admin' && !apuntadoEnUnoPasado) {
    return error(res, 'forbidden', 403, 'Solo pueden cancelarlo quien lo creó y los administradores.');
  }
  const esperando = await enEsperaDe(partido.id);
  if (await cancelarPartido(partido.id, data?.empate === true) && vivo) {
    await avisarCancelado(partido, quienEs(user), jugadores, esperando);
  }
  res.status(200).json({ ok: true });
}

// [metodo, funcion]
const ACCIONES = {
  mios: ['GET', mios],
  abiertos: ['GET', abiertos],
  uno: ['GET', uno],
  calendario: ['GET', servirCalendario(unPartido)],
  crear: ['POST', crear],
  apuntarme: ['POST', apuntarme],
  'apuntar-a': ['POST', apuntarA],
  'a-quien-apuntar': ['GET', aQuienApuntar],
  borrarme: ['POST', borrarme],
  sacar: ['POST', sacar],
  moverme: ['POST', moverme],
  editar: ['POST', editar],
  esperarme: ['POST', esperarme],
  'no-esperarme': ['POST', noEsperarme],
  cancelar: ['POST', cancelar]
};

export default async function handler(req, res) {
  const action = String(req.query?.action || '').trim();
  // Las que solo tiene un amistoso: invitados (sin sesion), su administracion
  // y su resultado (api/_amistosos-solo.js).
  if (await atenderSoloAmistosos(req, res, action)) return;
  const user = await exigirSesion(req, res);
  if (!user) return;
  const entrada = Object.prototype.hasOwnProperty.call(ACCIONES, action) ? ACCIONES[action] : null;
  if (!entrada) {
    res.status(404).json({ ok: false, error: 'unknown_action' });
    return;
  }
  if (req.method !== entrada[0]) {
    res.setHeader('allow', entrada[0]);
    res.status(405).json({ ok: false, error: 'method_not_allowed' });
    return;
  }
  sinCache(res);
  try {
    await ensurePartidosSchema();
    await ensureAmistososSchema();
    const movido = action === 'uno' ? await movidoDe(req) : null;
    if (movido) return void res.status(200).json({ ok: true, movido });
    const amistoso = await deAmistoso(req, action);
    await (amistoso || entrada[1])(req, res, user);
  } catch (err) {
    console.error(`partidos:${action} error`, err);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'server_error' });
  }
}
