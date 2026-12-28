// Dar de baja a un jugador (Administracion, «Dado de baja»): deja sus plazas
// en los partidos que no han empezado, sus listas de espera, de ranking y de
// amistosos, y los Apocalipsis sin empezar. Su ficha, sus resultados y su
// rating no se tocan, ni lo que ya empezo. Decision de Adrian, 2026-12-28.
//
// Quien solo pierde el acceso (la cuenta vuelve a pendiente o se bloquea) deja
// tambien los partidos: no puede entrar a borrarse, no le llegan los avisos y
// nadie podria apuntarle (`jugadorIncorporable` pide una cuenta activa). El
// Apocalipsis no, porque a un torneo se apunta a gente sin cuenta.
//
// Hasta ese dia la baja solo ponia `players.active = false`: seguia ocupando
// la plaza, recibia los recordatorios y los demas contaban con el.
//
// Lo que pasa en cada partido es lo mismo que al quitar a alguien (`sacar`, en
// api/partidos.js y api/_amistosos-api.js): si era el organizador, organiza
// otro; si no queda nadie, se cancela; si estaba lleno, se avisa a la espera.
import { sql } from './_sql.js';
import * as deRanking from './_partidos.js';
import * as deAmistosos from './_amistosos.js';
import { avisarSalidaPorBaja, avisarNuevoOrganizador, avisarCanceladoVacio } from './_partidos-avisos.js';
import { avisarPlazaLibre } from './_partidos-editar.js';
import { Conflicto, ensureApocalipsisSchema, guardarConfig, leerEvento, listaDeEventos } from './_apocalipsis.js';
import { sinJugador } from './_apocalipsis-preparar.js';

// Su cuenta puede seguir abierta: sin esto volveria a apuntarse el solo.
export function estaDeBaja(res, user) {
  if (user.player_active !== false) return false;
  res.status(403).json({
    ok: false, error: 'inactive_player', message: 'Estás dado de baja en el grupo. Habla con un administrador.'
  });
  return true;
}

// Tambien los que organiza sin jugar: alguien tiene que llevarlos.
async function suyosDeRanking(playerId) {
  await deRanking.ensurePartidosSchema();
  await sql`
    DELETE FROM partido_espera e USING partidos_previstos p
    WHERE p.id = e.partido_id AND e.player_id = ${playerId} AND p.empieza_at > now()`;
  const { rows } = await sql`
    SELECT p.id FROM partidos_previstos p
    WHERE p.cancelado_at IS NULL AND p.cerrado_at IS NULL AND p.empieza_at > now()
      AND (p.creador_player_id = ${playerId}
        OR EXISTS (SELECT 1 FROM partido_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = ${playerId}))
    ORDER BY p.empieza_at`;
  return rows.map((r) => r.id);
}

async function suyosDeAmistosos(playerId) {
  await deAmistosos.ensureAmistososSchema();
  await sql`
    DELETE FROM amistoso_espera e USING amistosos p
    WHERE p.id = e.partido_id AND e.player_id = ${playerId} AND p.empieza_at > now()`;
  const { rows } = await sql`
    SELECT p.id FROM amistosos p
    WHERE p.cancelado_at IS NULL AND p.cerrado_at IS NULL AND p.empieza_at > now()
      AND (p.creador_player_id = ${playerId}
        OR EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = ${playerId}))
    ORDER BY p.empieza_at`;
  return rows.map((r) => r.id);
}

const ocupadasEn = async (tablas, id) => (tablas.ocupadasDe
  ? tablas.ocupadasDe(id) : (await tablas.jugadoresDe(id)).length);

async function sacarDe(tablas, id, jugador) {
  const partido = await tablas.partidoVivo(id);
  if (!partido) return false;
  const estaba = await ocupadasEn(tablas, id);
  const jugaba = await tablas.soltarPlaza(id, jugador.id);
  const quedan = await tablas.jugadoresDe(id);
  if (!quedan.length) {
    const esperando = await tablas.enEsperaDe(id);
    if (await tablas.cancelarPartido(id)) await avisarCanceladoVacio(partido, esperando);
    return jugaba;
  }
  const nuevo = partido.creador_player_id === jugador.id
    ? await tablas.pasarOrganizacion(id, jugador.id, quedan) : null;
  if (jugaba) await avisarSalidaPorBaja(partido, jugador.name, quedan, 4 - await ocupadasEn(tablas, id), nuevo);
  if (nuevo) await avisarNuevoOrganizador(partido, nuevo, `${jugador.name} ya no lo organiza`);
  if (jugaba && estaba === 4) await avisarPlazaLibre(partido, await tablas.enEsperaDe(id));
  return jugaba;
}

// De cuantos partidos ha salido. Se puede repetir: sobre lo ya quitado no
// hace nada, asi que un guardado que fallo a medias se arregla volviendo a
// guardar.
async function sacarDePartidos(jugador) {
  let salidas = 0;
  for (const id of await suyosDeRanking(jugador.id)) salidas += await sacarDe(deRanking, id, jugador) ? 1 : 0;
  for (const id of await suyosDeAmistosos(jugador.id)) salidas += await sacarDe(deAmistosos, id, jugador) ? 1 : 0;
  return salidas;
}

// Si otro administrador guarda a la vez, se relee y se repite.
async function sacarDelTorneo(eventId, playerId) {
  for (let intento = 0; ; intento += 1) {
    const evento = await leerEvento(eventId);
    if (!evento || evento.config.iniciado || evento.config.cancelado) return false;
    const config = sinJugador(evento.config, playerId);
    if (!config) return false;
    try {
      await guardarConfig(evento, config);
      return true;
    } catch (err) {
      if (!(err instanceof Conflicto) || intento >= 2) throw err;
    }
  }
}

export async function darDeBaja(jugador) {
  const partidos = await sacarDePartidos(jugador);
  await ensureApocalipsisSchema();
  let torneos = 0;
  for (const e of await listaDeEventos()) torneos += await sacarDelTorneo(e.id, jugador.id) ? 1 : 0;
  return { partidos, torneos };
}

// Despues de quitarle el acceso a una cuenta. Nada si el jugador tiene otra
// activa.
export async function sinAcceso(userId) {
  const { rows } = await sql`
    SELECT p.id, p.name FROM users u JOIN players p ON p.id = u.player_id
    WHERE u.id = ${userId} AND NOT EXISTS (
      SELECT 1 FROM users v WHERE v.player_id = p.id AND v.status = 'active')`;
  return { partidos: rows.length ? await sacarDePartidos(rows[0]) : 0, torneos: 0 };
}
