// Los avisos de un partido previsto: quien se apunta, quien se borra, cuando
// se llena y cuando se cancela.
//
// Todos salen por crearAviso (api/_avisos.js), que es la unica puerta de la
// campanita y manda el push en la misma llamada. Aqui no se inserta en
// `avisos` ni se llama a `pushAJugadores` por separado.
//
// Los destinatarios se calculan SIEMPRE despues de que la plaza se haya
// tomado o liberado, leyendolos de la base: asi la cuenta de plazas libres
// que lleva el texto es la de verdad y no la de antes del cambio.
//
// Detalle: ai_context/partidos_previstos.md
import { crearAviso, avisadosDe } from './_avisos.js';
import { nombreDeSede } from './_partidos.js';
import { avisarSeguidores } from './_seguir.js';

// «sáb, 5 dic, 19:00-21:00». En hora peninsular y no en la del servidor, que
// en Vercel es UTC: en verano se iria una hora.
export function cuandoDice(fila) {
  const empieza = new Date(fila.empieza_at);
  const termina = new Date(empieza.getTime() + fila.duracion_min * 60000);
  const opciones = { timeZone: 'Europe/Madrid' };
  const fecha = empieza.toLocaleDateString('es-ES', { ...opciones, weekday: 'short', day: 'numeric', month: 'short' });
  const hora = (d) => d.toLocaleTimeString('es-ES', { ...opciones, hour: '2-digit', minute: '2-digit' });
  return `${fecha}, ${hora(empieza)}-${hora(termina)}`;
}

// «jue 5 dic, 19:00-21:00 en San Inazio», que es como se nombra un partido en
// todos los avisos. Una sola forma, para que no haya dos maneras de decirlo.
export function partidoDice(fila) {
  return `${cuandoDice(fila)} en ${nombreDeSede(fila)}`;
}

function plazasDice(libres) {
  if (libres <= 0) return 'Ya sois cuatro.';
  return libres === 1 ? 'Queda 1 plaza.' : `Quedan ${libres} plazas.`;
}

// Completo ya se puede guardar en el calendario (ai_context/anadir_al_calendario.md).
// Se dice que hay que abrirlo porque el boton esta en /partido, no en el aviso.
const AL_CALENDARIO = 'Si quieres, ábrelo y añádelo a tu calendario.';

const enlaceDe = (id) => `/partido?id=${id}`;

// A quien acaba de llenar el partido, apuntandose o apuntando a otros. Lo hizo
// el, pero es quien se quedaba sin saber que ya puede guardarlo en su
// calendario (Adrian, 2026-12-28). No le dice quien entro: eso ya lo sabe.
async function avisarAQuienCompleta(fila, quien) {
  const texto = `¡Partido completo! ${partidoDice(fila)}. Ya sois cuatro. ${AL_CALENDARIO}`;
  await crearAviso([quien.id], texto, enlaceDe(fila.id), { contexto: { evento: 'completo', partidoId: fila.id } });
}

// Se acaba de abrir un partido: lo saben quienes siguen a quien lo abre y
// pueden entrar. Al resto del grupo no se le avisa.
export async function avisarAbierto(fila, quien) {
  await avisarSeguidores(fila, [quien], [quien.id],
    ([nombre]) => `${nombre} ha abierto un partido para el ${partidoDice(fila)}.`);
}

// Alguien ocupa una plaza. Si con ella se llena, sale el aviso de completo y
// no ademas el de «se ha apuntado»: un solo push por hecho.
//
// El de completo dice quien ha entrado, que es lo que pidio el grupo: sin el
// nombre habia que abrir el partido para saber quien era el cuarto. A quien
// acaba de entrar le llega el suyo (`avisarAQuienCompleta`). Si aun quedan
// plazas no le llega nada: lo acaba de hacer el.
export async function avisarApuntado(fila, quien, jugadores) {
  const libres = 4 - jugadores.length;
  const otros = jugadores.filter((id) => id !== quien.id);
  if (libres <= 0) {
    const texto = `¡Partido completo! ${partidoDice(fila)}. Se ha apuntado ${quien.nombre}, ya sois cuatro. ${AL_CALENDARIO}`;
    await crearAviso(otros, texto, enlaceDe(fila.id), { contexto: { evento: 'completo', partidoId: fila.id } });
    await avisarAQuienCompleta(fila, quien);
    return;
  }
  const texto = `${quien.nombre} se ha apuntado al partido del ${partidoDice(fila)}. ${plazasDice(libres)}`;
  await crearAviso(otros, texto, enlaceDe(fila.id));
  await avisarSeguidores(fila, [quien], jugadores,
    ([nombre]) => `${nombre} se ha apuntado al partido del ${partidoDice(fila)}.`);
}

// Quien lo creo, o uno que ya juega, incorpora a alguien. Dos avisos distintos a proposito: al
// incorporado se le dice que le han apuntado —que es lo que le ha pasado, y
// no se ha enterado por su cuenta— y a los demas, quien ha entrado. Uno solo
// con el texto de «se ha apuntado» seria falso para el incorporado, que no
// se apunto.
//
// Desde el 2026-11-30 pueden ser varios de una vez. Cada incorporado recibe
// su «te ha apuntado»; los demas, UN aviso con todos los nombres («ha
// apuntado a Oti y a Dani»), no uno por persona. El cierre (plazas que
// quedan) es el del partido despues de entrar todos.
//
// Si con ellos se llena, el push se titula «Partido completo» y quien los
// apunto recibe el suyo, si juega: el organizador puede no tener plaza. El
// evento va solo en el push y no en el `contexto`: guardado como `completo`,
// la campanita lo quitaria en cuanto uno se borrase, y el «te ha apuntado»
// tiene que seguir ahi.
export async function avisarIncorporados(fila, quien, aQuienes, jugadores) {
  if (!aQuienes.length) return;
  const libres = 4 - jugadores.length;
  const completo = libres <= 0;
  const push = completo ? { evento: 'completo' } : {};
  const cierre = completo ? `El partido está completo. ${AL_CALENDARIO}` : plazasDice(libres);
  const dice = partidoDice(fila);
  await crearAviso(aQuienes.map((a) => a.id), `${quien.nombre} te ha apuntado al partido del ${dice}. ${cierre}`, enlaceDe(fila.id), push);
  const nuevos = new Set(aQuienes.map((a) => a.id));
  const otros = jugadores.filter((id) => id !== quien.id && !nuevos.has(id));
  const texto = `${quien.nombre} ha apuntado ${conA(aQuienes.map((a) => a.nombre))} al partido del ${dice}. ${cierre}`;
  await crearAviso(otros, texto, enlaceDe(fila.id), push);
  if (completo && jugadores.includes(quien.id)) await avisarAQuienCompleta(fila, quien);
  // «Juega» y no «se ha apuntado»: le han apuntado.
  if (!completo) await avisarSeguidores(fila, aQuienes, [...jugadores, quien.id],
    (nombres) => `${conY(nombres)} ${nombres.length > 1 ? 'juegan' : 'juega'} el partido del ${dice}.`);
}

// «a Oti», «a Oti y a Dani», «a Oti, a Dani y a Alvaro».
function conA(nombres) {
  return conY(nombres.map((n) => `a ${n}`));
}

function conY(textos) {
  return textos.length < 2 ? textos[0] : `${textos.slice(0, -1).join(', ')} y ${textos[textos.length - 1]}`;
}

// El organizador se ha borrado, o un administrador le ha quitado, y la
// organizacion ha pasado a otro (`pasarOrganizacion`). A el, un aviso que lo
// dice todo junto, en vez de ese y el de «se ha borrado» o «ha quitado».
// `porQue` es la frase de lo que paso: «Adrián C se ha borrado».
export async function avisarNuevoOrganizador(fila, nuevoId, porQue) {
  const texto = `Ahora eres el organizador del partido del ${partidoDice(fila)}: ${porQue}.`;
  await crearAviso([nuevoId], texto, enlaceDe(fila.id));
}

// Alguien suelta su plaza: lo saben los que quedan. Si no queda nadie no hay
// a quien avisar, y crearAviso con la lista vacia no hace nada.
// `excepto` es a quien no avisar porque recibe otro aviso (el nuevo
// organizador). Las plazas se cuentan con todos: un amistoso pasa `libres`,
// que un invitado ocupa la suya y no esta en `jugadores`.
export async function avisarBaja(fila, quien, jugadores, excepto = null, libres = 4 - jugadores.length) {
  const texto = `${quien.nombre} se ha borrado del partido del ${partidoDice(fila)}. ${plazasDice(libres)}`;
  await crearAviso(jugadores.filter((id) => id !== excepto), texto, enlaceDe(fila.id));
}

// Quien creo el partido, o un administrador, quita a alguien. Dos avisos
// distintos, como al incorporar: al quitado se le dice que le han quitado
// —no se ha borrado el, y tiene que enterarse de que ya no juega— y a los que
// quedan, a quien. Menos a quien lo ha hecho, que ya lo sabe. `libres`, como
// en `avisarBaja`.
export async function avisarQuitado(fila, quien, aQuien, quedan, excepto = null, libres = 4 - quedan.length) {
  await crearAviso([aQuien.id], `${quien.nombre} te ha quitado del partido del ${partidoDice(fila)}.`, enlaceDe(fila.id));
  const otros = quedan.filter((id) => id !== quien.id && id !== excepto);
  const texto = `${quien.nombre} ha quitado a ${aQuien.nombre} del partido del ${partidoDice(fila)}. ${plazasDice(libres)}`;
  await crearAviso(otros, texto, enlaceDe(fila.id));
}

// Un administrador le ha dado de baja y deja la plaza (api/_baja.js). Ni se ha
// borrado el ni hay que contar el motivo al grupo: solo que ya no juega.
export async function avisarSalidaPorBaja(fila, nombre, quedan, libres, excepto = null) {
  const texto = `${nombre} ya no juega el partido del ${partidoDice(fila)}. ${plazasDice(libres)}`;
  await crearAviso(quedan.filter((id) => id !== excepto), texto, enlaceDe(fila.id));
}

// Se cancela el partido entero. Lo saben los apuntados que quedan y tambien
// quienes esperaban una plaza, que si no se quedarian esperando algo que ya
// no va a pasar. Menos quien lo cancela.
// Se ha quedado sin nadie y se ha cancelado solo (`cancelarSiVacio` en
// api/partidos.js). Solo hay a quien avisar si alguien esperaba plaza, y no se
// dice «X ha cancelado»: nadie lo cancelo.
export async function avisarCanceladoVacio(fila, enEspera) {
  const texto = `El partido del ${partidoDice(fila)} se ha cancelado: no queda nadie apuntado.`;
  await crearAviso(enEspera, texto, enlaceDe(fila.id), contextoCancelacion(fila));
}

// Si estaba completo, los que jugaban pudieron guardarlo en su calendario, que
// no se entera solo. Los que esperaban plaza no: a ellos no se les dice.
export async function avisarCancelado(fila, quien, jugadores, enEspera, completo = jugadores.length === 4) {
  const texto = `${quien.nombre} ha cancelado el partido del ${partidoDice(fila)}.`;
  const jugaban = jugadores.filter((id) => id !== quien.id);
  const esperaban = enEspera.filter((id) => id !== quien.id && !jugaban.includes(id));
  await crearAviso(jugaban, completo ? `${texto} Si lo guardaste en tu calendario, bórralo.` : texto,
    enlaceDe(fila.id), contextoCancelacion(fila));
  await crearAviso(esperaban, texto, enlaceDe(fila.id), contextoCancelacion(fila));
}

// Alguien entra en la lista de espera: lo saben los que juegan, para que nadie
// se sienta obligado a ir si le surge algo (Adrian, 2026-12-28). Una vez por
// persona que espera: salir y volver a entrar no manda otro.
export async function avisarEnEspera(fila, quien, jugadores) {
  const contexto = { evento: 'espera', partidoId: fila.id, esperaId: quien.id };
  const yaLoSaben = await avisadosDe(contexto);
  const texto = `${quien.nombre} está en lista de espera para el partido del ${partidoDice(fila)}. Si no puedes ir, bórrate sin problema: le avisaremos de que queda plaza.`;
  await crearAviso(jugadores.filter((id) => !yaLoSaben.includes(id)), texto, enlaceDe(fila.id),
    { contexto, venceEn: +new Date(fila.empieza_at) });
}

function contextoCancelacion(fila) {
  return {
    partidoCanceladoId: fila.id, venceEn: +new Date(fila.empieza_at), contexto: { evento: 'cancelacion', partidoId: fila.id }
  };
}
