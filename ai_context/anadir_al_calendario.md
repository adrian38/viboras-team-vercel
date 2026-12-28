# «Añadir al calendario» en un partido completo

Fecha: 2026-12-26. Lo pidió Adrián: poder guardar el partido en el calendario
cuando «se cierra», que en el grupo quiere decir que **ya están los cuatro**.
No es `cerrado_at`, que es tener el resultado metido.

## Qué hay

- El botón sale en `/partido` a quien juega, con los cuatro apuntados y antes
  de que empiece. Ranking y amistoso, igual. Un invitado sin cuenta no lo
  tiene: `/amistoso` es otra pantalla.
- También en la tarjeta de `/partidos` («Mis partidos»), desde el 2026-12-28.
  Hasta entonces sólo estaba en `/partido`, y a esa pantalla no llevaba
  ningún enlace de la app para un partido propio: sólo un aviso, el enlace de
  WhatsApp o acabar de crearlo. Ahora la tarjeta tiene además «Ver partido».
- `api/_calendario.js` decide si se puede y compone el evento. `uno` y `mios`
  devuelven `partido.calendario` con dos destinos, o null; `vt-calendario.js` solo elige:
  - **iPhone y iPad**: `/api/partidos?action=calendario&id=N`, un `.ics`.
  - **Lo demás**: Google Calendar con el formulario relleno
    (`calendar/render?action=TEMPLATE`). Sin API de Google ni permisos.
- Es un `<a>` y no un botón con JavaScript, para que ningún navegador lo
  bloquee como ventana emergente.

## El evento es una copia y no se entera de nada

Una vez guardado, la app no lo puede cambiar. De ahí tres decisiones:

- **No lleva los nombres**, solo el enlace al partido: si alguien se borra, el
  calendario seguiría diciendo que juega.
- Los avisos de **cambio de hora o sitio** y de **cancelación** terminan
  recordando que se cambie o se borre en el calendario, solo si el partido
  estaba completo (si no, nadie pudo guardarlo) y no a la lista de espera.
- No hay calendario suscrito (`webcal://`), que sí se actualizaría: Google
  tarda horas en refrescarlo y cada móvil consultaría el servidor sin parar,
  que es lo que ya costó caro con el cron.

Los avisos que dicen que el partido está completo terminan en «Si quieres,
ábrelo y añádelo a tu calendario»: el de «¡Partido completo!» y los de
«te ha apuntado» y «ha apuntado a». Va al final porque
`_avisos-prioridad.js` reconoce los avisos por cómo empiezan.

**Les llega a los cuatro, también a quien lo completa** (Adrián, 2026-12-28),
se apunte él o apunte a otros. Del 2026-11-30 hasta entonces no recibía nada,
porque lo acababa de hacer; con el calendario eso le dejaba sin enterarse de
que ya podía guardarlo. Los cuatro push se titulan «Partido completo».

## Sin comprobar: la app instalada en un iPhone

El `.ics` pide sesión, como el resto del API. En Safari la cookie va; en la
app instalada no se ha probado. Si iOS lo abriera en una ventana aparte sin
la sesión, saldría un 401 en JSON, y el arreglo sería darle al enlace su
propia clave, como `enlace_token` en `amistosos`. No quitar la sesión sin
más: los ids son correlativos y cualquiera vería cuándo y dónde se juega.
