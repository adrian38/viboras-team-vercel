// Cambiar el tipo de una convocatoria que aun no ha empezado: el partido se
// muda de tabla, de `partidos_previstos` a `amistosos` o al reves.
//
// Lo llama `editar`, en `api/partidos.js` y en `api/_amistosos-api.js`, en dos
// pasos:
//
//   1. La edicion normal en su tabla, con el tipo de antes: horario, sede,
//      niveles, bajas y espera, con sus comprobaciones de siempre.
//   2. `mudar`: una sola sentencia cancela el origen sin avisar, crea el
//      destino con lo que quedo, copia plazas, espera y marcas del cron, se
//      lleva las reservas de pista (si no, parecerian de un partido cancelado),
//      apunta al destino los avisos ya mandados y anota la mudanza.
//
// Los avisos de la edicion salen despues, ya contra el destino, con el «ha
// cambiado» de siempre («ahora es amistoso» o «ahora es de ranking»).
//
// Si el paso 2 no encuentra el origen vivo (lo cancelaron o empezo entre los
// dos pasos) la edicion queda hecha en su tabla y `editar` contesta que no se
// pudo: es un estado valido, solo que sin el cambio de tipo.
//
// Un apuntarse que llegue justo durante el paso 2 puede quedarse en el
// origen cancelado, como ya pasa al cancelar.
//
// El enlace viejo sigue sirviendo: `destinoDe` sigue las mudanzas y `uno`
// contesta `movido` para que la pantalla vaya al nuevo.
//
// Detalle: ai_context/amistosos.md
import { sql } from './_sql.js';
import { cambios, avisarEdicion as avisarEnRanking } from './_partidos-editar.js';
import { avisarEdicion as avisarEnAmistoso } from './_amistosos-editar.js';
import { esAmistoso } from './_amistosos.js';
import { ensureReservasPistaSchema } from './_reservas-tablas.js';

async function aAmistosos(id) {
  const { rows } = await sql`
    WITH origen AS MATERIALIZED (
      UPDATE partidos_previstos SET cancelado_at = now()
      WHERE id = ${id} AND cancelado_at IS NULL AND cerrado_at IS NULL AND empieza_at > now()
      RETURNING *
    ), nuevo AS MATERIALIZED (
      INSERT INTO amistosos (empieza_at, duracion_min, sede, sede_libre, niveles, creador_player_id, created_at)
      SELECT empieza_at, duracion_min, sede, sede_libre, niveles, creador_player_id, created_at FROM origen
      RETURNING *
    ), plazas AS (
      INSERT INTO amistoso_plazas (partido_id, puesto, player_id, apuntado_at)
      SELECT n.id, pl.puesto, pl.player_id, pl.apuntado_at FROM nuevo n, partido_plazas pl WHERE pl.partido_id = ${id}
    ), espera AS (
      INSERT INTO amistoso_espera (partido_id, player_id, apuntado_at)
      SELECT n.id, e.player_id, e.apuntado_at FROM nuevo n, partido_espera e WHERE e.partido_id = ${id}
    ), marcas AS (
      INSERT INTO amistoso_avisos (partido_id, clave, resuelto_at, omitido)
      SELECT n.id, m.clave, m.resuelto_at, m.omitido FROM nuevo n, partido_avisos m WHERE m.partido_id = ${id}
    ), avisos_movidos AS (
      UPDATE avisos a SET recordatorio_partido_id = NULL,
        contexto = a.contexto || jsonb_build_object('partidoId', n.id),
        enlace = CASE WHEN a.enlace = ${'/partido?id=' + id} THEN '/partido?id=' || n.id ELSE a.enlace END
      FROM nuevo n
      WHERE a.contexto ? 'evento'
        AND (a.recordatorio_partido_id = ${id} OR (a.contexto->>'partidoId')::int = ${id})
    ), reservas AS (
      UPDATE reservas_pista r SET partido_id = n.id FROM nuevo n WHERE r.partido_id = ${id}
    ), mudanza AS (
      INSERT INTO amistoso_mudanzas (origen_id, destino_id) SELECT ${id}, n.id FROM nuevo n
    )
    SELECT row_to_json(n) AS fila FROM nuevo n`;
  return rows[0]?.fila || null;
}

async function aRanking(id) {
  const { rows } = await sql`
    WITH origen AS MATERIALIZED (
      UPDATE amistosos SET cancelado_at = now()
      WHERE id = ${id} AND cancelado_at IS NULL AND cerrado_at IS NULL AND empieza_at > now()
        AND NOT EXISTS (SELECT 1 FROM amistoso_plazas g WHERE g.partido_id = ${id} AND g.player_id IS NULL)
      RETURNING *
    ), nuevo AS MATERIALIZED (
      INSERT INTO partidos_previstos (empieza_at, duracion_min, sede, sede_libre, niveles, tipo, creador_player_id, created_at)
      SELECT empieza_at, duracion_min, sede, sede_libre, niveles, 'ranking', creador_player_id, created_at FROM origen
      RETURNING *
    ), plazas AS (
      INSERT INTO partido_plazas (partido_id, puesto, player_id, apuntado_at)
      SELECT n.id, pl.puesto, pl.player_id, pl.apuntado_at FROM nuevo n, amistoso_plazas pl WHERE pl.partido_id = ${id}
    ), espera AS (
      INSERT INTO partido_espera (partido_id, player_id, apuntado_at)
      SELECT n.id, e.player_id, e.apuntado_at FROM nuevo n, amistoso_espera e WHERE e.partido_id = ${id}
    ), marcas AS (
      INSERT INTO partido_avisos (partido_id, clave, resuelto_at, omitido)
      SELECT n.id, m.clave, m.resuelto_at, m.omitido FROM nuevo n, amistoso_avisos m WHERE m.partido_id = ${id}
    ), avisos_movidos AS (
      UPDATE avisos a SET contexto = a.contexto || jsonb_build_object('partidoId', n.id),
        enlace = CASE WHEN a.enlace = ${'/partido?id=' + id} THEN '/partido?id=' || n.id ELSE a.enlace END
      FROM nuevo n
      WHERE a.contexto ? 'evento' AND (a.contexto->>'partidoId')::int = ${id}
    ), reservas AS (
      UPDATE reservas_pista r SET partido_id = n.id FROM nuevo n WHERE r.partido_id = ${id}
    ), mudanza AS (
      INSERT INTO amistoso_mudanzas (origen_id, destino_id) SELECT ${id}, n.id FROM nuevo n
    )
    SELECT row_to_json(n) AS fila FROM nuevo n`;
  return rows[0]?.fila || null;
}

// Paso 2 y los avisos. `edicion` es lo que devolvio `editarPartido` en la
// tabla de origen. Los avisos se dan como si la edicion hubiera sido en el
// destino: `antes` lleva el id nuevo (las marcas, la espera y el enlace ya
// estan alli) y el tipo viejo, para que `cambios` diga el cambio de tipo.
// Null si el origen ya no estaba vivo.
export async function mudar(edicion, quien) {
  await ensureReservasPistaSchema();
  const desdeAmistoso = esAmistoso(edicion.ahora.id);
  const destino = desdeAmistoso ? await aRanking(edicion.ahora.id) : await aAmistosos(edicion.ahora.id);
  if (!destino) return null;
  const movida = {
    ...edicion,
    antes: { ...edicion.antes, id: destino.id, tipo: desdeAmistoso ? 'amistoso' : edicion.antes.tipo },
    ahora: { ...destino, tipo: desdeAmistoso ? 'ranking' : 'amistoso' }
  };
  const avisar = desdeAmistoso ? avisarEnRanking : avisarEnAmistoso;
  await avisar(movida, quien).catch((err) => console.error('Avisos de mudanza', err));
  return movida;
}

export function respuestaDeMudanza(movida) {
  return {
    ok: true,
    cancelado: false,
    id: movida.ahora.id,
    cambios: cambios(movida.antes, movida.ahora),
    quitados: movida.quitados.map((j) => j.nombre)
  };
}

// A donde fue a parar un partido que cambio de tipo, siguiendo la cadena
// (ranking -> amistoso -> ranking deja dos mudanzas). Null si no se movio.
export async function destinoDe(id) {
  let actual = id;
  for (let saltos = 0; saltos < 10; saltos += 1) {
    const { rows } = await sql`SELECT destino_id FROM amistoso_mudanzas WHERE origen_id = ${actual}`;
    if (!rows.length) break;
    actual = rows[0].destino_id;
  }
  return actual === id ? null : actual;
}
