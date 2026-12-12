// El horario de las pistas: cuando se puede jugar.
//
// De lunes a sabado de 8:00 a 21:00 y el domingo de 9:00 a 19:00 (Adrian,
// 2026-12-07; el domingo, corregido el 2026-12-12: la ultima reserva es la de
// las 18:00, que se juega hasta las 19:00). Es la hora de USO: un partido tiene
// que caber entero dentro, asi que uno de dos horas un martes empieza como muy
// tarde a las 19:00. Hasta el 2026-12-07 cada pantalla tenia su rango (/day
// de 9:00 a 21:00, crear partido y Apocalipsis de 7:00 a 23:00) y ninguno
// miraba el domingo.
//
// La misma regla esta en front/comun/vt-horario.js para las paginas, que son
// estaticas: si cambia aqui, cambia alli. Detalle: ai_context/horario_de_pistas.md

const HORARIO = { diario: [8, 21], domingo: [9, 19] };

// Acepta AAAA-MM-DD (partidos, /day) y DD/MM/AAAA (Apocalipsis).
function diaDeLaSemana(fecha) {
  const t = String(fecha || '');
  const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t) || /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (!p) return null;
  const [a, m, d] = p[1].length === 4 ? [p[1], p[2], p[3]] : [p[3], p[2], p[1]];
  return new Date(Date.UTC(Number(a), Number(m) - 1, Number(d))).getUTCDay();
}

// { abre, cierra } en minutos desde las 0:00, o null si la fecha no vale.
export function horarioDelDia(fecha) {
  const dia = diaDeLaSemana(fecha);
  if (dia === null) return null;
  const [abre, cierra] = dia === 0 ? HORARIO.domingo : HORARIO.diario;
  return { abre: abre * 60, cierra: cierra * 60, domingo: dia === 0 };
}

export const minutosDe = (hhmm) => {
  const p = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  return p ? Number(p[1]) * 60 + Number(p[2]) : null;
};

const comoHora = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

// Si de `inicio` (HH:MM) a `inicio + duracion` minutos esta dentro del horario.
export function cabe(fecha, inicio, duracion) {
  const h = horarioDelDia(fecha);
  const ini = minutosDe(inicio);
  return Boolean(h) && ini !== null && ini >= h.abre && ini + duracion <= h.cierra;
}

// Las franjas de una hora que se pueden marcar en /day, como se guardan en
// `availability.hour` («8:00», sin cero delante): la de las 20:00 es la ultima
// de un martes, porque se juega de 20:00 a 21:00.
export function franjasDelDia(fecha) {
  const h = horarioDelDia(fecha);
  if (!h) return [];
  const franjas = [];
  for (let m = h.abre; m + 60 <= h.cierra; m += 60) franjas.push(comoHora(m));
  return franjas;
}

// «el domingo, de 9:00 a 19:00» o «de lunes a sábado, de 8:00 a 21:00», para
// los mensajes.
export function horarioDice(fecha) {
  const h = horarioDelDia(fecha);
  if (!h) return '';
  return `${h.domingo ? 'el domingo' : 'de lunes a sábado'}, de ${comoHora(h.abre)} a ${comoHora(h.cierra)}`;
}
