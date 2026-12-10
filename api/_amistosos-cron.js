// Los recordatorios de un amistoso: los mismos seis instantes y los mismos
// textos que los de ranking (`api/_partidos-cron.js`, de donde se importan),
// sobre las tablas de amistosos. Lo llama `api/cron-partidos.js` en la misma
// pasada.
//
// Tres diferencias; las dos primeras, por no tocar lo de ranking:
// - El aviso guardado lleva el partido en `contexto.partidoId` y no en
//   `avisos.recordatorio_partido_id`, que es una clave ajena a
//   `partidos_previstos`.
// - El push no lleva `recordatorioPartidoId`: `api/_push.js` lo comprueba
//   contra `partidos_previstos` y no lo mandaria. Sale como un aviso normal,
//   y por eso se le pone aqui la misma caducidad que alli: cinco minutos
//   (`venceEn`), para que un «En 2 horas» no llegue con el partido empezado.
// - `resultado` dice «apuntad cómo quedó», que en un amistoso puede ser a
//   medias o sin marcador (fase 4), lleva al partido y no a /partidos, y
//   exige las cuatro plazas ocupadas, cuente o no un invitado.
//
// Detalle: ai_context/amistosos.md y ai_context/recordatorios_y_cron.md
import { sql } from './_sql.js';
import { ensureAvisosSchema } from './_avisos.js';
import { pushAJugadores } from './_push.js';
import { INSTANTES, VENTANA_HORAS, textoDe, pushDeRecordatorio, enlaceDe } from './_partidos-cron.js';
import { partidoDice } from './_partidos-avisos.js';
import { ocupadasDe } from './_amistosos.js';

// Al crear o mover un amistoso, los avisos cuyo instante ya paso nacen
// omitidos, como los de ranking.
export async function sellarVencidos(partidoId) {
  await sql.query(`
    INSERT INTO amistoso_avisos (partido_id, clave, omitido)
    SELECT p.id, x.clave, TRUE
    FROM amistosos p ${INSTANTES}
    WHERE p.id = $1 AND x.cuando IS NOT NULL AND x.cuando <= now()
    ON CONFLICT DO NOTHING`, [partidoId]);
}

async function vencidos() {
  const { rows } = await sql.query(`
    SELECT p.id, p.empieza_at, p.duracion_min, p.sede, p.sede_libre, x.clave, x.cuando
    FROM amistosos p ${INSTANTES}
    WHERE p.cancelado_at IS NULL AND p.cerrado_at IS NULL
      AND x.cuando IS NOT NULL
      AND x.cuando <= now() AND x.cuando > now() - interval '${VENTANA_HORAS} hours'
      AND (CASE WHEN x.clave = 'resultado' THEN p.empieza_at < now() ELSE p.empieza_at > now() END)
      AND NOT EXISTS (SELECT 1 FROM amistoso_avisos a WHERE a.partido_id = p.id AND a.clave = x.clave)
    ORDER BY p.id, x.cuando`);
  return rows;
}

// Marcar es el candado: cero filas, otra pasada se adelanto.
async function marcar(partidoId, clave, omitido) {
  const { rows } = await sql`
    INSERT INTO amistoso_avisos (partido_id, clave, omitido)
    SELECT p.id, ${clave}, ${omitido} FROM amistosos p
    WHERE p.id = ${partidoId} AND p.cancelado_at IS NULL AND p.cerrado_at IS NULL
    ON CONFLICT DO NOTHING
    RETURNING partido_id`;
  return rows.length > 0;
}

// El amistoso se comprueba al insertar: pudo cancelarse despues de leerlo.
async function crearRecordatorio(partidoId, texto, enlace, evento, push) {
  await ensureAvisosSchema();
  const { rows } = await sql`
    WITH vigente AS (
      SELECT id FROM amistosos
      WHERE id = ${partidoId} AND cancelado_at IS NULL AND cerrado_at IS NULL
      FOR SHARE
    )
    INSERT INTO avisos (player_id, texto, enlace, contexto)
    SELECT DISTINCT pl.player_id, ${texto}, ${enlace}, ${JSON.stringify({ evento, partidoId })}::jsonb
    FROM vigente v JOIN amistoso_plazas pl ON pl.partido_id = v.id AND pl.player_id IS NOT NULL
    RETURNING player_id`;
  if (!rows.length) return false;
  await pushAJugadores(rows.map((r) => r.player_id), { texto, enlace, evento, ...push });
  return true;
}

const CINCO_MINUTOS = 5 * 60 * 1000;

async function recordarResultado(fila) {
  if (await ocupadasDe(fila.id) < 4) return false;
  const dice = partidoDice(fila);
  return crearRecordatorio(fila.id, `¿Qué tal ayer? Apuntad cómo quedó el amistoso del ${dice}: el marcador, aunque quedara a medias, o que se jugó sin él.`,
    `/partido?id=${fila.id}`, 'resultado', { texto: `Amistoso del ${dice}.` });
}

async function mandar(fila) {
  if (!await marcar(fila.id, fila.clave, false)) return false;
  if (fila.clave === 'resultado') return recordarResultado(fila);
  const push = pushDeRecordatorio(fila);
  push.venceEn = Math.min(push.venceEn ?? Infinity, Date.now() + CINCO_MINUTOS);
  return crearRecordatorio(fila.id, textoDe(fila.clave, fila), enlaceDe(fila.clave, fila.id), fila.clave, push);
}

// Una pasada: si a un amistoso le vencen dos a la vez, sale solo el mas
// tardio y los otros se marcan omitidos, como en los de ranking.
export async function pasada() {
  const filas = await vencidos();
  const porPartido = new Map();
  for (const f of filas) {
    const previo = porPartido.get(f.id);
    if (!previo || new Date(f.cuando) > new Date(previo.cuando)) porPartido.set(f.id, f);
  }
  let mandados = 0;
  let omitidos = 0;
  for (const f of filas) {
    const elegido = porPartido.get(f.id);
    if (f.clave === elegido.clave) {
      if (await mandar(f)) mandados += 1; else omitidos += 1;
    } else if (await marcar(f.id, f.clave, true)) {
      omitidos += 1;
    }
  }
  return { mirados: filas.length, mandados, omitidos };
}
