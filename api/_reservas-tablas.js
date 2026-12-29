// Las tablas del buzon entre Viboras y el panel de reservas (la app hermana).
//
// Viboras apunta aqui que hora de que partido se quiere reservar; el panel, que
// lee esta misma base, la recoge, la reserva y escribe como va. Si su equipo
// esta apagado, la peticion espera.
//
// Para no esperar a la vuelta del otro, cada lado llama al timbre: aqui, la
// base avisa por el canal `reservas_pista` al pedir o anular; alli, el panel
// llama a /api/cron-partidos?solo=reservas al cambiar un estado. Si un timbre se
// pierde no pasa nada: el otro lo ve en su vuelta.
//
//   reservas_pista    una fila por hora de un partido que alguien reserva. Las
//                     pedidas desde aqui (`origen` viboras) las crea Viboras y
//                     el panel solo cambia `estado`, `pista`, `motivo` y
//                     `cambiada_at`. Las que alguien puso directamente en el
//                     panel (`origen` panel) las crea el panel, para que los
//                     otros del partido sepan que esa hora ya tiene quien la
//                     reserve (Adrian, 2026-12-29).
//   reservas_cuentas  las cuentas de Bilbao Kirolak de cada uno, sin DNI ni
//                     contrasena. La escribe el panel.
//   reservas_latido   cuando dio el panel su ultima vuelta. La escribe el panel.
//   reservas_buzon    vista: las peticiones con lo que dice HOY su partido. Es
//                     lo que tiene que leer el panel (`vale`).
//   reservas_partidos vista: que partidos juega cada cuenta, para que el panel
//                     sepa de cual es una reserva puesta alli.
//
// Detalle: ai_context/reservar_pista_desde_un_partido.md
import { sql } from './_sql.js';
import { ensureAuthSchema } from './_auth.js';
import { ensurePartidosSchema } from './_partidos.js';
import { ensureAmistososSchema } from './_amistosos.js';

// Los estados que ocupan la hora: mientras haya uno, nadie mas la pide.
// `dudosa` es un Bizum mandado sin final conocido: pedirla otra vez podria
// pagarla dos veces.
export const VIVOS = ['pedida', 'programada', 'intentando', 'reservada', 'dudosa'];

// Minutos sin noticias del panel para dejar de ofrecer reservar. Da una vuelta
// cada 15 s; los dos minutos son a ojo.
export const MINUTOS_DE_LATIDO = 2;

let listo = null;

async function crearTablas() {
  await ensureAuthSchema();
  await ensurePartidosSchema();
  await ensureAmistososSchema();
  // Sin clave ajena al partido: los de ranking y los amistosos viven en tablas
  // distintas, con ids que no se cruzan (amistosos desde 1.000.000).
  await sql`
    CREATE TABLE IF NOT EXISTS reservas_pista (
      id SERIAL PRIMARY KEY,
      partido_id INTEGER NOT NULL,
      origen TEXT NOT NULL DEFAULT 'viboras',
      franja TIMESTAMPTZ NOT NULL,
      sede TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cuenta_id INTEGER NOT NULL,
      pista_pedida INTEGER NOT NULL,
      otra_libre BOOLEAN NOT NULL DEFAULT FALSE,
      festivo BOOLEAN NOT NULL DEFAULT FALSE,
      segunda_pista INTEGER,
      estado TEXT NOT NULL DEFAULT 'pedida',
      pista INTEGER,
      motivo TEXT,
      anular_at TIMESTAMPTZ,
      avisado_estado TEXT,
      cambio_avisado_at TIMESTAMPTZ,
      creada_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      cambiada_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;
  // Si dos piden la misma hora a la vez, decide la base. Con la sede: al
  // cambiar de sitio, la pista ya reservada en el de antes no estorba.
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS reservas_pista_una_por_hora
    ON reservas_pista (partido_id, franja, sede)
    WHERE estado IN ('pedida', 'programada', 'intentando', 'reservada', 'dudosa')`;
  // Dos partidos no piden la misma pista a la misma hora. Solo mira lo pedido
  // desde aqui y sin acabar: la pista que de verdad se coge puede ser otra, y
  // el panel tiene que poder apuntarla siempre. El resto, en `pistasDeOtros`.
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS reservas_pista_una_por_pista
    ON reservas_pista (sede, franja, pista_pedida)
    WHERE origen = 'viboras' AND estado IN ('pedida', 'programada', 'intentando')`;
  await sql`
    CREATE TABLE IF NOT EXISTS reservas_cuentas (
      cuenta_id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      nombre TEXT NOT NULL,
      ocupada_hasta TIMESTAMPTZ
    )`;
  await sql`
    CREATE TABLE IF NOT EXISTS reservas_latido (
      id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      visto_at TIMESTAMPTZ NOT NULL
    )`;
}

// `cuadra`: el partido sigue en pie y esa hora y esa sede son las suyas.
// `juega`: quien la pidio sigue apuntado.
// `vale`: hay que seguir adelante con ella. Una ya reservada no se deshace
// porque se vaya quien la pago, y la que alguien puso en el panel es suya: no
// se anula desde aqui aunque el partido cambie.
//
// Es la unica regla, y se calcula al leer: cancelar, editar, borrarse o una
// baja no tienen que acordarse de tocar la reserva, y el panel se entera en su
// vuelta siguiente aunque el cron este parado.
const VISTA = `
  SELECT r.id, r.partido_id, r.origen, r.franja, r.sede, r.user_id, u.player_id, r.cuenta_id,
    r.pista_pedida, r.otra_libre, r.festivo, r.segunda_pista, r.estado, r.pista, r.motivo,
    r.anular_at, r.avisado_estado, r.cambio_avisado_at, r.creada_at, r.cambiada_at,
    (c.id IS NOT NULL) AS cuadra,
    (j.player_id IS NOT NULL) AS juega,
    (r.origen = 'panel' OR (c.id IS NOT NULL AND (r.estado = 'reservada' OR (r.anular_at IS NULL AND j.player_id IS NOT NULL)))) AS vale
  FROM reservas_pista r
  JOIN users u ON u.id = r.user_id
  LEFT JOIN LATERAL (
    SELECT p.id FROM (
      SELECT id, empieza_at, duracion_min, sede, cancelado_at FROM partidos_previstos
      UNION ALL
      SELECT id, empieza_at, duracion_min, sede, cancelado_at FROM amistosos
    ) p
    WHERE p.id = r.partido_id AND p.cancelado_at IS NULL AND p.sede = r.sede
      AND r.franja >= p.empieza_at AND r.franja < p.empieza_at + p.duracion_min * interval '1 minute'
  ) c ON TRUE
  LEFT JOIN LATERAL (
    SELECT pl.player_id FROM (
      SELECT partido_id, player_id FROM partido_plazas
      UNION ALL
      SELECT partido_id, player_id FROM amistoso_plazas
    ) pl
    WHERE pl.partido_id = r.partido_id AND pl.player_id = u.player_id
  ) j ON TRUE`;

const VISTA_PARTIDOS = `
  SELECT u.id AS user_id, p.id AS partido_id, p.sede, p.empieza_at, p.duracion_min
  FROM (
    SELECT p.id, p.sede, p.empieza_at, p.duracion_min, pl.player_id FROM partidos_previstos p
    JOIN partido_plazas pl ON pl.partido_id = p.id WHERE p.cancelado_at IS NULL AND p.cerrado_at IS NULL
    UNION ALL
    SELECT p.id, p.sede, p.empieza_at, p.duracion_min, pl.player_id FROM amistosos p
    JOIN amistoso_plazas pl ON pl.partido_id = p.id WHERE p.cancelado_at IS NULL AND p.cerrado_at IS NULL
  ) p
  JOIN users u ON u.player_id = p.player_id
  WHERE u.booking_role IS NOT NULL AND p.sede <> 'otro' AND p.empieza_at > now()`;

// El timbre para el panel, que escucha con LISTEN. Va vacio: cualquiera con
// acceso a la base puede oir un canal, y el panel ya sabe donde mirar. Solo lo
// que le pide algo: con sus propios cambios de estado no suena.
async function crearTimbre() {
  await sql.query(`
    DO $timbre$
    BEGIN
      PERFORM pg_advisory_xact_lock(104372326::bigint);
      CREATE OR REPLACE FUNCTION reservas_pista_timbre() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS
        'BEGIN
          IF TG_OP = ''INSERT'' OR OLD.anular_at IS DISTINCT FROM NEW.anular_at THEN
            PERFORM pg_catalog.pg_notify(''reservas_pista'', '''');
          END IF;
          RETURN NULL;
        END';
      IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'reservas_pista_timbre' AND tgrelid = 'reservas_pista'::regclass) THEN
        CREATE TRIGGER reservas_pista_timbre AFTER INSERT OR UPDATE OF anular_at ON reservas_pista
        FOR EACH ROW EXECUTE FUNCTION reservas_pista_timbre();
      END IF;
    END;
    $timbre$`);
}

// Las vistas y los permisos del usuario del panel, si existe: solo en produccion.
// Una vista se salta el RLS de sus tablas, por eso se cierran a la Data API en el
// mismo bloque (como `cron_pendientes`). GRANT toca el catalogo aunque no
// cambie nada, asi que solo se da si falta.
async function crearVistas() {
  await sql.query(`
    DO $buzon$
    BEGIN
      PERFORM pg_advisory_xact_lock(104372326::bigint);
      CREATE OR REPLACE VIEW reservas_buzon AS ${VISTA};
      CREATE OR REPLACE VIEW reservas_partidos AS ${VISTA_PARTIDOS};
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON reservas_buzon, reservas_partidos, reservas_pista, reservas_cuentas, reservas_latido FROM anon, authenticated;
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'panel_reservas') THEN
        IF NOT has_table_privilege('panel_reservas', 'reservas_buzon', 'SELECT') THEN
          GRANT SELECT ON reservas_buzon, reservas_partidos, reservas_pista, reservas_cuentas, reservas_latido TO panel_reservas;
          GRANT INSERT, UPDATE (estado, pista, motivo, cambiada_at) ON reservas_pista TO panel_reservas;
          GRANT USAGE ON SEQUENCE reservas_pista_id_seq TO panel_reservas;
          GRANT INSERT, UPDATE, DELETE ON reservas_cuentas TO panel_reservas;
          GRANT INSERT, UPDATE ON reservas_latido TO panel_reservas;
        END IF;
      END IF;
    END;
    $buzon$`);
}

export function ensureReservasPistaSchema() {
  if (!listo) listo = crearTablas().then(crearVistas).then(crearTimbre).catch((err) => { listo = null; throw err; });
  return listo;
}

export async function panelVivo() {
  const { rows } = await sql`
    SELECT 1 FROM reservas_latido WHERE visto_at > now() - ${MINUTOS_DE_LATIDO} * interval '1 minute'`;
  return rows.length > 0;
}

// Los tres recordatorios de «se abre la reserva». Sobran si ya hay quien
// reserve esas horas: el de cada franja mira la suya, y el del dia, todas.
const HORAS_DE = { '48h': [0, 1], 'reserva:1': [0], 'reserva:2': [1] };

// `pedida` no cuenta: el panel aun no la ha cogido. Y `programada` solo si el
// panel sigue dando senales, porque si se ha apagado nadie va a reservar y hay
// que avisar como siempre.
//
// Si esto falla, el recordatorio sale: peor es que nadie se entere.
export function reservaEnMarcha(partido, clave) {
  if (!HORAS_DE[clave]) return false;
  return lasReservaAlguien(partido, clave).catch((err) => {
    console.error('Reserva en marcha', err);
    return false;
  });
}

async function lasReservaAlguien(partido, clave) {
  await ensureReservasPistaSchema();
  const horas = HORAS_DE[clave].filter((n) => n * 60 < partido.duracion_min)
    .map((n) => new Date(+new Date(partido.empieza_at) + n * 3600000).toISOString());
  const { rows } = await sql`
    SELECT count(DISTINCT franja)::int AS n FROM reservas_buzon
    WHERE partido_id = ${partido.id} AND cuadra AND vale AND franja = ANY(${horas}::timestamptz[])
      AND (estado IN ('reservada', 'dudosa') OR (estado IN ('programada', 'intentando') AND ${await panelVivo()}))`;
  return rows[0].n === horas.length;
}
