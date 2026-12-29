// La vista `cron_pendientes`: que haria ahora mismo una pasada del cron.
//
// Una fila por cosa pendiente; vacia, no hay nada que hacer. La lee cada cinco
// minutos el servicio `lanzador` de docker-compose.yml para llamar a
// /api/cron-partidos solo cuando hace falta: en Vercel Hobby, llamar 288
// veces al dia para nada se comia la CPU del mes.
//
// Aqui no hay ninguna regla escrita: cada trozo es la MISMA consulta que usa
// quien hace el trabajo, importada de su fichero. Una regla copiada dejaria al
// lanzador callado con un recordatorio por mandar, sin ningun error.
//
// Detalle: ai_context/lanzador_del_cron.md
import { sql } from './_sql.js';
import { vencidosDe } from './_partidos-cron.js';
import { ensureAmistososSchema } from './_amistosos.js';
import { ensureAvisosSchema } from './_avisos.js';
import { ensureLotes, CONVOCATORIAS_YA_JUGADAS } from './_resultados-lote.js';
import { ensureRatingSchema, RATING_VIEJO } from './_rating.js';
import { ensureReservasPistaSchema } from './_reservas-tablas.js';
import { HAY_QUE_REPASAR } from './_reservas-repaso.js';

let listo = null;

const VISTA = `
  SELECT 'avisos_partidos'::text AS tipo, p.id, x.clave
  ${vencidosDe('partidos_previstos', 'partido_avisos')}
  UNION ALL
  SELECT 'avisos_amistosos', p.id, x.clave
  ${vencidosDe('amistosos', 'amistoso_avisos')}
  UNION ALL
  SELECT 'convocatorias', c.id, NULL
  FROM (WITH ${CONVOCATORIAS_YA_JUGADAS} SELECT id FROM parejas) c
  UNION ALL
  SELECT 'reservas', b.id, b.estado FROM reservas_buzon b WHERE ${HAY_QUE_REPASAR}
  UNION ALL
  SELECT 'rating', NULL, NULL WHERE ${RATING_VIEJO}`;

// Supabase publica `public` por su Data API y da SELECT a `anon` y
// `authenticated` sobre todo lo que se crea ahi; una vista, ademas, se salta
// el RLS de sus tablas. Por eso el REVOKE va en el mismo bloque: no hay ni un
// instante en que la vista exista abierta. En local esos roles no existen.
async function crearVista() {
  await ensureAvisosSchema();
  await ensureAmistososSchema();
  await ensureLotes();
  await ensureRatingSchema();
  await ensureReservasPistaSchema();
  await sql.query(`
    DO $vista$
    BEGIN
      PERFORM pg_advisory_xact_lock(104372324::bigint);
      CREATE OR REPLACE VIEW cron_pendientes AS ${VISTA};
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON cron_pendientes FROM anon, authenticated;
      END IF;
    END;
    $vista$`);
}

export function ensurePendientesSchema() {
  if (!listo) listo = crearVista().catch((err) => { listo = null; throw err; });
  return listo;
}
