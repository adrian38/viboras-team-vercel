// Las lecturas de los amistosos: los mios, los abiertos del grupo, el detalle
// de uno y su parte del numero de la pestana. Devuelven la misma forma que
// `api/_partidos-lista.js`, con `tipo: 'amistoso'`, para que las paginas los
// pinten con la misma tarjeta y `api/partidos.js` pueda juntarlos con los de
// ranking en una sola lista.
//
// La lista de columnas se repite en cada consulta por lo mismo que alli: el
// `sql` no compone fragmentos.
//
// Detalle: ai_context/amistosos.md
import { sql } from './_sql.js';
import { nombreDeSede, pistasDeSede, nivelesDice, tipoDice } from './_partidos.js';
import { conEspera } from './_partidos-lista.js';
import { ensureRatingSchema } from './_rating.js';
import { conFotos } from './_foto.js';
import { ensureAmistososSchema } from './_amistosos.js';
import { resultadoDe } from './_amistosos-marcador.js';

// Una plaza de invitado lleva `invitadoId` y su nivel tal como lo dijo el
// (`nivelDicho`); `categoria` es solo la del rating de un socio. Un invitado
// asociado a un socio sale como el socio.
function plazasDe(filas, partidoId) {
  return [1, 2, 3, 4].map((puesto) => {
    const f = filas.find((p) => p.partido_id === partidoId && p.puesto === puesto);
    if (!f) return { puesto, playerId: null, nombre: null, categoria: null };
    if (!f.player_id) {
      return { puesto, playerId: null, invitadoId: f.invitado_id, nombre: f.invitado_nombre, categoria: null, nivelDicho: f.nivel_dicho };
    }
    return { puesto, playerId: f.player_id, nombre: f.nombre, foto: f.foto, categoria: f.categoria || null };
  });
}

function aPartido(fila, plazas, playerId, resultado) {
  const ocupadas = plazas.filter((p) => p.playerId || p.invitadoId);
  return {
    id: fila.id,
    empieza: fila.empieza_at,
    duracion: fila.duracion_min,
    sede: fila.sede,
    sedeNombre: nombreDeSede(fila),
    sedePistas: pistasDeSede(fila),
    niveles: fila.niveles || [],
    nivelesTexto: nivelesDice(fila.niveles),
    tipo: 'amistoso',
    tipoTexto: tipoDice('amistoso'),
    creadorId: fila.creador_player_id,
    creadorNombre: fila.creador_nombre,
    soyElCreador: fila.creador_player_id === playerId,
    estoyDentro: ocupadas.some((p) => p.playerId === playerId),
    enEspera: Boolean(fila.en_espera),
    plazas,
    libres: 4 - ocupadas.length,
    cancelado: Boolean(fila.cancelado_at),
    empate: Boolean(fila.empate),
    cerrado: Boolean(fila.cerrado_at),
    admiteCambios: !fila.cancelado_at && !fila.cerrado_at && new Date(fila.empieza_at).getTime() > Date.now(),
    jugado: new Date(fila.termina_at).getTime() < Date.now(),
    // Fase 5: subido a mano, sin convocatoria: su hora y su sitio no son
    // datos (`api/_amistosos-a-mano.js`).
    aMano: Boolean(fila.a_mano),
    // Fase 4: lo que se apunto al cerrarlo, o null.
    resultado: resultadoDe(resultado, plazas)
  };
}

async function conPlazas(filas, playerId) {
  if (!filas.length) return [];
  await ensureRatingSchema();
  const ids = filas.map((f) => f.id);
  const { rows } = await sql`
    SELECT pl.partido_id, pl.puesto, pl.player_id, j.name AS nombre,
      CASE WHEN j.rating_at IS NULL THEN NULL ELSE j.categoria END AS categoria,
      pl.invitado_id, i.nombre AS invitado_nombre, i.nivel AS nivel_dicho
    FROM amistoso_plazas pl
    LEFT JOIN players j ON j.id = pl.player_id
    LEFT JOIN amistoso_invitados i ON i.id = pl.invitado_id
    WHERE pl.partido_id = ANY(${ids}::int[])
    ORDER BY pl.puesto`;
  const { rows: resultados } = await sql`
    SELECT r.*, r.id AS resultado_id FROM amistoso_partidos r WHERE r.partido_id = ANY(${ids}::int[])`;
  const { rows: esperan } = await sql`
    SELECT e.partido_id, j.name AS nombre FROM amistoso_espera e JOIN players j ON j.id = e.player_id
    WHERE e.partido_id = ANY(${ids}::int[]) ORDER BY e.apuntado_at`;
  const ocupadas = await conFotos(rows, 'player_id');
  return filas.map((f) => {
    const plazas = plazasDe(ocupadas, f.id);
    return conEspera(aPartido(f, plazas, playerId, resultados.find((r) => r.partido_id === f.id)), esperan);
  });
}

// Mis amistosos pendientes: creados por mi, con plaza mia o en cuya espera
// estoy. Uno jugado sigue en «Jugados» hasta que se apunta lo que paso o se
// quita (fase 4); uno que se quedo sin los cuatro, solo 24 horas, como los de
// ranking (`misPartidos`).
export async function misAmistosos(playerId) {
  await ensureAmistososSchema();
  const { rows } = await sql`
    SELECT p.id, p.empieza_at, p.duracion_min, p.sede, p.sede_libre, p.niveles,
      p.creador_player_id, p.cancelado_at, p.cerrado_at,
      p.empieza_at + (p.duracion_min * interval '1 minute') AS termina_at,
      c.name AS creador_nombre,
      EXISTS (SELECT 1 FROM amistoso_espera e WHERE e.partido_id = p.id AND e.player_id = ${playerId}) AS en_espera
    FROM amistosos p JOIN players c ON c.id = p.creador_player_id
    WHERE p.cancelado_at IS NULL AND p.cerrado_at IS NULL
      AND (p.creador_player_id = ${playerId}
        OR EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = ${playerId})
        OR (p.empieza_at > now()
          AND EXISTS (SELECT 1 FROM amistoso_espera e2 WHERE e2.partido_id = p.id AND e2.player_id = ${playerId})))
      AND NOT (p.empieza_at + (p.duracion_min * interval '1 minute') < now() - interval '24 hours'
        AND (SELECT count(*) FROM amistoso_plazas pl3 WHERE pl3.partido_id = p.id) < 4)
    ORDER BY p.empieza_at ASC
    LIMIT 50`;
  return conPlazas(rows, playerId);
}

// Los del grupo a los que me puedo apuntar: futuros, vivos y sin plaza mia.
export async function amistososAbiertos(playerId) {
  await ensureAmistososSchema();
  const { rows } = await sql`
    SELECT p.id, p.empieza_at, p.duracion_min, p.sede, p.sede_libre, p.niveles,
      p.creador_player_id, p.cancelado_at, p.cerrado_at,
      p.empieza_at + (p.duracion_min * interval '1 minute') AS termina_at,
      c.name AS creador_nombre,
      EXISTS (SELECT 1 FROM amistoso_espera e WHERE e.partido_id = p.id AND e.player_id = ${playerId}) AS en_espera
    FROM amistosos p JOIN players c ON c.id = p.creador_player_id
    WHERE p.cancelado_at IS NULL AND p.cerrado_at IS NULL
      AND p.empieza_at > now()
      AND p.creador_player_id <> ${playerId}
      AND NOT EXISTS (SELECT 1 FROM amistoso_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = ${playerId})
    ORDER BY p.empieza_at ASC
    LIMIT 50`;
  return conPlazas(rows, playerId);
}

// El detalle de uno, tambien cancelado, para que un enlace viejo diga «se
// canceló» y no un 404.
export async function unAmistoso(id, playerId) {
  await ensureAmistososSchema();
  const { rows } = await sql`
    SELECT p.id, p.empieza_at, p.duracion_min, p.sede, p.sede_libre, p.niveles,
      p.creador_player_id, p.cancelado_at, p.cerrado_at, p.empate, p.a_mano,
      p.empieza_at + (p.duracion_min * interval '1 minute') AS termina_at,
      c.name AS creador_nombre,
      EXISTS (SELECT 1 FROM amistoso_espera e WHERE e.partido_id = p.id AND e.player_id = ${playerId}) AS en_espera
    FROM amistosos p JOIN players c ON c.id = p.creador_player_id
    WHERE p.id = ${id}`;
  if (!rows.length) return null;
  return (await conPlazas(rows, playerId))[0];
}

// Los jugados y apuntados, para el Historial (fase 5). Los de todo el grupo:
// el Historial lo ve todo el grupo.
export async function amistososJugados(playerId) {
  await ensureAmistososSchema();
  const { rows } = await sql`
    SELECT p.id, p.empieza_at, p.duracion_min, p.sede, p.sede_libre, p.niveles,
      p.creador_player_id, p.cancelado_at, p.cerrado_at, p.a_mano,
      p.empieza_at + (p.duracion_min * interval '1 minute') AS termina_at,
      c.name AS creador_nombre, false AS en_espera
    FROM amistosos p JOIN players c ON c.id = p.creador_player_id
    WHERE p.cancelado_at IS NULL AND p.cerrado_at IS NOT NULL
      AND EXISTS (SELECT 1 FROM amistoso_partidos r WHERE r.partido_id = p.id)
    ORDER BY p.empieza_at DESC`;
  return conPlazas(rows, playerId);
}

// Los amistosos en los que tengo plaza de aqui al domingo: se suman a los de
// ranking en el numero de la pestana (`api/_campana.js`).
export async function amistososDeMiSemana(playerId) {
  await ensureAmistososSchema();
  const { rows } = await sql`
    SELECT count(*)::int AS n
    FROM amistosos p JOIN amistoso_plazas pl ON pl.partido_id = p.id
    WHERE pl.player_id = ${playerId}
      AND p.cancelado_at IS NULL AND p.cerrado_at IS NULL
      AND p.empieza_at >= now()
      AND p.empieza_at < ((date_trunc('week', now() AT TIME ZONE 'Europe/Madrid') + interval '7 days') AT TIME ZONE 'Europe/Madrid')`;
  return rows[0].n;
}
