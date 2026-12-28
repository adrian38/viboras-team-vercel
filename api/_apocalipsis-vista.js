// Lo que ensena /apocalipsis de un torneo: todo calculado aqui, con nombres,
// para que la pantalla solo pinte. Cada numero sale de `matches`, de
// `players` o de la configuracion guardada; los que son un calculo (horario
// previsto, media de la pareja) lo dicen en su nombre.
//
// Detalle: ai_context/torneo_apocalipsis.md
import { CRITERIOS, GRUPOS } from './_apocalipsis-reglas.js';
import { conflictoDeLados, revisarParejas } from './_apocalipsis-parejas.js';
import {
  ESTADOS, PERMITIDAS, clasificacionCerrada, clasificacionDeGrupo, esEliminatoria, estadoDe, faltaEnClasificatoria,
  parejaDelEquipo, problemasParaEmpezar, resultadoDe, rondaDeSemis, rondaFinal
} from './_apocalipsis-motor.js';
import { clasificacionFinal, eliminatoriasDeseadas, nombreDelCruce } from './_apocalipsis-cuadro.js';
import { torneoDe } from './_apocalipsis.js';

// 'HH:MM' mas unos minutos. null si no hay hora de inicio.
export function horaMas(hhmm, minutos) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  if (!m) return null;
  const total = Number(m[1]) * 60 + Number(m[2]) + minutos;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

const ficha = (fichas, id) => fichas.get(id) || { id, nombre: 'Jugador ' + id, rating: null };

function mediaDe(fichas, p) {
  const a = ficha(fichas, p.drive).rating;
  const b = ficha(fichas, p.reves).rating;
  return Number.isFinite(a) && Number.isFinite(b) ? (a + b) / 2 : null;
}

function grupoYCodigo(t, n) {
  for (const letra of GRUPOS) {
    const i = (t.grupos[letra] || []).indexOf(n);
    if (i >= 0) return { grupo: letra, codigo: `${letra}${i + 1}` };
  }
  return { grupo: null, codigo: null };
}

function vistaParejas(t, fichas) {
  const revision = revisarParejas(t.parejas, t.jugadores);
  const parejas = t.parejas.map((p) => ({
    n: p.n,
    ...grupoYCodigo(t, p.n),
    drive: { ...ficha(fichas, p.drive), fueraDeLado: revision.fueraDeLado.includes(p.drive) },
    reves: { ...ficha(fichas, p.reves), fueraDeLado: revision.fueraDeLado.includes(p.reves) },
    media: mediaDe(fichas, p)
  }));
  const medias = parejas.map((p) => p.media).filter(Number.isFinite);
  const diferencia = medias.length ? Math.max(...medias) - Math.min(...medias) : null;
  return { parejas, diferencia, revision };
}

function vistaJugadores(lista, fichas, t) {
  return lista.map((j) => {
    const pareja = t.parejas.find((p) => p.drive === j.id || p.reves === j.id) || null;
    return {
      ...ficha(fichas, j.id),
      lado: j.lado,
      pareja: pareja ? pareja.n : null,
      ...(pareja ? grupoYCodigo(t, pareja.n) : { grupo: null, codigo: null })
    };
  });
}

function equipoConNombres(fichas, equipo) {
  return equipo.map((id) => ({ id, nombre: ficha(fichas, id).nombre }));
}

function fase(t, round) {
  if (!esEliminatoria(t, round)) return 'clasificatoria';
  return round === rondaDeSemis(t) ? 'semifinales' : 'final';
}

function vistaPartido(t, config, fichas, p) {
  const a = parejaDelEquipo(t, p.team1);
  const b = parejaDelEquipo(t, p.team2);
  const r = resultadoDe(t, p);
  const empatado = p.juegos1 !== null && p.juegos1 === p.juegos2;
  return {
    id: p.id,
    pista: p.court,
    pistaClub: (config.pistas || [])[p.court - 1] || null,
    cruce: nombreDelCruce(t, p.round, p.court),
    pareja1: a ? { n: a.n, ...grupoYCodigo(t, a.n) } : null,
    pareja2: b ? { n: b.n, ...grupoYCodigo(t, b.n) } : null,
    team1: equipoConNombres(fichas, p.team1),
    team2: equipoConNombres(fichas, p.team2),
    juegos1: p.juegos1,
    juegos2: p.juegos2,
    gana: r ? r.gana : null,
    empate: Boolean(r && r.empate),
    faltaDesempate: empatado && esEliminatoria(t, p.round) && !r
  };
}

function vistaJornadas(t, config, partidos, fichas) {
  const total = t.jornadas + 2;
  const salida = [];
  for (let r = 1; r <= total; r++) {
    const deLaRonda = partidos.filter((p) => p.round === r);
    salida.push({
      numero: r,
      fase: fase(t, r),
      horario: horaMas(config.horaInicio, (r - 1) * (config.duracion || 0)),
      formada: deLaRonda.length > 0,
      partidos: deLaRonda.map((p) => vistaPartido(t, config, fichas, p))
    });
  }
  return salida;
}

// Lo que ha hecho cada pareja en todo el torneo, eliminatorias incluidas: es
// la tabla de la clasificacion definitiva.
function balanceDe(t, partidos, n) {
  const fila = { jugados: 0, ganados: 0, empatados: 0, perdidos: 0, favor: 0, contra: 0 };
  for (const p of partidos) {
    const r = resultadoDe(t, p);
    if (!r || (r.p1 !== n && r.p2 !== n)) continue;
    const soy1 = r.p1 === n;
    fila.jugados += 1;
    fila.favor += soy1 ? p.juegos1 : p.juegos2;
    fila.contra += soy1 ? p.juegos2 : p.juegos1;
    if (p.juegos1 === p.juegos2) fila.empatados += 1;
    else if (r.gana === n) fila.ganados += 1;
    else fila.perdidos += 1;
  }
  return fila;
}

// `empate`: igualadas en todo y sin orden a mano (no se sombrean como «pasa»).
// `porOrdenar`: ademas, la fase de grupos ya esta jugada y toca ordenarlas.
// Antes, a 0-0 o a media fase, la etiqueta en cada fila y el boton de ordenar
// solo eran ruido: ordenar entonces no decide nada.
function vistaClasificaciones(t, partidos, parejas) {
  const porN = new Map(parejas.map((p) => [p.n, p]));
  const jugada = !faltaEnClasificatoria(t, partidos);
  const salida = {};
  for (const letra of GRUPOS) {
    salida[letra] = clasificacionDeGrupo(t, partidos, letra)
      .map((f) => ({ ...f, porOrdenar: Boolean(jugada && f.empate), pareja: porN.get(f.n) }));
  }
  return salida;
}

function vistaFinal(t, partidos, parejas) {
  const final = clasificacionFinal(t, partidos);
  if (!final) return null;
  const porN = new Map(parejas.map((p) => [p.n, p]));
  return final.map((f) => ({ ...f, pareja: porN.get(f.n), ...balanceDe(t, partidos, f.n) }));
}

function quePuedeSeguir(t, partidos) {
  const cerrada = clasificacionCerrada(t, partidos);
  const conFinal = eliminatoriasDeseadas({ ...t, fases: { semis: true, final: true } }, partidos);
  const semisJugadas = t.fases?.semis && conFinal.fases.final
    && partidos.filter((p) => p.round === rondaDeSemis(t)).every((p) => resultadoDe(t, p));
  return {
    semis: cerrada,
    final: semisJugadas ? { ok: true } : { ok: false, motivo: 'Faltan resultados de la jornada de semifinales.' }
  };
}

function configPublica(config) {
  const campos = ['participantes', 'pistas', 'horaInicio', 'horaFin', 'duracion', 'jornadas', 'precio',
    'metodoParejas', 'metodoGrupos', 'puntuacion', 'desempates', 'marcador'];
  return { ...Object.fromEntries(campos.map((c) => [c, config[c] ?? null])), afectaRanking: false };
}

export function construirVista(evento, partidos, fichas, user) {
  const { config } = evento;
  const t = torneoDe(config);
  const final = clasificacionFinal(t, partidos);
  const estado = estadoDe(t, partidos, Boolean(final));
  const { parejas, diferencia, revision } = vistaParejas(t, fichas);
  const mia = t.parejas.find((p) => user.player_id && (p.drive === user.player_id || p.reves === user.player_id));
  return {
    ok: true,
    evento: { id: evento.id, nombre: evento.nombre, fecha: evento.fecha, rev: Number(config.rev || 0) },
    config: configPublica(config),
    formato: t.formato,
    criterios: (config.desempates || []).map((c) => CRITERIOS[c]?.texto || c),
    estado, estadoTexto: ESTADOS[estado], permitidas: PERMITIDAS[estado],
    problemas: t.iniciado ? [] : problemasParaEmpezar(t),
    jugadores: vistaJugadores(t.jugadores, fichas, t),
    reservas: vistaJugadores(config.reservas || [], fichas, t),
    plazasLibres: Math.max(0, t.formato.jugadores - t.jugadores.length),
    conflictoLados: conflictoDeLados(t.jugadores, t.formato.parejas),
    parejas, diferencia, revision, parejasConfirmadas: Boolean(config.parejasConfirmadas),
    grupos: t.grupos,
    jornadas: vistaJornadas(t, config, partidos, fichas),
    rondas: { semis: rondaDeSemis(t), final: rondaFinal(t) },
    clasificaciones: vistaClasificaciones(t, partidos, parejas),
    siguiente: t.iniciado ? quePuedeSeguir(t, partidos) : null,
    final: vistaFinal(t, partidos, parejas),
    yo: { playerId: user.player_id || null, esAdmin: user.role === 'admin', pareja: mia ? mia.n : null }
  };
}
