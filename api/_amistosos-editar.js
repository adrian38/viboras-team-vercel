// Editar un amistoso: la misma sentencia que `editarPartido` de
// `api/_partidos-editar.js`, sobre las tablas de amistosos. Los textos de
// los avisos y la lista de cambios no dependen de la tabla y se importan de
// alli, para que un amistoso y uno de ranking digan lo mismo.
//
// El tipo no se cambia aqui: un amistoso que pasa a ranking se muda de tabla
// (`api/_mudanza.js`, fase 2 de ai_context/amistosos.md) despues de guardar
// lo demas aqui.
import { sql } from './_sql.js';
import { crearAviso } from './_avisos.js';
import { enEsperaDe } from './_amistosos.js';
import { avisarCanceladoVacio, avisarNuevoOrganizador, avisarQuitado, partidoDice } from './_partidos-avisos.js';
import { cambios, avisarPlazaLibre } from './_partidos-editar.js';
import { sellarVencidos } from './_amistosos-cron.js';

// El solape se mira contra los otros amistosos y contra los de ranking.
export async function editarPartido(id, datos, user, aQuitar) {
  const { empieza, duracion, sede, sedeLibre, niveles } = datos;
  const { rows } = await sql`
    WITH antes AS MATERIALIZED (
      SELECT * FROM amistosos
      WHERE id = ${id} AND cancelado_at IS NULL AND cerrado_at IS NULL AND empieza_at > now()
        AND (creador_player_id = ${user.player_id} OR ${user.role === 'admin'})
      FOR UPDATE
    ), plazas AS MATERIALIZED (
      SELECT pl.player_id, pl.puesto FROM amistoso_plazas pl JOIN antes a ON a.id = pl.partido_id
      FOR UPDATE OF pl
    ), quedan AS (
      SELECT player_id FROM plazas WHERE player_id IS NOT NULL AND NOT (player_id = ANY(${aQuitar}::int[]))
    ), revision AS (
      SELECT a.*,
        (SELECT count(*) FROM plazas WHERE player_id = ANY(${aQuitar}::int[]))
          <> cardinality(${aQuitar}::int[]) AS faltan,
        ${aQuitar.length} > 0 AND NOT EXISTS (SELECT 1 FROM quedan) AS vacio,
        (EXISTS (
          SELECT 1 FROM quedan q JOIN amistoso_plazas pl ON pl.player_id = q.player_id
          JOIN amistosos otro ON otro.id = pl.partido_id
          WHERE otro.id <> a.id AND otro.cancelado_at IS NULL AND otro.cerrado_at IS NULL
            AND otro.empieza_at < ${empieza}::timestamptz + ${duracion}::int * interval '1 minute'
            AND otro.empieza_at + otro.duracion_min * interval '1 minute' > ${empieza}::timestamptz
        ) OR EXISTS (
          SELECT 1 FROM quedan q JOIN partido_plazas pl ON pl.player_id = q.player_id
          JOIN partidos_previstos otro ON otro.id = pl.partido_id
          WHERE otro.cancelado_at IS NULL AND otro.cerrado_at IS NULL
            AND otro.empieza_at < ${empieza}::timestamptz + ${duracion}::int * interval '1 minute'
            AND otro.empieza_at + otro.duracion_min * interval '1 minute' > ${empieza}::timestamptz
        )) AS solape
      FROM antes a
    ), guardado AS (
      UPDATE amistosos p
      SET empieza_at = CASE WHEN r.vacio THEN r.empieza_at ELSE ${empieza}::timestamptz END,
          duracion_min = CASE WHEN r.vacio THEN r.duracion_min ELSE ${duracion} END,
          sede = CASE WHEN r.vacio THEN r.sede ELSE ${sede} END,
          sede_libre = CASE WHEN r.vacio THEN r.sede_libre ELSE ${sedeLibre} END,
          niveles = CASE WHEN r.vacio THEN r.niveles ELSE ${niveles}::text[] END,
          cancelado_at = CASE WHEN r.vacio THEN now() END,
          creador_player_id = CASE WHEN r.creador_player_id = ANY(${aQuitar}::int[])
            THEN COALESCE((SELECT player_id FROM quedan ORDER BY random() LIMIT 1), r.creador_player_id)
            ELSE r.creador_player_id END
      FROM revision r WHERE p.id = r.id AND NOT r.faltan AND NOT r.solape
      RETURNING p.*
    ), bajas AS (
      DELETE FROM amistoso_plazas pl USING guardado g, players j
      WHERE pl.partido_id = g.id AND pl.player_id = j.id AND pl.player_id = ANY(${aQuitar}::int[])
      RETURNING j.id, j.name AS nombre, pl.puesto
    )
    SELECT r.faltan, r.solape, (SELECT row_to_json(a) FROM antes a) AS antes,
      (SELECT row_to_json(g) FROM guardado g) AS ahora,
      ARRAY(SELECT player_id FROM quedan) AS quedan,
      (SELECT count(*)::int FROM plazas) AS ocupadas,
      COALESCE((SELECT json_agg(b ORDER BY b.puesto) FROM bajas b), '[]'::json) AS quitados
    FROM revision r`;
  return rows[0] || null;
}

export async function avisarEdicion({ antes, ahora, quedan, ocupadas, quitados }, quien) {
  const nuevo = antes.creador_player_id !== ahora.creador_player_id ? ahora.creador_player_id : null;
  const anterior = quitados.find((j) => j.id === antes.creador_player_id);
  for (const jugador of quitados) {
    await avisarQuitado(antes, quien, jugador, quedan, jugador.id === antes.creador_player_id ? nuevo : null);
  }
  if (ahora.cancelado_at) {
    await avisarCanceladoVacio(antes, await enEsperaDe(antes.id));
    return;
  }
  if (nuevo && anterior) await avisarNuevoOrganizador(ahora, nuevo, `${quien.nombre} ha quitado a ${anterior.nombre}`);
  if (quitados.length && ocupadas === 4) await avisarPlazaLibre(ahora, await enEsperaDe(antes.id));
  // Como en los de ranking: las marcas omitidas se borran para que la hora
  // nueva las vuelva a juzgar, y `reserva:2` sobra al bajar a una hora.
  await sql`DELETE FROM amistoso_avisos WHERE partido_id = ${antes.id} AND omitido = TRUE`;
  if (ahora.duracion_min < 120) await sql`DELETE FROM amistoso_avisos WHERE partido_id = ${antes.id} AND clave = 'reserva:2'`;
  await sellarVencidos(antes.id);
  await avisarCambio(antes, ahora, quien, quedan, ocupadas === 4);
}

const cambiaHorario = (antes, ahora) => +new Date(antes.empieza_at) !== +new Date(ahora.empieza_at)
  || antes.duracion_min !== ahora.duracion_min;
const cambiaSede = (antes, ahora) => antes.sede !== ahora.sede || antes.sede_libre !== ahora.sede_libre;

// Si estaba completo, pudieron guardarlo en su calendario, que no se entera solo.
async function avisarCambio(antes, ahora, quien, jugadores, completo) {
  const lista = cambios(antes, ahora);
  if (!lista.length) return;
  const texto = `${quien.nombre} ha cambiado el partido del ${partidoDice(antes)}: ${lista.join(', ')}.`;
  const afectaAlPlan = cambiaHorario(antes, ahora) || cambiaSede(antes, ahora);
  const calendario = completo && afectaAlPlan ? ' Si lo guardaste en tu calendario, cámbialo también allí.' : '';
  const contexto = afectaAlPlan ? { evento: 'cambio', partidoId: ahora.id } : undefined;
  await crearAviso(jugadores.filter((p) => p !== quien.id), texto + calendario, `/partido?id=${ahora.id}`, { contexto, venceEn: +new Date(ahora.empieza_at) });
}
