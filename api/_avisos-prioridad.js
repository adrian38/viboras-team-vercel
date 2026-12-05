import { sql } from '@vercel/postgres';
import { nivelQueFalta, partidoQueSePisa } from './_partidos.js';
import { partidoDice } from './_partidos-avisos.js';

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const FECHA = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
});

// Los recordatorios anteriores al cambio ya tienen el id de la convocatoria.
// Sólo para esas filas reconocemos los prefijos que escribía el cron.
function eventoDe(fila) {
  if (fila.contexto?.evento) return fila.contexto.evento;
  if (!fila.recordatorio_partido_id) return eventoDeConvocatoria(fila);
  if (fila.texto.startsWith('¿Qué tal ayer?')) return 'resultado';
  if (fila.texto.includes('se abre la segunda franja')) return 'reserva:2';
  if (fila.texto.includes('se abre la reserva')) return 'reserva:1';
  return 'dia';
}

function eventoDeConvocatoria(fila) {
  if (!fila.convocatoria_enlazada) return null;
  if (fila.texto.startsWith('Ha quedado una plaza libre en el partido del ')) return 'plaza';
  if (fila.texto.startsWith('¡Partido completo!')) return 'completo';
  if (fila.texto.includes(' ha cancelado el partido del ') ||
      fila.texto.endsWith('se ha cancelado: no queda nadie apuntado.')) return 'cancelacion';
  return 'convocatoria';
}

async function filasDe(playerId) {
  const { rows } = await sql`
    SELECT a.id, a.texto, a.enlace, a.created_at, a.visto_at, a.contexto, a.recordatorio_partido_id,
      p.id AS partido_id, enlace.id AS convocatoria_enlazada,
      p.empieza_at, p.duracion_min, p.tipo, p.sede, p.sede_libre, p.niveles,
      p.cerrado_at, p.cancelado_at,
      (SELECT count(*)::int FROM partido_plazas pl WHERE pl.partido_id = p.id) AS plazas,
      EXISTS (SELECT 1 FROM partido_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = a.player_id) AS apuntado,
      EXISTS (SELECT 1 FROM partido_espera e WHERE e.partido_id = p.id AND e.player_id = a.player_id) AS espera
    FROM avisos a
    CROSS JOIN LATERAL (SELECT substring(a.enlace FROM '^/partido[?]id=([0-9]+)$')::int AS id) enlace
    LEFT JOIN partidos_previstos p ON p.id = COALESCE(a.recordatorio_partido_id, (a.contexto->>'partidoId')::int, enlace.id)
    WHERE a.player_id = ${playerId} AND a.created_at > now() - interval '30 days'
      AND (a.visto_at IS NULL OR a.recordatorio_partido_id IS NOT NULL OR a.contexto IS NOT NULL)
      AND (a.contexto->>'matchId' IS NULL OR EXISTS (SELECT 1 FROM matches m WHERE m.id = (a.contexto->>'matchId')::int))
    ORDER BY a.created_at DESC, a.id DESC`;
  return rows;
}

function ahora(orden, actualizarEn) {
  return { seccion: 'ahora', orden, actualizarEn };
}

function reserva(fila, evento, inicio, vivo, hoy) {
  const segunda = evento === 'reserva:2';
  const abre = inicio - (segunda ? 47 : 48) * HORA;
  if (!vivo || !fila.apuntado || hoy >= abre || (segunda && fila.duracion_min < 120)) return null;
  const desde = abre - 30 * MINUTO;
  const franja = segunda ? 'segunda franja' : 'reserva de pista';
  const texto = `Apertura de la ${franja} el ${FECHA.format(abre)}. Partido del ${partidoDice(fila)}.`;
  const prioridad = hoy >= desde ? ahora(2, abre) : { actualizarEn: desde };
  return { texto, grupo: `reserva:${fila.partido_id}`, ...prioridad };
}

async function puedoOcupar(fila, playerId) {
  return fila.plazas < 4 && fila.espera && !fila.apuntado
    && !await nivelQueFalta(fila, playerId)
    && !await partidoQueSePisa(playerId, fila.empieza_at, fila.duracion_min, fila.partido_id);
}

async function estadoDe(fila, evento, hoy, playerId) {
  const id = fila.partido_id;
  const inicio = +new Date(fila.empieza_at);
  const abierto = id && !fila.cerrado_at && !fila.cancelado_at;
  const vivo = abierto && hoy < inicio;
  if (evento === 'cancelacion') return id && hoy < inicio ? ahora(0, inicio) : null;
  if (evento === 'cambio') return vivo && fila.apuntado ? ahora(0, inicio) : null;
  if (evento === 'plaza') return vivo && await puedoOcupar(fila, playerId) ? ahora(1, inicio) : null;
  if (evento === 'completo') return vivo && fila.apuntado && fila.plazas === 4 ? { actualizarEn: inicio } : null;
  if (evento === 'convocatoria') return vivo ? { actualizarEn: inicio } : null;
  if (evento === 'resultado') {
    if (!abierto || !fila.apuntado || fila.plazas !== 4 || fila.tipo === 'amistoso') return null;
    if (hoy < inicio + fila.duracion_min * MINUTO) return null;
    return { seccion: 'pendientes', orden: 0, texto: `Falta el resultado del partido del ${partidoDice(fila)}.`, grupo: `resultado:${id}` };
  }
  if (['48h', 'reserva:1', 'reserva:2'].includes(evento)) return reserva(fila, evento, inicio, vivo, hoy);
  if (['dia', '2h'].includes(evento)) {
    if (!vivo || !fila.apuntado) return null;
    const texto = `Partido del ${partidoDice(fila)}.`;
    const desde = inicio - 2 * HORA;
    const prioridad = hoy >= desde ? ahora(3, inicio) : { actualizarEn: desde };
    return { texto, grupo: `juego:${id}`, ...prioridad };
  }
  return { orden: evento === 'marcador-cambiado' ? 0 : 1 };
}

export async function avisosGuardados(playerId) {
  const filas = await filasDe(playerId);
  const hoy = Date.now();
  const vistosPorHecho = new Set();
  const items = [];
  for (const fila of filas) {
    const evento = eventoDe(fila);
    const matchId = fila.contexto?.matchId;
    const hecho = matchId ? `marcador:${matchId}` : ['plaza', 'completo', 'cambio', 'cancelacion'].includes(evento)
      ? `${evento}:${fila.partido_id}` : null;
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
