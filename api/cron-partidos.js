// El disparador de los recordatorios de partido. Lo llama un cron, no una
// persona: es la unica funcion del proyecto que no exige sesion y la unica
// que no se alcanza desde ninguna pantalla.
//
// Sin CRON_SECRET en el entorno responde 503 y no hace NADA. Es a proposito:
// un endpoint que manda pushes a todo el grupo no puede quedarse abierto
// porque alguien olvidara una variable.
//
// Con ?solo=reservas solo repasa las pistas: es la llamada de la app de
// reservas en cuanto cambia una, para que los demas se enteren al momento
// (ai_context/reservar_pista_desde_un_partido.md).
//
// Detalle: ai_context/recordatorios_y_cron.md
import { timingSafeEqual } from 'node:crypto';
import { sinCache } from './_auth.js';
import { ensurePartidosSchema } from './_partidos.js';
import { pasada } from './_partidos-cron.js';
import { ensureAmistososSchema } from './_amistosos.js';
import { pasada as pasadaDeAmistosos } from './_amistosos-cron.js';
import { cerrarConvocatoriasYaJugadas } from './_resultados-lote.js';
import { recalcularSinRuido } from './_rating.js';
import { ensurePendientesSchema } from './_pendientes.js';
import { cerrarDataApi } from './_permisos.js';
import { repasarReservas } from './_reservas-repaso.js';

// Comparacion en tiempo constante, como las contrasenas: un `===` filtra el
// secreto por el tiempo que tarda en fallar.
function autorizado(req) {
  const esperado = process.env.CRON_SECRET || '';
  if (!esperado) return null;
  const dado = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
  const a = Buffer.from(dado);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  sinCache(res);
  const permiso = autorizado(req);
  if (permiso === null) {
    res.status(503).json({ ok: false, error: 'sin_configurar' });
    return;
  }
  if (!permiso) {
    res.status(401).json({ ok: false, error: 'unauthorized' });
    return;
  }
  try {
    if (req.query?.solo === 'reservas') {
      res.status(200).json({ ok: true, pistas: await repasarReservas() });
      return;
    }
    await ensurePartidosSchema();
    // Antes de la pasada, para que no pida el resultado de una convocatoria
    // que ya lo tiene. Un fallo aqui no para los recordatorios.
    const cerradas = await cerrarConvocatoriasYaJugadas().catch((err) => {
      console.error('Cierre de convocatorias ya jugadas', err);
      return null;
    });
    // Antes de los recordatorios: una reserva que ya no vale no puede callar el
    // aviso de que se abre la pista (ai_context/reservar_pista_desde_un_partido.md).
    const pistas = await repasarReservas().catch((err) => {
      console.error('Repaso de las reservas de pista', err);
      return null;
    });
    const hecho = await pasada();
    // Los amistosos van en sus tablas (ai_context/amistosos.md). Un fallo ahí
    // no tapa lo que ya se mandó de los de ranking.
    const amistosos = await ensureAmistososSchema().then(pasadaDeAmistosos).catch((err) => {
      console.error('Recordatorios de amistosos', err);
      return null;
    });
    // Red de seguridad del rating guardado: lo normal es que se recalcule al
    // meter o editar un resultado, pero si una de esas veces fallo, la tabla
    // se queda vieja y callada. Aqui se vuelve a intentar.
    const rating = await recalcularSinRuido('pasada del cron');
    // La vista que mira el lanzador antes de llamar aqui. Va la ultima y sin
    // tirar la pasada: los recordatorios ya han salido. Si falta, lo dice el
    // lanzador.
    await ensurePendientesSchema().catch((err) => console.error('Vista cron_pendientes', err));
    // Con un null en la respuesta el lanzador sale unhealthy: un permiso
    // abierto no puede quedarse solo en un registro que nadie mira.
    const permisos = await cerrarDataApi().catch((err) => {
      console.error('Permisos de la Data API', err);
      return null;
    });
    res.status(200).json({ ok: true, ...hecho, amistosos, pistas, cerradas, rating, permisos });
  } catch (err) {
    console.error('cron-partidos error', err);
    if (!res.headersSent) res.status(500).json({ ok: false, error: 'server_error' });
  }
}
