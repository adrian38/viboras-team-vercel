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
