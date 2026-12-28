// Las acciones de `/api/partidos` cuando el partido es un amistoso. Son las
// mismas, con los mismos nombres, permisos, mensajes y avisos que las de
// `api/partidos.js`; cambian las tablas. `api/partidos.js` las reparte por el
// id (`esAmistoso`) o, al crear, por el tipo elegido.
//
// Es una copia a proposito: los amistosos se separaron para que nada de lo
// suyo toque lo que cuenta para el ranking (ai_context/amistosos.md). Al
// cambiar una regla de las convocatorias, mirar si vale tambien aqui.
//
// No estan `mios` ni `abiertos`: esas dos listas las junta `api/partidos.js`.
import { readBody, toInt } from './_db.js';
import {
  sedeValida, nivelesParaGuardar, nivelQueFalta, sedesParaLaPagina, nivelesParaLaPagina, tiposParaLaPagina, tipoValido,
  DURACIONES, SEDE_LIBRE_MAXIMA, MARGEN_MINUTOS, DIAS_MAXIMOS, POR_DIA,
  instanteDe, creadosHoy, jugadorIncorporable, ladoDe, ladoNormal, puestoQueTomaria
} from './_partidos.js';
import {
  ensureAmistososSchema, partidoQueSePisa, amistososCreadosHoy, crearPartido, tomarPlaza, soltarPlaza,
  partidoVivo, partidoPasado, cancelarPartido, jugadoresDe, ocupadasDe, ocupantesDe, invitadosSueltosEn, enEsperaDe, entrarEnEspera, salirDeEspera,
  incorporables, cambiarDePlaza, apuntadoEn, pasarOrganizacion
} from './_amistosos.js';
import { unAmistoso } from './_amistosos-lista.js';
import {
  avisarApuntado, avisarBaja, avisarCancelado, avisarIncorporados, avisarQuitado, avisarNuevoOrganizador,
  avisarCanceladoVacio, avisarEnEspera, avisarAbierto
} from './_partidos-avisos.js';
import { cambios, avisarPlazaLibre } from './_partidos-editar.js';
import { editarPartido, avisarEdicion } from './_amistosos-editar.js';
import { mudar, respuestaDeMudanza } from './_mudanza.js';
import { estaDeBaja } from './_baja.js';
import { fotoDe } from './_foto.js';
import { enlaceParaInvitados } from './_invitados.js';
import { sellarVencidos } from './_amistosos-cron.js';
import { cabe, horarioDice } from './_horario.js';
import { calendarioDe, servirCalendario } from './_calendario.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^\d{2}:00$/;
const horaEnMadrid = new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const fechaEnMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });

function horaPermitida(fecha, hora, duracion, guardado) {
  if (cabe(fecha, hora, duracion)) return true;
  return Boolean(guardado) && fecha === guardado.fecha && hora === guardado.hora && duracion === guardado.duracion;
}

function error(res, codigo, estado, mensaje) {
  res.status(estado).json({ ok: false, error: codigo, message: mensaje });
  return null;
}

const quienEs = (user) => ({ id: user.player_id, nombre: user.player_name || 'Alguien' });

function exigirFicha(res, user) {
  if (user.player_id) return true;
  error(res, 'no_player', 403, 'Tu cuenta todavía no está enlazada con un jugador.');
  return false;
}

// El formulario de `api/partidos.js`. Un `tipo` de ranking al editar muda el
// partido de tabla (`mudar`, api/_mudanza.js) despues de guardar lo demas.
async function leerFormulario(req, res, guardado = null) {
  const data = await readBody(req);
  const fecha = String(data?.fecha || '').trim();
  const hora = String(data?.hora || '').trim();
  const duracion = toInt(data?.duracion);
  const sede = String(data?.sede || '').trim();
  const sedeLibre = String(data?.sedeLibre || '').trim();
  const niveles = nivelesParaGuardar(data?.niveles);
  if (!FECHA.test(fecha) || !HORA.test(hora)) return error(res, 'bad_date', 400, 'Pon una fecha y una hora en punto.');
  if (!DURACIONES.includes(duracion)) return error(res, 'bad_duration', 400, 'El partido dura una hora o dos.');
  if (!horaPermitida(fecha, hora, duracion, guardado)) {
    return error(res, 'bad_date', 400, `El partido tiene que caber entero en el horario de las pistas: ${horarioDice(fecha)}.`);
  }
  if (!sedeValida(sede)) return error(res, 'bad_venue', 400, 'Elige dónde se juega.');
  if (sede === 'otro' && (sedeLibre.length < 2 || sedeLibre.length > SEDE_LIBRE_MAXIMA || /[<>"'`&]/.test(sedeLibre))) {
    return error(res, 'bad_venue', 400, `Escribe dónde se juega, entre 2 y ${SEDE_LIBRE_MAXIMA} caracteres y sin signos raros.`);
  }
  if (niveles === false) return error(res, 'bad_level', 400, 'Ese nivel no existe.');
  const tipo = data?.tipo == null || data.tipo === '' ? null : String(data.tipo);
  if (tipo !== null && !tipoValido(tipo)) return error(res, 'bad_type', 400, 'Elige si es de ranking o amistoso.');
  return { fecha, hora, duracion, sede, sedeLibre: sede === 'otro' ? sedeLibre : null, niveles, tipo };
}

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

async function uno(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const partido = await unAmistoso(toInt(req.query?.id), user.player_id);
  if (!partido) return error(res, 'not_found', 404, 'Ese partido ya no existe.');
  const propuesto = !partido.admiteCambios || partido.estoyDentro
    ? null : puestoQueTomaria(partido.plazas, await ladoDe(user.player_id));
  const puedoQuitar = partido.admiteCambios && (partido.soyElCreador || user.role === 'admin');
  const puedoApuntar = partido.admiteCambios && (partido.soyElCreador || partido.estoyDentro);
  // Tambien dentro del partido: el mensaje de WhatsApp se compone con el.
  const enlaceInvitados = await enlaceParaInvitados(partido);
  partido.enlaceInvitados = enlaceInvitados;
  partido.calendario = calendarioDe(partido);
  res.status(200).json({ ok: true, yo: user.player_id, yoSoy: user.player_name, yoFoto: await fotoDe(user.player_id), soyAdmin: user.role === 'admin', partido, propuesto, puedoQuitar, puedoApuntar, enlaceInvitados, sedes: sedesParaLaPagina(), niveles: nivelesParaLaPagina(), tipos: tiposParaLaPagina() });
}

// El tope diario cuenta los de ranking y los amistosos juntos: es el mismo
// freno a una cadena de pushes.
async function crear(req, res, user) {
  if (!exigirFicha(res, user) || estaDeBaja(res, user)) return;
  const datos = await leerFormulario(req, res);
  if (!datos) return;
  const empieza = await leerInstante(res, datos.fecha, datos.hora);
  if (!empieza) return;
  if (user.role !== 'admin' && await creadosHoy(user.player_id) + await amistososCreadosHoy(user.player_id) >= POR_DIA) {
    return error(res, 'too_many', 429, 'Has creado varios partidos seguidos. Prueba mañana.');
  }
  const choque = await partidoQueSePisa(user.player_id, empieza, datos.duracion, null);
  if (choque) return error(res, 'overlap', 409, 'Ya estás en otro partido a esa hora.');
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
  const choque = await partidoQueSePisa(user.player_id, partido.empieza_at, partido.duracion_min, partido.id);
  if (choque) return error(res, 'overlap', 409, 'Ya estás en otro partido a esa hora.');
  const falta = await nivelQueFalta(partido, user.player_id);
  if (falta) return error(res, 'bad_level', 403, falta);
  const puesto = await tomarPlaza(partido.id, user.player_id);
  if (puesto === 'full') return error(res, 'full', 409, 'Se ha ocupado la última plaza.');
  if (puesto === 'already_in') return error(res, 'already_in', 409, 'Ya estabas apuntado.');
  await avisarApuntado(partido, quienEs(user), await ocupantesDe(partido.id));
  res.status(200).json({ ok: true, puesto });
}

async function borrarme(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya ha empezado o no existe.');
  await darmeDeBaja(res, partido, user);
}

async function cancelarSiVacio(partido, quedan) {
  if (quedan.length) return false;
  const esperando = await enEsperaDe(partido.id);
  if (!await cancelarPartido(partido.id)) return false;
  await avisarCanceladoVacio(partido, esperando);
  return true;
}

async function darmeDeBaja(res, partido, user) {
  const estaba = await ocupadasDe(partido.id);
  if (!await soltarPlaza(partido.id, user.player_id)) {
    return error(res, 'not_joined', 409, 'No estabas apuntado a ese partido.');
  }
  const quedan = await jugadoresDe(partido.id);
  if (await cancelarSiVacio(partido, quedan)) {
    return res.status(200).json({ ok: true, cancelado: true, nuevoOrganizador: null });
  }
  const nuevo = partido.creador_player_id === user.player_id
    ? await pasarOrganizacion(partido.id, user.player_id, quedan) : null;
  await avisarBaja(partido, quienEs(user), quedan, nuevo, 4 - await ocupadasDe(partido.id));
  if (nuevo) await avisarNuevoOrganizador(partido, nuevo, `${quienEs(user).nombre} se ha borrado`);
  if (estaba === 4) await avisarPlazaLibre(partido, await enEsperaDe(partido.id));
  const organiza = nuevo ? await apuntadoEn(partido.id, nuevo) : null;
  res.status(200).json({ ok: true, nuevoOrganizador: organiza ? organiza.name : null });
}

// Quitar a alguien: quien lo creo y los administradores. Quitarse uno mismo
// es una baja.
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
  const estaba = await ocupadasDe(partido.id);
  if (!await soltarPlaza(partido.id, jugador.id)) {
    return error(res, 'not_joined', 409, `${jugador.name} ya no está en el partido.`);
  }
  const quedan = await jugadoresDe(partido.id);
  if (await cancelarSiVacio(partido, quedan)) {
    await avisarQuitado(partido, quienEs(user), { id: jugador.id, nombre: jugador.name }, quedan);
    return res.status(200).json({ ok: true, cancelado: true });
  }
  const nuevo = jugador.id === partido.creador_player_id
    ? await pasarOrganizacion(partido.id, jugador.id, quedan) : null;
  await avisarQuitado(partido, quienEs(user), { id: jugador.id, nombre: jugador.name }, quedan, nuevo, 4 - await ocupadasDe(partido.id));
  if (nuevo) await avisarNuevoOrganizador(partido, nuevo, `${quienEs(user).nombre} ha quitado a ${jugador.name}`);
  if (estaba === 4) await avisarPlazaLibre(partido, await enEsperaDe(partido.id));
  res.status(200).json({ ok: true });
}

async function moverme(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya ha empezado o no existe.');
  const puesto = toInt(data?.puesto);
  if (!(puesto >= 1 && puesto <= 4)) return error(res, 'bad_request', 400, 'Esa plaza no existe.');
  if (!await apuntadoEn(partido.id, user.player_id)) return error(res, 'not_joined', 409, 'No estás apuntado a ese partido.');
  const r = await cambiarDePlaza(partido.id, user.player_id, puesto);
  if (r === 'ocupada') return error(res, 'taken', 409, 'Esa plaza ya está ocupada.');
  res.status(200).json({ ok: true, puesto });
}

async function puedeApuntarA(partido, playerId) {
  return partido.creador_player_id === playerId || Boolean(await apuntadoEn(partido.id, playerId));
}

const NO_PUEDE_APUNTAR = 'Solo pueden apuntar a otros quien creó el partido y los que ya juegan en él.';

async function incorporarUno(partido, playerId) {
  const jugador = await jugadorIncorporable(playerId);
  if (!jugador) return { fallo: ['not_found', 404, 'Ese jugador no está disponible.'] };
  if (await partidoQueSePisa(jugador.id, partido.empieza_at, partido.duracion_min, partido.id)) {
    return { fallo: ['overlap', 409, `${jugador.name} ya tiene otro partido a esa hora.`] };
  }
  const falta = await nivelQueFalta(partido, jugador.id);
  if (falta) return { fallo: ['bad_level', 403, falta.replace('tu nivel ahora es', `el nivel de ${jugador.name} es`)] };
  const puesto = await tomarPlaza(partido.id, jugador.id);
  if (puesto === 'full') return { fallo: ['full', 409, `Ya no quedaba plaza para ${jugador.name}.`] };
  if (puesto === 'already_in') return { fallo: ['already_in', 409, `${jugador.name} ya estaba apuntado.`] };
  return { jugador, puesto };
}

function idsAIncorporar(data) {
  const crudos = Array.isArray(data?.playerIds) ? data.playerIds : [data?.playerId];
  const ids = [...new Set(crudos.map(toInt).filter((n) => n > 0))];
  return ids.length >= 1 && ids.length <= 4 ? ids : null;
}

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
  await avisarIncorporados(partido, quienEs(user), apuntados, await ocupantesDe(partido.id));
  res.status(200).json({ ok: true, apuntados, fallos: fallos.map((f) => f[2]) });
}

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
  return { elegidos, jugadores, quedan: plazas.filter((p) => !p.playerId && !p.invitadoId).length };
}

async function aQuienApuntar(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const partido = await partidoVivo(toInt(req.query?.id));
  if (!partido) return error(res, 'not_found', 404, 'Ese partido ya no existe.');
  if (!await puedeApuntarA(partido, user.player_id)) return error(res, 'forbidden', 403, NO_PUEDE_APUNTAR);
  const ya = String(req.query?.ya || '').split(',').map(toInt).filter((n) => n > 0).slice(0, 4);
  const { plazas } = await unAmistoso(partido.id, user.player_id);
  res.status(200).json({ ok: true, ...huecosEnCadena(plazas, ya, await incorporables(partido.id)) });
}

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

async function limpiarEspera(partidoId, niveles) {
  for (const id of await enEsperaDe(partidoId)) {
    if (await nivelQueFalta({ niveles }, id)) await salirDeEspera(partidoId, id);
  }
}

function aQuitarValido(aQuitar, user) {
  return Array.isArray(aQuitar) && aQuitar.length <= 4
    && !aQuitar.some((id) => !Number.isInteger(id) || id < 1 || id > 2147483647 || id === user.player_id)
    && new Set(aQuitar).size === aQuitar.length;
}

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
  if (!aQuitarValido(aQuitar, user)) return error(res, 'bad_players', 400, 'Revisa a quién quieres quitar del partido.');
  const fuera = await quienNoEntra(partido, datos.niveles, aQuitar);
  if (fuera) return error(res, 'bad_level', 400, fuera);
  const invitados = datos.tipo === 'ranking' ? await invitadosSueltosEn(partido.id) : [];
  if (invitados.length) return error(res, 'guests', 409, `Con invitados no puede ser de ranking: ${invitados.join(', ')}. Quítalos antes, o déjalo en amistoso.`);
  const edicion = await editarPartido(partido.id, { ...datos, empieza }, user, aQuitar);
  if (!edicion) return error(res, 'not_found', 404, 'Ese partido ya no se puede cambiar.');
  if (edicion.faltan) return error(res, 'not_joined', 409, 'Algún jugador ya no está apuntado. Recarga el partido antes de editarlo.');
  if (edicion.solape) return error(res, 'overlap', 409, 'A esa hora alguno de vosotros ya tiene otro partido.');
  if (!edicion.ahora) return error(res, 'not_found', 404, 'Ese partido ya no se puede cambiar.');
  if (!edicion.ahora.cancelado_at && !mismosNiveles(partido.niveles, datos.niveles)) await limpiarEspera(partido.id, datos.niveles);
  // A ranking: editado aqui, se muda de tabla (`api/_mudanza.js`).
  if (datos.tipo === 'ranking' && !edicion.ahora.cancelado_at) {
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

async function esperarme(req, res, user) {
  if (!exigirFicha(res, user) || estaDeBaja(res, user)) return;
  const data = await readBody(req);
  const partido = await partidoVivo(toInt(data?.id));
  if (!partido) return error(res, 'too_late', 409, 'Ese partido ya no admite gente.');
  const jugadores = await jugadoresDe(partido.id);
  if (jugadores.includes(user.player_id)) return error(res, 'already_in', 409, 'Ya tienes plaza en ese partido.');
  if (await ocupadasDe(partido.id) < 4) return error(res, 'not_full', 409, 'Ya ha quedado una plaza libre: apúntate.');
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

// Del creador o de un administrador; uno ya terminado, tambien de cualquiera
// de sus apuntados, como en los de ranking. Solo avisa si no habia empezado.
async function cancelar(req, res, user) {
  if (!exigirFicha(res, user)) return;
  const data = await readBody(req);
  const vivo = await partidoVivo(toInt(data?.id));
  const partido = vivo || await partidoPasado(toInt(data?.id));
  if (!partido) return error(res, 'not_found', 404, 'Ese partido ya no existe.');
  const jugadores = await jugadoresDe(partido.id);
  const terminado = !vivo && new Date(partido.empieza_at).getTime() + partido.duracion_min * 60000 <= Date.now();
  const apuntadoEnUnoPasado = terminado && jugadores.includes(user.player_id);
  if (partido.creador_player_id !== user.player_id && user.role !== 'admin' && !apuntadoEnUnoPasado) {
    return error(res, 'forbidden', 403, 'Solo pueden cancelarlo quien lo creó y los administradores.');
  }
  const esperando = await enEsperaDe(partido.id);
  if (await cancelarPartido(partido.id, data?.empate === true) && vivo) {
    await avisarCancelado(partido, quienEs(user), jugadores, esperando, await ocupadasDe(partido.id) === 4);
  }
  res.status(200).json({ ok: true });
}

// Las mismas claves que ACCIONES de `api/partidos.js`, sin `mios` ni
// `abiertos`. El metodo lo comprueba alli.
export const ACCIONES_DE_AMISTOSO = {
  uno, calendario: servirCalendario(unAmistoso), crear, apuntarme, 'apuntar-a': apuntarA, 'a-quien-apuntar': aQuienApuntar, borrarme, sacar,
  moverme, editar, esperarme, 'no-esperarme': noEsperarme, cancelar
};

export { ensureAmistososSchema };
