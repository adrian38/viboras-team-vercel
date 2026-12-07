import { sql } from '@vercel/postgres';

// Las bajas se serializan para que dos borrados del mismo lote no dejen una
// convocatoria apuntando a un resultado que la otra petición acaba de borrar.
export async function instalarBorradoDeResultados() {
  await sql`
    DO $instalar$
    BEGIN
      PERFORM pg_advisory_xact_lock(104372322::bigint);
      IF to_regprocedure('vt_borrar_resultado_v1(integer,text,integer,integer,integer,integer)') IS NULL THEN
        UPDATE partidos_previstos p
        SET match_id = (
          SELECT min(r.match_id) FROM resultados_lote r WHERE r.partido_previsto_id = p.id
        )
        WHERE p.cerrado_at IS NOT NULL AND p.match_id IS NULL;

        UPDATE partidos_previstos SET cerrado_at = NULL
        WHERE cerrado_at IS NOT NULL AND match_id IS NULL;

        CREATE FUNCTION vt_borrar_resultado_v1(
          resultado integer, dia text, p1a integer, p1b integer, p2a integer, p2b integer
        ) RETURNS boolean LANGUAGE plpgsql VOLATILE AS $borrar$
        BEGIN
          PERFORM pg_advisory_xact_lock(104372323::bigint);

          PERFORM 1 FROM matches m WHERE m.id = resultado AND m.date = dia
            AND m.player1a_id IS NOT DISTINCT FROM p1a AND m.player1b_id IS NOT DISTINCT FROM p1b
            AND m.player2a_id IS NOT DISTINCT FROM p2a AND m.player2b_id IS NOT DISTINCT FROM p2b
          FOR UPDATE;
          IF NOT FOUND THEN RETURN false; END IF;

          WITH reemplazos AS (
            SELECT p.id, min(r.match_id) AS match_id
            FROM partidos_previstos p
            LEFT JOIN resultados_lote origen ON origen.match_id = resultado
            LEFT JOIN resultados_lote r ON r.match_id <> resultado AND (
              r.partido_previsto_id = p.id OR (r.partido_previsto_id IS NULL AND r.lote = origen.lote
                AND EXISTS (
                  SELECT 1 FROM matches m WHERE m.id = r.match_id AND m.event_id = 1 AND m.date = dia
                    AND ARRAY[m.player1a_id, m.player1b_id, m.player2a_id, m.player2b_id] @> ARRAY[p1a, p1b, p2a, p2b]
                )
                AND NOT EXISTS (SELECT 1 FROM partidos_previstos otra WHERE otra.match_id = r.match_id)
              )
            )
            WHERE p.match_id = resultado
            GROUP BY p.id
          )
          UPDATE partidos_previstos p
          SET match_id = r.match_id,
              cerrado_at = CASE WHEN r.match_id IS NOT NULL THEN p.cerrado_at END
          FROM reemplazos r WHERE p.id = r.id;

          DELETE FROM matches WHERE id = resultado;
          RETURN FOUND;
        END;
        $borrar$;
      END IF;
    END;
    $instalar$`;
}

export async function borrarResultado(id, fecha, [p1a, p1b, p2a, p2b]) {
  const { rows } = await sql`
    SELECT vt_borrar_resultado_v1(${id}, ${fecha}, ${p1a}, ${p1b}, ${p2a}, ${p2b}) AS borrado`;
  return rows[0].borrado;
}
