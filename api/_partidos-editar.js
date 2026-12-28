// Editar un partido previsto y entrar o salir de su lista de espera.
//
// Editar guarda los datos y las bajas de la convocatoria en la misma sentencia.
//
// Detalle: ai_context/partidos_previstos.md
import { sql } from './_sql.js';
import { crearAviso } from './_avisos.js';
import { enEsperaDe, nombreDeSede } from './_partidos.js';
import { avisarCanceladoVacio, avisarNuevoOrganizador, avisarQuitado, cuandoDice, partidoDice } from './_partidos-avisos.js';
import { sellarVencidos } from './_partidos-cron.js';

// Las bajas dependen del UPDATE. Los avisos ya se pueden preparar con las
// filas devueltas, incluso si al quitar a todos se cancela la convocatoria.
export async function editarPartido(id, datos, user, aQuitar) {
  const { empieza, duracion, sede, sedeLibre, niveles, tipo } = datos;
  const { rows } = await sql`
    WITH antes AS MATERIALIZED (
      SELECT * FROM partidos_previstos
      WHERE id = ${id} AND cancelado_at IS NULL AND cerrado_at IS NULL AND empieza_at > now()
        AND (creador_player_id = ${user.player_id} OR ${user.role === 'admin'})
      FOR UPDATE
    ), plazas AS MATERIALIZED (
      SELECT pl.player_id, pl.puesto FROM partido_plazas pl JOIN antes a ON a.id = pl.partido_id
      FOR UPDATE OF pl
    ), quedan AS (
      SELECT player_id FROM plazas WHERE NOT (player_id = ANY(${aQuitar}::int[]))
    ), revision AS (
      SELECT a.*,
        (SELECT count(*) FROM plazas WHERE player_id = ANY(${aQuitar}::int[]))
          <> cardinality(${aQuitar}::int[]) AS faltan,
        ${aQuitar.length} > 0 AND NOT EXISTS (SELECT 1 FROM quedan) AS vacio,
        EXISTS (
          SELECT 1 FROM quedan q JOIN partido_plazas pl ON pl.player_id = q.player_id
          JOIN partidos_previstos otro ON otro.id = pl.partido_id
          WHERE otro.id <> a.id AND otro.cancelado_at IS NULL AND otro.cerrado_at IS NULL
            AND otro.empieza_at < ${empieza}::timestamptz + ${duracion}::int * interval '1 minute'
            AND otro.empieza_at + otro.duracion_min * interval '1 minute' > ${empieza}::timestamptz
        ) AS solape
      FROM antes a
    ), guardado AS (
      UPDATE partidos_previstos p
      SET empieza_at = CASE WHEN r.vacio THEN r.empieza_at ELSE ${empieza}::timestamptz END,
          duracion_min = CASE WHEN r.vacio THEN r.duracion_min ELSE ${duracion} END,
          sede = CASE WHEN r.vacio THEN r.sede ELSE ${sede} END,
          sede_libre = CASE WHEN r.vacio THEN r.sede_libre ELSE ${sedeLibre} END,
          niveles = CASE WHEN r.vacio THEN r.niveles ELSE ${niveles}::text[] END,
          tipo = CASE WHEN r.vacio THEN r.tipo ELSE COALESCE(${tipo}, r.tipo) END,
          cancelado_at = CASE WHEN r.vacio THEN now() END,
          creador_player_id = CASE WHEN r.creador_player_id = ANY(${aQuitar}::int[])
            THEN COALESCE((SELECT player_id FROM quedan ORDER BY random() LIMIT 1), r.creador_player_id)
            ELSE r.creador_player_id END
      FROM revision r WHERE p.id = r.id AND NOT r.faltan AND NOT r.solape
      RETURNING p.*
    ), bajas AS (
      DELETE FROM partido_plazas pl USING guardado g, players j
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
  const esperan = await enEsperaDe(antes.id);
  const hayPlaza = quitados.length > 0 && ocupadas === 4;
  if (hayPlaza) await avisarPlazaLibre(ahora, esperan);
  await recalcularAvisos(antes.id);
  if (ahora.duracion_min < 120) await olvidarSegundaFranja(antes.id);
  await sellarVencidos(antes.id);
  await avisarCambio(antes, ahora, quien, { jugadores: quedan, completo: ocupadas === 4, esperan: hayPlaza ? [] : esperan });
}

// Al mover la hora o la duracion, los instantes de los recordatorios cambian.
//
// Las claves que ya se mandaron se quedan: un aviso enviado no se puede
// desenviar, y repetirlo porque la hora se movio media hora seria ruido. Las
// que nacieron omitidas (el partido se convoco con menos de 48 h y su aviso
// de reserva ya habia vencido) si se borran: con la hora nueva puede que
// vuelvan a tener sentido, y si no la tienen, el cron las volvera a sellar.
//
// Una clave que no existe es una que aun no se ha resuelto; no hay nada que
// borrar en ese caso.
async function recalcularAvisos(id) {
  await sql`DELETE FROM partido_avisos WHERE partido_id = ${id} AND omitido = TRUE`;
}

// `reserva:2` solo existe en los partidos de dos horas, que son dos franjas
// que reservar. Al bajar a una hora, su marca sobra.
async function olvidarSegundaFranja(id) {
  await sql`DELETE FROM partido_avisos WHERE partido_id = ${id} AND clave = 'reserva:2'`;
}

// Cada cosa que cambio, dicha una sola vez: el trozo de la hora usa
// `cuandoDice` y no `partidoDice`, que lleva la sede dentro y la repetiria
// cuando ademas se ha cambiado de sitio. La usa tambien `editar`, que la
// devuelve para que la pantalla diga lo mismo en el mensaje de WhatsApp.
const cambiaHorario = (antes, ahora) => +new Date(antes.empieza_at) !== +new Date(ahora.empieza_at)
  || antes.duracion_min !== ahora.duracion_min;
const cambiaSede = (antes, ahora) => antes.sede !== ahora.sede || antes.sede_libre !== ahora.sede_libre;

export function cambios(antes, ahora) {
  const lista = [];
  if (cambiaHorario(antes, ahora)) {
    lista.push(`ahora es el ${cuandoDice(ahora)}`);
  }
  if (cambiaSede(antes, ahora)) {
    lista.push(`se juega en ${nombreDeSede(ahora)} y no en ${nombreDeSede(antes)}`);
  }
  // Si cuenta o no para el ranking si le importa a quien juega: avisa.
  if (antes.tipo && ahora.tipo && antes.tipo !== ahora.tipo) {
    lista.push(ahora.tipo === 'amistoso' ? 'ahora es amistoso, sin subir resultado' : 'ahora es de ranking');
  }
  return lista;
}

// Solo avisa si cambio algo que afecte a quien va a jugar: tocar el
// nivel no despierta cuatro moviles.
// Si estaba completo, pudieron guardarlo en su calendario, que no se entera solo.
//
// Quien espera plaza se entera tambien de la hora y el sitio (Adrian,
// 2026-12-28): con otros quiza ya no le venga bien. Si en la misma edicion ha
// quedado una plaza, `esperan` llega vacia: ese aviso ya los lleva.
//
// La misma para un amistoso (`api/_amistosos-editar.js`).
export async function avisarCambio(antes, ahora, quien, { jugadores, completo, esperan }) {
  const lista = cambios(antes, ahora);
  if (!lista.length) return;
  const texto = `${quien.nombre} ha cambiado el partido del ${partidoDice(antes)}: ${lista.join(', ')}.`;
  const afectaAlPlan = cambiaHorario(antes, ahora) || cambiaSede(antes, ahora);
  const calendario = completo && afectaAlPlan ? ' Si lo guardaste en tu calendario, cámbialo también allí.' : '';
  const contexto = afectaAlPlan ? { evento: 'cambio', partidoId: ahora.id } : undefined;
  const enlace = `/partido?id=${ahora.id}`;
  const venceEn = +new Date(ahora.empieza_at);
  await crearAviso(jugadores.filter((p) => p !== quien.id), texto + calendario, enlace, { contexto, venceEn });
  if (afectaAlPlan) await crearAviso(esperan.filter((p) => p !== quien.id), texto, enlace, { contexto, venceEn, evento: 'cambio-espera' });
}

// Lista de espera. Entrar no es apuntarse, y la pantalla lo dice con esas
// palabras: al liberarse una plaza se avisa a todos a la vez y entra quien
// llegue antes. No se reserva la plaza para el primero de la cola. Devuelve si
// ha entrado ahora: repetir el toque no es otra entrada que avisar.
export async function entrarEnEspera(partidoId, playerId) {
  const { rows } = await sql`
    INSERT INTO partido_espera (partido_id, player_id) VALUES (${partidoId}, ${playerId})
    ON CONFLICT DO NOTHING RETURNING player_id`;
  return rows.length > 0;
}

export async function salirDeEspera(partidoId, playerId) {
  await sql`DELETE FROM partido_espera WHERE partido_id = ${partidoId} AND player_id = ${playerId}`;
}

// Se ha liberado una plaza de un partido que estaba completo: lo saben todos
// los que esperaban, a la vez.
export async function avisarPlazaLibre(fila, enEspera) {
  if (!enEspera.length) return;
  const texto = `Ha quedado una plaza libre en el partido del ${partidoDice(fila)}. Corre.`;
  await crearAviso(enEspera, texto, `/partido?id=${fila.id}`, {
    contexto: { evento: 'plaza', partidoId: fila.id }, venceEn: +new Date(fila.empieza_at)
  });
}
