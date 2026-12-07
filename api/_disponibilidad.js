import { sql } from '@vercel/postgres';

let lista;

function prepararGuardado() {
  if (!lista) lista = instalarGuardado().catch((err) => { lista = null; throw err; });
  return lista;
}

async function instalarGuardado() {
  await sql`
    DO $instalar$
    BEGIN
      PERFORM pg_advisory_xact_lock(104372321::bigint);
      IF to_regprocedure('vt_guardar_disponibilidad_v1(integer,text,text[])') IS NULL THEN
        CREATE FUNCTION vt_guardar_disponibilidad_v1(jugador integer, dia text, horas text[])
        RETURNS void LANGUAGE plpgsql VOLATILE AS $guardar$
        BEGIN
          PERFORM pg_advisory_xact_lock(jugador, dia::date - DATE '2000-01-01');
          DELETE FROM availability
          WHERE player_id = jugador AND date = dia AND NOT (hour = ANY(horas));

          INSERT INTO availability (player_id, date, hour)
          SELECT jugador, dia, hora FROM unnest(horas) AS nuevas(hora)
          ON CONFLICT (player_id, date, hour) DO NOTHING;
        END;
        $guardar$;
      END IF;
    END;
    $instalar$`;
}

// Las horas que se pueden marcar en /day: de 7:00 a 23:00, en punto, las
// mismas que ofrecen /partido-nuevo y /apocalipsis-nuevo para empezar un
// partido (las pistas se reservan asi). Hasta el 2026-12-07 eran de 9:00 a
// 21:00 y nadie podia decir que jugaba a una hora a la que si se podia
// convocar. Se guardan sin cero delante («7:00»), como siempre; front/
// pantallas/day/day.js pinta la misma lista.
export const HORAS_DE_DISPONIBILIDAD = Array.from({ length: 17 }, (_, i) => `${i + 7}:00`);

// Hoy en el calendario del grupo, AAAA-MM-DD. En Vercel el reloj va en UTC, y
// `new Date().getDate()` daba todavia el dia de ayer entre las 00:00 y la
// 01:00 (las 02:00 en verano) de Madrid.
export function hoyEnMadrid() {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' });
}

// Las dos escrituras ven lo que dejó el guardado anterior después de esperar
// el bloqueo del jugador y el día. Una CTE habría fijado la instantánea antes.
export async function guardarDisponibilidad(jugador, dia, horas) {
  await prepararGuardado();
  await sql`SELECT vt_guardar_disponibilidad_v1(${jugador}::int, ${dia}::text, ${horas}::text[])`;
}
