import { getPlayerId, toInt } from './_db.js';

const fechaMadrid = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' });

// Una fecha DD/MM/AAAA que exista: el 31/02/2026 no. Es el formato de todas
// las filas de `matches`; las paginas lo convierten antes de enviar.
export function fechaValida(texto) {
  const p = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (!p) return false;
  const d = new Date(Date.UTC(Number(p[3]), Number(p[2]) - 1, Number(p[1])));
  return d.getUTCDate() === Number(p[1]) && d.getUTCMonth() === Number(p[2]) - 1;
}

// Lo que el marcador no mira (desde el 2026-10-17). Los jugadores tienen que
// existir: antes un nombre mal escrito creaba una ficha nueva. Las fichas
// se crean al aprobar un alta o desde el panel de administración.
export function problemaDelPartido(m) {
  if (!fechaValida(m.date)) return 'La fecha no vale. Tiene que ser DD/MM/AAAA.';
  if (m.date.split('/').reverse().join('-') > fechaMadrid.format(new Date())) return 'La fecha del resultado no puede ser futura.';
  const ids = [m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id];
  if (ids.some((id) => !id)) return 'Algún jugador no está en la lista. Revisa cómo está escrito.';
  if (new Set(ids).size !== 4) return 'Un jugador no puede estar dos veces en el mismo partido.';
  return null;
}

// Un resultado nuevo lo sube uno de sus cuatro jugadores o un administrador
// (Adrian, 2026-12-07). Hasta entonces bastaba con tener sesion: cualquiera
// metia un partido de otros cuatro, que les movia el rating. Es la misma
// regla que ya tenian editar y borrar. Devuelve el texto del rechazo o null.
export function noJuegaEn(user, m) {
  if (user.role === 'admin') return null;
  if (user.player_id && [m.p1a_id, m.p1b_id, m.p2a_id, m.p2b_id].includes(user.player_id)) return null;
  return 'Solo puedes subir partidos en los que juegas. Si no jugaste, que lo suba uno de los cuatro o un administrador.';
}

// El cuerpo de la peticion convertido en la fila que se va a guardar. Los
// nombres se cambian por ids aqui y no mas adelante: un nombre que no esta
// en `players` sale como null y lo caza `problemaDelPartido`, que es quien
// decide si el partido vale.
export async function partidoDelCuerpo(data) {
  return {
    date: String(data.date || '').trim(),
    format: (String(data.format || '').trim().toLowerCase() === 'bo3_stb') ? 'bo3_stb' : 'bo3_regular',
    p1a_id: await getPlayerId(data.p1a),
    p1b_id: await getPlayerId(data.p1b),
    p2a_id: await getPlayerId(data.p2a),
    p2b_id: await getPlayerId(data.p2b),
    s11: toInt(data.s11), s21: toInt(data.s21),
    s12: toInt(data.s12), s22: toInt(data.s22),
    s13: toInt(data.s13), s23: toInt(data.s23)
  };
}
