// «Añadir al calendario» de /partido y /partidos: el evento de un partido
// completo, para quien lo juega.
//
// Dos salidas y un solo evento. En Android y en el ordenador, Google Calendar
// con el formulario relleno; en iPhone, un .ics que abre su calendario. Las
// dos las compone este fichero para que digan lo mismo; la pantalla solo
// elige cual (front/comun/vt-calendario.js).
//
// El evento no lleva los nombres: es una copia que no se actualiza, y si
// alguien se borra el calendario seguiria diciendo que juega. Lleva el enlace.
//
// Detalle: ai_context/anadir_al_calendario.md
import { toInt } from './_db.js';
import { urlDeLaApp } from './_correo.js';

// 20261205T180000Z. En UTC: asi no hace falta describir la zona horaria.
const enUtc = (fecha) => `${new Date(fecha).toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;

function eventoDe(partido) {
  const enlace = `${urlDeLaApp()}/partido?id=${partido.id}`;
  return {
    titulo: `Pádel en ${partido.sedeNombre}`,
    empieza: enUtc(partido.empieza),
    termina: enUtc(new Date(partido.empieza).getTime() + partido.duracion * 60000),
    sitio: partido.sedeNombre,
    enlace,
    detalle: `Quién juega y si ha cambiado algo: ${enlace}`
  };
}

function urlDeGoogle(evento) {
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE',
    text: evento.titulo,
    dates: `${evento.empieza}/${evento.termina}`,
    details: evento.detalle,
    location: evento.sitio
  })}`;
}

const sePuedeGuardar = (partido) => partido.estoyDentro && partido.libres === 0 && partido.admiteCambios;

// Lo que viaja en `uno` y en `mios`. Null si no juego, si faltan plazas o si ya
// empezo.
export function calendarioDe(partido) {
  if (!sePuedeGuardar(partido)) return null;
  return { google: urlDeGoogle(eventoDe(partido)), ics: `/api/partidos?action=calendario&id=${partido.id}` };
}

const escapar = (texto) => String(texto).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

// Una linea del .ics no pasa de 75 bytes: el resto sigue en la siguiente, que
// empieza por un espacio (RFC 5545, 3.1). Se corta por caracteres y no por
// bytes para no partir una tilde.
function doblar(linea) {
  const trozos = [];
  let actual = '';
  for (const letra of linea) {
    if (Buffer.byteLength(actual + letra) > 74) { trozos.push(actual); actual = ''; }
    actual += letra;
  }
  return [...trozos, actual].join('\r\n ');
}

function ficheroIcs(partido) {
  const evento = eventoDe(partido);
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Viboras Team//Partidos//ES', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:partido-${partido.id}@viboras-team`,
    `DTSTAMP:${enUtc(Date.now())}`,
    `DTSTART:${evento.empieza}`,
    `DTEND:${evento.termina}`,
    `SUMMARY:${escapar(evento.titulo)}`,
    `LOCATION:${escapar(evento.sitio)}`,
    `DESCRIPTION:${escapar(evento.detalle)}`,
    `URL:${evento.enlace}`,
    'END:VEVENT', 'END:VCALENDAR', ''
  ].map(doblar).join('\r\n');
}

// La accion `calendario`, igual para ranking y amistosos: cada API pasa su
// lectura (`unPartido` o `unAmistoso`).
export function servirCalendario(leer) {
  return async (req, res, user) => {
    const partido = user.player_id ? await leer(toInt(req.query?.id), user.player_id) : null;
    if (!partido || !sePuedeGuardar(partido)) {
      res.status(404).json({ ok: false, error: 'not_found', message: 'Ese partido no se puede añadir al calendario.' });
      return;
    }
    res.setHeader('content-type', 'text/calendar; charset=utf-8');
    res.setHeader('content-disposition', `inline; filename="partido-${partido.id}.ics"`);
    res.status(200).send(ficheroIcs(partido));
  };
}
