import { sql } from './_sql.js';
import { nivelQueFalta, partidoQueSePisa } from './_partidos.js';
import { partidoDice } from './_partidos-avisos.js';
import { ensureAmistososSchema, amistosoQueSePisa, PRIMER_ID } from './_amistosos.js';

// Otro partido mío a esa hora, de cualquier tipo: un aviso de plaza libre que
// apuntarse rechazaría no debe salir. Los ids no se cruzan (amistosos desde
// 1.000.000), así que el mismo `exceptoId` sirve para las dos tablas.
async function otroQueSePisa(playerId, empieza, duracion, exceptoId) {
  return await partidoQueSePisa(playerId, empieza, duracion, exceptoId)
    || ensureAmistososSchema().then(() => amistosoQueSePisa(playerId, empieza, duracion, exceptoId));
}

const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;
const FECHA = new Intl.DateTimeFormat('es-ES', {
  timeZone: 'Europe/Madrid', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
});

export function eventoDe(fila) {
  if (fila.contexto?.evento) return fila.contexto.evento;
  if (fila.recordatorio_partido_id || fila.convocatoria_enlazada) {
    return eventoDeRecordatorio(fila.texto) || eventoDeConvocatoria(fila.texto);
  }
  if (fila.enlace === '/partidos' && esRecordatorioResultado(fila.texto)) return 'resultado-sin-convocatoria';
  if (fila.enlace !== '/history' || !fila.texto.endsWith('. Compruébalo.')) return null;
  if (fila.texto.includes(' metió el resultado de vuestro partido del ')) return 'marcador-publicado';
  if (fila.texto.includes(' cambió el resultado de vuestro partido del ')) return 'marcador-cambiado';
  return null;
}

// Los avisos que se guardaron antes de añadir contexto sólo se reconocen
// cuando el enlace y el texto coinciden con lo que escribía su emisor.
function esRecordatorioResultado(texto) {
  return texto.startsWith('¿Qué tal ayer? Meted el resultado del partido del ');
}

function eventoDeRecordatorio(texto) {
  if (esRecordatorioResultado(texto)) return 'resultado';
  if (texto.startsWith('Dentro de 30 min se abre la segunda franja,')) return 'reserva:2';
  if (/^(Dentro de 30 min |(?:Hoy|Mañana) a las \d{2}:\d{2} )se abre la reserva /.test(texto)) return 'reserva:1';
  if (/^(Hoy jugáis:|Mañana jugáis:|En 2 horas:)/.test(texto)) return 'dia';
  return null;
}

function eventoDeConvocatoria(texto) {
  if (texto.startsWith('Ha quedado una plaza libre en el partido del ')) return 'plaza';
  if (texto.startsWith('¡Partido completo!')) return 'completo';
  if (texto.includes(' ha cancelado el partido del ') ||
      texto.endsWith('se ha cancelado: no queda nadie apuntado.')) return 'cancelacion';
  return 'convocatoria';
}

async function filasDe(playerId) {
  const { rows } = await sql`
    SELECT a.id, a.texto, a.enlace, a.created_at, a.visto_at, a.contexto, a.recordatorio_partido_id,
      p.id AS partido_id, enlace.id AS convocatoria_enlazada,
      p.empieza_at, p.duracion_min, p.tipo, p.sede, p.sede_libre, p.niveles,
      p.cerrado_at, p.cancelado_at,
      EXISTS (
        SELECT 1 FROM partidos_previstos siguiente
        JOIN partido_plazas plaza ON plaza.partido_id = siguiente.id
        WHERE plaza.player_id = a.player_id AND siguiente.id <> p.id
          AND siguiente.created_at >= p.cancelado_at
          AND siguiente.empieza_at = p.empieza_at AND siguiente.duracion_min = p.duracion_min
          AND siguiente.sede = p.sede AND siguiente.sede_libre IS NOT DISTINCT FROM p.sede_libre
      ) AS tuvo_relevo,
      (SELECT count(*)::int FROM partido_plazas pl WHERE pl.partido_id = p.id) AS plazas,
      EXISTS (SELECT 1 FROM partido_plazas pl WHERE pl.partido_id = p.id AND pl.player_id = a.player_id) AS apuntado,
      EXISTS (SELECT 1 FROM partido_espera e WHERE e.partido_id = p.id AND e.player_id = a.player_id) AS espera,
      EXISTS (SELECT 1 FROM partido_espera e WHERE e.partido_id = p.id AND e.player_id = (a.contexto->>'esperaId')::int) AS sigue_esperando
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

// Las dos reglas de `apuntarme` que dependen de la persona: su nivel y no
// tener otro partido a esa hora. Que quede plaza lo mira quien llama.
export async function puedeEntrar(partido, partidoId, playerId) {
  return !await nivelQueFalta(partido, playerId)
    && !await otroQueSePisa(playerId, partido.empieza_at, partido.duracion_min, partidoId);
}

async function hayPlazaParaMi(fila, playerId) {
  return fila.plazas < 4 && !fila.apuntado && puedeEntrar(fila, fila.partido_id, playerId);
}

// Si el jugador pasó a una convocatoria nueva para la misma franja y sede,
// la cancelación anterior sigue en el historial incluso si la nueva se cancela.
async function cancelacion(fila, inicio, playerId) {
  if (fila.tuvo_relevo) return { texto: `Convocatoria anterior. ${fila.texto}`, actualizarEn: inicio };
  const otro = await otroQueSePisa(playerId, fila.empieza_at, fila.duracion_min, fila.partido_id);
  return otro ? { actualizarEn: inicio } : ahora(0, inicio);
}

export async function estadoDe(fila, evento, hoy, playerId) {
  const id = fila.partido_id;
  const inicio = +new Date(fila.empieza_at);
  const abierto = id && !fila.cerrado_at && !fila.cancelado_at;
  const vivo = abierto && hoy < inicio;
  if (evento === 'cancelacion') return id && hoy < inicio ? cancelacion(fila, inicio, playerId) : null;
  if (evento === 'cambio') return vivo && (fila.apuntado || fila.espera) ? ahora(0, inicio) : null;
  if (evento === 'plaza') return vivo && fila.espera && await hayPlazaParaMi(fila, playerId) ? ahora(1, inicio) : null;
  // Alguien a quien sigo abrio el partido o entro (api/_seguir.js): solo
  // mientras yo tambien pueda.
  if (evento === 'seguido') return vivo && await hayPlazaParaMi(fila, playerId) ? { actualizarEn: inicio } : null;
  if (evento === 'completo') return vivo && fila.apuntado && fila.plazas === 4 ? { actualizarEn: inicio } : null;
  // Mientras siga esperando quien lo dice y siga lleno: con hueco ya no hace
  // falta decir a nadie que puede irse.
  if (evento === 'espera') return vivo && fila.apuntado && fila.plazas === 4 && fila.sigue_esperando ? { actualizarEn: inicio } : null;
  // Como acabo la reserva de su pista (`_reservas-repaso.js`).
  if (evento === 'pista') return vivo && fila.apuntado ? { actualizarEn: inicio } : null;
  if (evento === 'convocatoria') return vivo ? { actualizarEn: inicio } : null;
  if (evento === 'resultado') {
    // Un amistoso de sus tablas (fase 4) tiene resultado que apuntar; uno
    // viejo de `partidos_previstos`, no.
    const deSusTablas = id >= PRIMER_ID;
    if (!abierto || !fila.apuntado || fila.plazas !== 4 || (fila.tipo === 'amistoso' && !deSusTablas)) return null;
    if (hoy < inicio + fila.duracion_min * MINUTO) return null;
    const texto = deSusTablas ? `Falta apuntar cómo quedó el amistoso del ${partidoDice(fila)}.` : `Falta el resultado del partido del ${partidoDice(fila)}.`;
    return { seccion: 'pendientes', orden: 0, texto, grupo: `resultado:${id}` };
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
    const hecho = matchId ? `marcador:${matchId}` : ['plaza', 'completo', 'cambio', 'cancelacion', 'seguido'].includes(evento)
      ? `${evento}:${fila.partido_id}` : null;
    if (hecho && vistosPorHecho.has(hecho)) continue;
    if (hecho) vistosPorHecho.add(hecho);
    const caducaEn = evento === 'resultado-sin-convocatoria' ? +new Date(fila.created_at) + DIA : undefined;
    const estado = await estadoDe(fila, evento, hoy, playerId);
    if (!estado) continue;
    const accionVigente = estado.seccion === 'pendientes' ||
      (estado.seccion === 'ahora' && evento !== 'cambio' && evento !== 'cancelacion');
    if (fila.visto_at && !accionVigente) continue;
    items.push({
      tipo: 'aviso', id: fila.id, clave: `aviso:${fila.id}`, cuando: fila.created_at,
      enlace: fila.enlace, texto: fila.texto, seccion: 'otros', orden: 1, caducaEn, ...estado,
      marcarVisto: !accionVigente
    });
  }
  return items;
}
