// Las reglas del Apocalipsis que todavia no son reglas: todo lo que los
// organizadores no han cerrado vive aqui, junto y con su nombre, para que
// cambiarlo sea tocar este fichero y no buscar por el motor.
//
// PROVISIONAL quiere decir eso: lo propone el documento de la modalidad
// (2026-12-03) a falta de que el grupo lo decida. Nada de lo que hay aqui es
// una regla del padel ni una decision de Adrian. Lista completa de lo que
// falta por decidir: ai_context/torneo_apocalipsis.md
//
// Sin base de datos ni HTTP: entran y salen objetos.

// Los dos tamanos que se pueden jugar. Todo lo demas sale de aqui: cuantas
// parejas, cuantas por grupo y cuantas pistas a la vez (una por cada dos
// parejas, porque cada pareja juega un partido por jornada).
export const FORMATOS = {
  16: { jugadores: 16, parejas: 8, porGrupo: 4, pistas: 4 },
  20: { jugadores: 20, parejas: 10, porGrupo: 5, pistas: 5 }
};

export const GRUPOS = ['A', 'B'];

// Jornadas de la fase clasificatoria. El valor inicial es 3 y se admite 4;
// nunca mas que parejas por grupo, porque cada pareja se cruza con las del
// otro grupo y a partir de ahi se repetirian enfrentamientos.
export const JORNADAS_CLASIFICATORIAS = [3, 4];
export const JORNADAS_POR_DEFECTO = 3;

// Despues de la fase clasificatoria hay dos jornadas mas: la de semifinales
// (con los cruces por puestos del resto) y la final.
export const JORNADAS_ELIMINATORIAS = 2;

export const DURACION_POR_DEFECTO = 20;

// PROVISIONAL. Puntos de clasificacion por partido de la fase de grupos.
export const PUNTUACION_PROVISIONAL = { victoria: 3, empate: 1, derrota: 0 };

// PROVISIONAL. Orden de los criterios de desempate dentro de un grupo. No hay
// enfrentamiento directo a proposito: las parejas de un mismo grupo no juegan
// entre si en la fase clasificatoria. Lo que siga empatado lo ordena a mano un
// administrador.
export const DESEMPATES_PROVISIONALES = ['puntos', 'diferencia', 'favor', 'victorias'];

export const CRITERIOS = {
  puntos: { texto: 'Puntos', valor: (f) => f.puntos },
  diferencia: { texto: 'Diferencia de juegos', valor: (f) => f.favor - f.contra },
  favor: { texto: 'Juegos a favor', valor: (f) => f.favor },
  victorias: { texto: 'Partidos ganados', valor: (f) => f.ganados }
};

// Como se cuenta un partido. Hoy solo hay juegos (`timed_games`, el set1 de
// la fila), que es lo que ya apuntan los torneos. El tie-break continuo, el
// punto de oro o el de estrella cambian como se juega el punto, no lo que se
// apunta: si un dia hace falta apuntar otra cosa, entra aqui como otro
// formato y el motor sigue leyendo juegos1/juegos2.
export const MARCADORES = ['juegos'];

// Compara dos filas de clasificacion con una lista de criterios. Negativo si
// `a` va delante.
export function comparaPorCriterios(a, b, criterios) {
  for (const nombre of criterios) {
    const criterio = CRITERIOS[nombre];
    if (!criterio) continue;
    const d = criterio.valor(b) - criterio.valor(a);
    if (d) return d;
  }
  return 0;
}

// PROVISIONAL. Quienes juegan por el 7.º y 8.º con 20 jugadores.
//
// Hay tres candidatas: la perdedora del cruce de terceros, la perdedora del
// de cuartos y la ganadora del de quintos. La regla que llego de los
// organizadores dice que «si se repite la letra del grupo, tiene prioridad la
// pareja mejor clasificada en la liguilla». Se lee asi, sin confirmar:
//
//   - se buscan dos de grupos distintos;
//   - entre las de un mismo grupo pasa la de mejor puesto en la liguilla;
//   - si las tres son del mismo grupo, pasan las dos de mejor puesto.
//
// La que queda fuera juega por el 9.º y 10.º. Los puestos de liguilla de las
// tres son siempre distintos (3.º, 4.º y 5.º de su grupo), asi que esto no
// empata nunca.
//
// Cada candidata es { pareja, grupo, puesto }. Devuelve { elegidas: [x, y],
// fuera: z } con las elegidas en el orden en que llegaron.
export function seleccionPuestos7y8(candidatas) {
  const porPuesto = [...candidatas].sort((a, b) => a.puesto - b.puesto);
  const elegidas = [];
  for (const c of porPuesto) {
    if (elegidas.length < 2 && !elegidas.some((e) => e.grupo === c.grupo)) elegidas.push(c);
  }
  for (const c of porPuesto) {
    if (elegidas.length < 2 && !elegidas.includes(c)) elegidas.push(c);
  }
  const enOrden = candidatas.filter((c) => elegidas.includes(c));
  const fuera = candidatas.find((c) => !elegidas.includes(c));
  return { elegidas: enOrden, fuera };
}
