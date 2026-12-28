// Los avisos guardados de amistosos, para la campanita y /tablon.
//
// `api/_avisos-prioridad.js` decide si un aviso de partido sigue vigente
// mirando su fila en `partidos_previstos`. Un aviso de amistoso no la tiene
// (su id es de 1.000.000 en adelante), asi que alli se queda sin estado y se
// descarta solo. Aqui se leen esos mismos avisos contra `amistosos` y se
// juzgan con las mismas reglas (`eventoDe`, `estadoDe`, importadas de alli),
// y `api/_avisos.js` junta las dos listas.
//
// `estadoDe` mira el solape en las dos tablas (`otroQueSePisa`): un aviso de
// «queda una plaza» no sale si esa hora ya la tienes en otro partido, sea del
// tipo que sea.
//
// Detalle: ai_context/amistosos.md
import { sql } from './_sql.js';
import { eventoDe, estadoDe } from './_avisos-prioridad.js';
import { PRIMER_ID, ensureAmistososSchema } from './_amistosos.js';

async function filasDe(playerId) {
  const { rows } = await sql`
    SELECT a.id, a.texto, a.enlace, a.created_at, a.visto_at, a.contexto, a.recordatorio_partido_id,
      p.id AS partido_id, enlace.id AS convocatoria_enlazada,
      p.empieza_at, p.duracion_min, 'amistoso' AS tipo, p.sede, p.sede_libre, p.niveles,
      p.cerrado_at, p.cancelado_at,
      EXISTS (
        SELECT 1 FROM amistosos siguiente
        JOIN amistoso_plazas plaza ON plaza.partido_id = siguiente.id
        WHERE plaza.player_id = a.player_id AND siguiente.id <> p.id
          AND siguiente.created_at >= p.cancelado_at
          AND siguiente.empieza_at = p.empieza_at AND siguiente.duracion_min = p.duracion_min
          AND siguiente.sede = p.sede AND siguiente.sede_libre IS NOT DISTINCT FROM p.sede_libre
      ) AS tuvo_relevo,
      (SELECT count(*)::int FROM amistoso_plazas pl WHERE pl.partido_id = p.id) AS plazas,
      EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = a.player_id) AS apuntado,
      EXISTS (SELECT 1 FROM amistoso_espera e WHERE e.partido_id = p.id AND e.player_id = a.player_id) AS espera,
      EXISTS (SELECT 1 FROM amistoso_espera e WHERE e.partido_id = p.id AND e.player_id = (a.contexto->>'esperaId')::int) AS sigue_esperando
    FROM avisos a
    CROSS JOIN LATERAL (SELECT substring(a.enlace FROM '^/partido[?]id=([0-9]+)$')::int AS id) enlace
    JOIN amistosos p ON p.id = COALESCE((a.contexto->>'partidoId')::int, enlace.id)
    WHERE a.player_id = ${playerId} AND a.created_at > now() - interval '30 days'
      AND COALESCE((a.contexto->>'partidoId')::int, enlace.id) >= ${PRIMER_ID}
      AND (a.visto_at IS NULL OR a.contexto IS NOT NULL)
    ORDER BY a.created_at DESC, a.id DESC`;
  return rows;
}

// El mismo recorrido que `avisosGuardados`: un aviso por hecho, y los vistos
// solo si aun piden algo.
export async function avisosDeAmistosos(playerId) {
  await ensureAmistososSchema();
  const filas = await filasDe(playerId);
  const hoy = Date.now();
  const vistosPorHecho = new Set();
  const items = [];
  for (const fila of filas) {
    const evento = eventoDe(fila);
    const hecho = ['plaza', 'completo', 'cambio', 'cancelacion', 'seguido'].includes(evento) ? `${evento}:${fila.partido_id}` : null;
    if (hecho && vistosPorHecho.has(hecho)) continue;
    if (hecho) vistosPorHecho.add(hecho);
    const estado = await estadoDe(fila, evento, hoy, playerId);
    if (!estado) continue;
    const accionVigente = estado.seccion === 'pendientes' ||
      (estado.seccion === 'ahora' && evento !== 'cambio' && evento !== 'cancelacion');
    if (fila.visto_at && !accionVigente) continue;
    items.push({
      tipo: 'aviso', id: fila.id, clave: `aviso:${fila.id}`, cuando: fila.created_at,
      enlace: fila.enlace, texto: fila.texto, seccion: 'otros', orden: 1, ...estado,
      marcarVisto: !accionVigente
    });
  }
  return items;
}
