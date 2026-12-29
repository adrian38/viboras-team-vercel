// El repaso de las reservas de pista pedidas desde un partido: anular las que
// ya no valen porque el partido cambio, cerrar las que se quedaron sin
// respuesta y contar a los demas como acabaron.
//
// Lo llama `api/cron-partidos.js` en cada pasada. Que haya algo que repasar lo
// dice la vista `cron_pendientes`, con el mismo `HAY_QUE_REPASAR` de aqui.
//
// A quien reserva le avisa el panel, por su correo y su push. Desde aqui se
// avisa a los otros tres, y a quien reserva solo de lo que el panel no sabe:
// que el partido cambio o que el propio panel no contesto.
//
// Detalle: ai_context/reservar_pista_desde_un_partido.md
import { sql } from './_sql.js';
import { crearAviso } from './_avisos.js';
import { nombreDeSede } from './_partidos.js';
import { ensureReservasPistaSchema, MINUTOS_DE_LATIDO, VIVOS } from './_reservas-tablas.js';

// Las seis condiciones, sobre una fila de `reservas_buzon`. Los minutos son a
// ojo: el panel coge las pedidas en 15 s y entra 3 min antes de la apertura.
const EN_CURSO = `b.estado IN ('programada', 'intentando')`;
const ABRIO = `GREATEST(b.creada_at, b.franja - interval '48 hours')`;
const PANEL_CALLADO = `NOT EXISTS (SELECT 1 FROM reservas_latido l WHERE l.visto_at > now() - interval '${MINUTOS_DE_LATIDO} minutes')`;
const SIN_ANUNCIAR = `b.cuadra AND b.vale AND b.avisado_estado IS NULL AND (b.estado = 'pedida' OR ${EN_CURSO})`;
const NO_VALE = `NOT b.vale AND b.anular_at IS NULL AND (b.estado = 'pedida' OR ${EN_CURSO})`;
const SIN_COGER = `b.vale AND b.estado = 'pedida' AND ${ABRIO} < now() - interval '10 minutes'`;
const SIN_FINAL = `b.anular_at IS NULL AND ${EN_CURSO} AND ${ABRIO} < now() - interval '20 minutes' AND ${PANEL_CALLADO}`;
const SIN_CONTAR = `b.cuadra AND b.estado IN ('reservada', 'fallida', 'dudosa') AND b.avisado_estado IS DISTINCT FROM b.estado`;
const DESCUADRADA = `b.estado = 'reservada' AND b.cambio_avisado_at IS NULL AND NOT (b.cuadra AND b.juega)`;

export const HAY_QUE_REPASAR = `b.franja > now()
  AND ((${SIN_ANUNCIAR}) OR (${NO_VALE}) OR (${SIN_COGER}) OR (${SIN_FINAL}) OR (${SIN_CONTAR}) OR (${DESCUADRADA}))`;

// Cambiar la fila es tambien el candado, como `marcar` en _partidos-cron.js:
// otra pasada a la vez no devuelve la misma y no se avisa dos veces.
async function apartar(cambio, condicion) {
  const { rows } = await sql.query(`
    UPDATE reservas_pista r SET ${cambio}
    FROM reservas_buzon b LEFT JOIN players j ON j.id = b.player_id
    WHERE b.id = r.id AND r.estado = b.estado AND r.anular_at IS NOT DISTINCT FROM b.anular_at
      AND r.avisado_estado IS NOT DISTINCT FROM b.avisado_estado
      AND r.cambio_avisado_at IS NOT DISTINCT FROM b.cambio_avisado_at AND b.franja > now() AND ${condicion}
    RETURNING r.id, r.partido_id, r.franja, r.sede, r.estado, r.pista, r.motivo,
      b.player_id, b.cuadra, b.juega, j.name AS quien`);
  return rows;
}

const cuandoDice = (franja) => new Date(franja).toLocaleString('es-ES', {
  timeZone: 'Europe/Madrid', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
});
const soloHora = (franja) => new Date(franja).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
const horaDice = (r) => `${cuandoDice(r.franja)} en ${nombreDeSede(r)}`;

async function losDemas(r) {
  const { rows } = await sql`
    SELECT player_id FROM partido_plazas WHERE partido_id = ${r.partido_id}
    UNION SELECT player_id FROM amistoso_plazas WHERE partido_id = ${r.partido_id} AND player_id IS NOT NULL`;
  return rows.map((f) => f.player_id).filter((id) => id !== r.player_id);
}

const avisar = (r, quienes, texto) => crearAviso(quienes, texto, `/partido?id=${r.partido_id}`,
  { contexto: { evento: 'pista', partidoId: r.partido_id }, venceEn: +new Date(r.franja) });
// Al que reserva le interesa aunque el partido ya no exista: su aviso no lleva
// el partido, que lo haria desaparecer de la campanita al cancelarse.
const avisarAQuienReserva = (r, texto) => crearAviso([r.player_id], texto, `/partido?id=${r.partido_id}`,
  { contexto: { evento: 'pista-propia' }, venceEn: +new Date(r.franja) });

// Las horas del partido que siguen sin nadie que las reserve, dichas: «Falta la
// de las 20:00.» En un partido de dos horas, saber que una esta cogida no basta.
async function loQueFalta(r) {
  const { rows } = await sql`
    SELECT h.franja FROM (
      SELECT id, empieza_at, duracion_min FROM partidos_previstos WHERE id = ${r.partido_id}
      UNION ALL
      SELECT id, empieza_at, duracion_min FROM amistosos WHERE id = ${r.partido_id}
    ) p
    CROSS JOIN LATERAL generate_series(p.empieza_at, p.empieza_at + (p.duracion_min - 60) * interval '1 minute', interval '1 hour') AS h(franja)
    WHERE NOT EXISTS (
      SELECT 1 FROM reservas_buzon b WHERE b.partido_id = p.id AND b.franja = h.franja AND b.cuadra AND b.vale AND b.estado = ANY(${VIVOS}))
    ORDER BY h.franja`;
  return rows.map((f) => ` Falta la de las ${soloHora(f.franja)}.`).join('');
}

// Alguien se encarga de una hora: lo saben los otros al momento, que tambien
// podrian ir a reservarla (Adrian, 2026-12-29). `pedirPista` la llama al
// apuntarla; el cron, para las que se pusieron en el panel.
export async function anunciar(soloId = null) {
  await ensureReservasPistaSchema();
  const filas = await apartar(`avisado_estado = 'anunciada'`, `${SIN_ANUNCIAR}${soloId ? ` AND b.id = ${Number(soloId)}` : ''}`);
  for (const r of filas) {
    await avisar(r, await losDemas(r), `${r.quien} se encarga de reservar la pista del ${horaDice(r)}.${await loQueFalta(r)}`);
  }
  return filas.length;
}

// Una que el panel no ha cogido se anula aqui; las demas las anula el, que
// puede estar a mitad. `pedirPista` tambien la llama, para que lo de antes del
// cambio no siga ocupando la cuenta.
export async function anularLasQueNoValen() {
  const filas = await apartar(`anular_at = now(), cambiada_at = now(),
    estado = CASE WHEN r.estado = 'pedida' THEN 'anulada' ELSE r.estado END`, NO_VALE);
  for (const r of filas) {
    const porQue = r.cuadra ? 'ya no juegas ese partido' : 'el partido ha cambiado o se ha cancelado';
    await avisarAQuienReserva(r, `Anulamos la pista que pediste para el ${horaDice(r)}: ${porQue}.`);
    if (r.cuadra) await avisar(r, await losDemas(r), `La pista del ${horaDice(r)} la pidió ${r.quien}, que ya no juega: hay que volver a pedirla.`);
  }
  return filas.length;
}

const SIN_RESPUESTA = 'el equipo que hace las reservas no ha contestado';

async function cerrarSinRespuesta() {
  const nadie = await apartar(`estado = 'fallida', motivo = '${SIN_RESPUESTA}', cambiada_at = now()`, SIN_COGER);
  for (const r of nadie) await avisarAQuienReserva(r, `No se ha reservado la pista del ${horaDice(r)}: ${SIN_RESPUESTA}. Resérvala tú en Bilbao Kirolak.`);
  const aMedias = await apartar(`estado = 'dudosa', motivo = '${SIN_RESPUESTA}', cambiada_at = now()`, SIN_FINAL);
  for (const r of aMedias) await avisarAQuienReserva(r, `No sabemos si se ha reservado la pista del ${horaDice(r)}: ${SIN_RESPUESTA}. Míralo en Bilbao Kirolak antes de pedir otra.`);
  return nadie.length + aMedias.length;
}

// Lo que se cuenta a los otros. El motivo lo escribio el panel.
function finalDice(r) {
  if (r.estado === 'reservada') return `${r.quien} tiene reservada la pista ${r.pista} para el ${horaDice(r)}.`;
  if (r.estado === 'dudosa') return `No se sabe si la pista del ${horaDice(r)} ha quedado reservada. La pidió ${r.quien}, que lo puede mirar en Bilbao Kirolak.`;
  return `No se ha podido reservar la pista del ${horaDice(r)}${r.motivo ? `: ${r.motivo.replace(/\.$/, '')}` : ''}. La pidió ${r.quien}.`;
}

async function contarFinales() {
  const filas = await apartar('avisado_estado = r.estado', SIN_CONTAR);
  for (const r of filas) await avisar(r, await losDemas(r), finalDice(r) + (r.estado === 'reservada' ? await loQueFalta(r) : ''));
  return filas.length;
}

// Una pista ya pagada que se queda sin su partido, o sin quien la pago. La app
// no la puede devolver: solo lo dice.
async function contarDescuadradas() {
  const filas = await apartar('cambio_avisado_at = now()', DESCUADRADA);
  for (const r of filas) {
    if (r.cuadra) await avisar(r, await losDemas(r), `La pista ${r.pista} del ${horaDice(r)} sigue reservada a nombre de ${r.quien}, que ya no juega.`);
    else await avisarAQuienReserva(r, `Tienes reservada la pista ${r.pista} del ${horaDice(r)}, pero ese partido ha cambiado o se ha cancelado. Desde aquí no se puede devolver.`);
  }
  return filas.length;
}

export async function repasarReservas() {
  await ensureReservasPistaSchema();
  const anuladas = await anularLasQueNoValen();
  const anunciadas = await anunciar();
  const sinRespuesta = await cerrarSinRespuesta();
  const contadas = await contarFinales();
  return { anuladas, anunciadas, sinRespuesta, contadas, descuadradas: await contarDescuadradas() };
}
