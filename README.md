# Shift Happens – app para BUSY Bar

Pomodoro automático dentro de tu horario de trabajo, con avisos para moverte, calendario y un
menú de mini-apps (temporizador, pomodoro manual, cronómetro, respiración guiada…).
Todo se configura desde la barra: **Apps → ShiftHappens → Setup**.

> La app está en inglés (textos de pantalla y menús de Setup). Esta documentación, en español.

## Empezar en 3 pasos

1. `python build.py` → genera `dist/io.github.womzilla.shifthappens.tgz`.
2. Web de la barra `http://<IP>` → pestaña **Apps** → sube el `.tgz`.
3. En **Setup**: tu horario (**Schedule**), los minutos del pomodoro y, si quieres, la URL de tu
   calendario (**Calendar**). Las horas y los textos se editan desde la **web** de la barra
   (en la propia barra se ven de solo lectura).

## Botones

| Dónde estás | OK | Botón superior | Back | Rueda |
|---|---|---|---|---|
| Pantalla normal | abre el **menú** | abre el **resumen** | cierra la app | tarea siguiente / anterior |
| Menú | entra en la opción | entra en la opción | vuelve | elige opción |
| Ajustando minutos / pomodoros | siguiente / arranca | siguiente / arranca | paso anterior | cambia el valor |
| Cronómetro | a cero (en pausa) | empieza / pausa | vuelve al menú | — |
| Calendario | vuelve al menú | vuelve al menú | vuelve al menú | evento siguiente / anterior |
| Respiración | la cierra | la cierra | la cierra | — |
| Aviso de reunión | lo cierra | lo cierra | lo cierra | — |
| Alarma del temporizador | — | **la para** | — | — |

Mantener pulsado Back cierra la app siempre (lo hace la barra).

---

## Pantallas

### Al abrir la app

Una introducción de ~8 s (cada pantalla cuenta su tiempo desde que se ve; cualquier botón la salta):

1. **SHIFT HAPPENS**, con una línea roja que crece debajo (3 s).
2. El **mensaje de inicio**: `WELCOME` por defecto, se cambia en **Texts → Welcome** (2 s).
3. **Tu día**: el pomodoro por el que vas (`5/15`) con la fase y lo que le queda, o, fuera de
   horario, cuándo empiezas (`08:00` / `WED`) (3 s).

Luego, el resumen. El calendario empieza a descargarse nada más abrir, así que suele estar listo.

### Pomodoro (dentro del horario)

```
[ 24:59  chip ]  FOCUS       FOCUS rojo · BREAK verde · LONG azul
[  progreso   ]  14:32       hora · temporizador (morado) · cronómetro (cian), alternando
[             ]  ■ ■ □ □     pomodoros del ciclo (el actual late)
```

- **Arranca y para solo** a las horas de **Schedule**, los días marcados.
- **La chip** se rellena con el progreso de la fase, con relieve (degradado, filo de luz y
  sombra) y la **cuenta atrás grande** con sombra.
- **Cuadrados del ciclo**: los pomodoros hasta la pausa larga. El actual **late**; en el último
  ciclo del día solo salen los que caben.
- **El horario manda**: el último pomodoro se acorta para acabar a la hora de fin. Si quedaría
  más corto que **Shortest last pomodoro**, no se empieza y la pausa anterior dura hasta el fin.
- **Animaciones** (se pueden apagar): brillo que recorre la chip, borde que late, pulso del
  bloque actual y fundido de color al empezar cada fase.
- **Al llegar a 00:00** cambia de fase al momento.
- **Fila de la hora**: si hay varias cosas activas (temporizador en morado, cronómetro en cian,
  hora en gris o en naranja si estás en reunión), se alternan cada 2 s.

### Resumen del día (botón superior)

- Sale también al abrir la app o al cambiar algo en Setup. Otra pulsación lo cierra.
- **Dentro del horario**: una fila con todos los bloques del día (pomodoro rojo 3 px, pausa verde
  1 px, pausa larga azul 2 px). Lo pasado en color, lo pendiente atenuado y el bloque actual
  **late** con un triangulito debajo. Si no cabe, la fila se centra en el bloque actual y se
  difumina por los lados.
- **Abajo**: `5 of 15` (en pausa `5/15 done`). Con calendario, el **próximo evento** fijo en
  amarillo (rota si es largo) y el contador `5/15` pequeño a la derecha; además, una línea
  amarilla sobre la fila marca la hora de cada evento de hoy.
- **Fuera del horario**: nada de pomodoros, solo `NEXT: WED 08:00` y el próximo evento.
- **Countdown**: en el hueco pequeño de la derecha, en naranja (`2d`, `TODAY`), alternando cada
  3 s con el contador de pomodoros; fuera de horario y sin evento, abajo sale su texto.
- Dura 5 s; con un evento, el tiempo de **Calendar & meetings → Event text time** (60 s por defecto).

### Avisos a pantalla completa

Todos los avisos (pausa, trabajo, reunión, agua, pomodoro manual, temporizador, respiración) comparten estilo: degradado del color del aviso, marco fino, título blanco con
sombra (la letra más ancha que cabe) y una línea pequeña debajo con información.

| Aviso | Cuándo | Línea de abajo | Duración |
|---|---|---|---|
| `STAND UP!` verde | al empezar cada pausa (y recordatorios en tiempo libre) | `BREAK 5 MIN` / `TIME TO MOVE` | 15 s |
| `LET'S GO!` rojo | al volver al trabajo | la tarea actual o `POMO 3/15` | 5 s |
| Reunión (ámbar, 💬): título = el evento | X min antes de cada evento con hora | `STARTS IN 4:59` (cada segundo) | Event text time (60 s) |
| Reunión (ámbar, 💬) | al empezar el evento | `STARTS NOW` | 10 s |
| `DRINK WATER` azul, con el vaso | en horario, tras N min sin beber (OK = un vaso) | `3/8 GLASSES` | 10 s |
| `POMODORO DONE` naranja | al acabar un pomodoro manual | `2 POMOS - 50 MIN` | 5 s |
| `TIME'S UP!` morado | al acabar el temporizador | `5 MIN TIMER` / `PRESS START` | hasta pulsar el botón superior |

Cada aviso se configura entero en **Setup → Alerts → Break alert / Work alert** (encenderlo,
texto, icono, posición del icono y sonido), y puede llevar un
icono (ver [Iconos en los avisos](#iconos-en-los-avisos)).

### Fin de jornada y tiempo libre

Mismo estilo que el pomodoro: chip con relieve y la hora en grande.

- **`END`** (naranja, 2 min al acabar la jornada si la app estaba abierta): chip llena y los
  pomodoros del día (`15/15`), con sonido.
- **`FREE`** (azul, hasta la siguiente jornada): a qué hora empiezas y qué día (`08:00` / `WED`,
  o `TODAY`).
- **Recordatorio para moverte** (**Move reminders**): cada N minutos, dentro de una franja
  (por defecto cada 60 min de 09:00 a 21:00), aviso verde con sonido.

---

## Menú de apps (botón OK)

La barra no deja a una app abrir otras, así que estas mini-apps viven dentro de Shift Happens.
El menú se cierra solo a los 20 s sin tocarlo.

| Opción | Qué hace |
|---|---|
| **TIMER** | Temporizador. Rueda: de 1 en 1 hasta 10 min, luego de 5 en 5 (máx. 180). Mientras corre se ve en **morado** en la columna derecha y el menú ofrece `STOP mm:ss`. Al acabar, **alarma** (`TIME'S UP!` con un marco que late y sonido cada 3 s) hasta pulsar el botón superior; el sonido se corta solo a los 5 min. |
| **POMODORO** | Pomodoro manual, a cualquier hora, en 3 pasos con la rueda: cuántos (1-12), minutos de trabajo y de pausa. Cada pomodoro lleva su pausa (también el último) y todas duran lo que elijas, sin pausa larga: 2 pomos de 25/5 = 1 h. Empieza con `LET'S GO!` y funciona como el del horario (avisos y sonidos incluidos); manda sobre el del horario mientras dura. `STOP POMO` lo corta. No cambia tus ajustes de Setup. |
| **TASKS** | Tus tareas (**Setup → Tasks**, hasta 5), una por pantalla: `NOW` la actual, `TODO` pendiente, `DONE` hecha. Rueda = moverse, OK = marcar hecha / deshacer. |
| **CHRONO** | Cronómetro. Botón superior = empezar/pausar, OK = a cero (en pausa). Sigue corriendo en segundo plano (en **cian** en la columna derecha); su pantalla no se cierra sola. |
| **WATER** | Vasos de agua de hoy en un chip que se llena hasta la meta (**Setup → Water**). OK suma un vaso, la rueda corrige. Empieza de 0 cada día. En el menú se ve `WATER 3/8`. |
| **BREATHE** | Respiración en caja: 4 s inspirar · 4 aguantar · 4 soltar · 4 aguantar, 4 rondas (~1 min). Una barra crece y se encoge; al acabar, `WELL DONE`. |
| **DAYS** | Días que faltan para una fecha (**Setup → Menu: DAYS**: texto, día, mes y año; día 0 = apagado). Solo aparece si está configurado. También sale en el **resumen** y en **FREE** (`37d`, alternando con el siguiente día de trabajo). |
| **WORLD** | Hora de otro sitio (**Setup → Menu: WORLD**: nombre y desfase UTC, p. ej. `NYC` y `-05:00`), con la diferencia con tu hora. Solo aparece si está configurado; el horario de verano se cambia a mano. |
| **CALENDAR** | Próximos eventos (hoy y 7 días), uno por pantalla: día/hora arriba (`NOW` en verde si está en curso), título abajo; la rueda pasa de uno a otro. |
| **SUMMARY** | El resumen del día. |

TIMER y POMODORO recuerdan los últimos valores que elegiste.

---

## Tareas

1. Escribe hasta 5 tareas en **Setup → Tasks** (desde la web de la barra).
2. La **tarea actual** es la primera sin hacer. Mientras trabajas se ve en **rosa** arriba a la
   derecha del pomodoro (rotando si es larga); al empezar cada minuto, 5 s con el estado (`FOCUS`).
   También sale debajo del aviso `LET'S GO!`.
3. En la pantalla del pomodoro, la **rueda** pasa a la siguiente o anterior tarea pendiente.
4. En **menú → TASKS** las marcas como hechas con OK. Se recuerdan hasta que cambies su texto.
5. **Hábitos diarios:** enciende **Setup → Tasks → Reset every day** y las marcas se borran cada
   día al cambiar la fecha (beber agua, leer 10 min, estirar...). Apagado, se recuerdan siempre.

La lista sale de Setup, pero está separada del resto (`taskSource` en `main.js`): más adelante
puede venir de un archivo o de Obsidian sin cambiar cómo se ve.

---

## Calendario

1. Pega en **Setup → Calendar & meetings → Calendar URL** (desde la web de la barra) un enlace `.ics` que
   se abra **sin iniciar sesión**:
   - Google Calendar: *Configuración → tu calendario → Dirección secreta en formato iCal*.
   - Outlook: calendario publicado (enlace ICS). iCloud: enlace público (vale `webcal://`).
2. La barra lo descarga al abrir la app y cada 15 min.

Qué hace con él:

- **Resumen**: marcas sobre la fila de hoy y el próximo evento (si hoy ya no queda nada, el primero
  de los 3 días siguientes, `WED 09:30 Daily`, o `nothing in 3 days`).
- **Aviso de reunión**: X min antes (**Meeting alert**, 5 por defecto, 0 = apagado) y al empezar.
- **Pausa por reunión** (solo el **pomodoro manual**): mientras dura un evento la sesión se
  congela y se ve la reunión con su tiempo restante; al acabar sigue donde estaba. El pomodoro
  del horario no se pausa.
- **Hora en naranja** mientras hay un evento en curso: la pequeña en el pomodoro y la grande
  de la chip en FREE/END.
- **Menú → CALENDAR** para repasar la semana.

Entiende repeticiones (diarias, semanales con días, mensuales tipo "el 3.er martes", anuales, con
fin o número de veces), fechas excluidas, ocurrencias movidas o canceladas y horas en UTC.
Los eventos de día completo solo salen como texto (no en la fila). Si algo falla, el resumen lo
dice: `calendar loading...`, `calendar http 404`, `calendar too big`.

---

## Brillo y volumen por franjas

En **Setup → Brightness & volume** cada franja tiene su brillo (`Keep`, `Auto`, 10-100 %) y su volumen
(`Keep`, 0-100 %). `Keep` = no tocar.

| Franja | Cuándo | Por defecto |
|---|---|---|
| Noche | de *Night from* a *Night to* (22:00-07:00) | brillo 10 %, volumen 0 |
| Trabajo | dentro del horario o con un pomodoro manual | Keep |
| Tiempo libre | el resto | Keep |

Solo se cambia al pasar de una franja a otra, así que si tocas el brillo a mano se respeta hasta
la siguiente franja.

---

## Sonidos

La barra solo deja usar 3 sonidos de serie: **Chime: event starts**, **Chime: reminder ends** y
**Click**. Cada sonido está junto a lo que avisa (con **Off**):

| Momento | Dónde | Por defecto |
|---|---|---|
| Empieza la pausa (y recordatorios en tiempo libre) | Alerts → Break alert → Sound | reminder ends |
| Vuelta al trabajo | Alerts → Work alert → Sound | event starts |
| Fin de jornada | Alerts → Day end sound | reminder ends |
| Fin del temporizador (se repite cada 3 s) | Timer → Alarm sound | event starts |
| Aviso de reunión | Calendar & meetings → Meeting sound | event starts |

El volumen es el de la barra (o el de **Brightness & volume** por franjas), salvo la alarma del
temporizador: **Timer → Alarm volume** le da su propio volumen (10-100 %). Al parar la alarma
(botón superior) o a los 5 min vuelve tu volumen. `Keep` = no lo toca.

---

## Ajustes (Setup)

Cada cosa está en un solo sitio: todo lo de un aviso junto, todo lo de reuniones junto.

| Grupo | Ajuste | Por defecto |
|---|---|---|
| **Schedule** | Start / End | 08:00 / 16:00 |
| | Days | lunes a viernes |
| **Pomodoro** | Work / Break / Long break (min) | 25 / 5 / 15 |
| | Long break every | 4 pomodoros |
| | Shortest last pomodoro (min) | 10 |
| **Tasks** | Task 1 … Task 5 | vacías |
| | Reset every day (las tareas como hábitos diarios) | no |
| **Alerts → Break alert** | Show it · Text · Icon · Icon position · Sound | sí · STAND UP! · None · Left · reminder ends |
| **Alerts → Work alert** | Show it · Text · Icon · Icon position · Sound | sí · LET'S GO! · None · Left · event starts |
| **Alerts** | Day end sound | reminder ends |
| **Calendar & meetings** | Calendar URL | vacío = sin calendario |
| | Meeting alert (min before) · Meeting sound | 5 (0 = apagado) · event starts |
| | Event text time (s): resumen con evento y aviso de reunión | 60 |
| | Pause manual pomodoro in meetings | sí |
| **Timer** | Alarm sound · Alarm volume | event starts · Keep |
| **Move reminders** | Move every (min) · From · To | 60 · 09:00 · 21:00 (0 = apagado) |
| **Water** | Daily goal (glasses) · Remind every (min) · Reminder sound | 8 · 60 (0 = apagado) · Click |
| **Brightness & volume** | Brillo y volumen en trabajo / tiempo libre / noche · Night from / to | ver [Brillo y volumen](#brillo-y-volumen-por-franjas) |
| **Display** | Show clock · Big timer (apagado = contador pequeño de la barra) | sí · sí |
| | Animations · Animation speed: **Light** (1 vez/s, junto a la cuenta atrás) o **Smooth** (2 veces/s) | sí · Light |
| **Display → Screen texts** | Focus · Break · Long break | FOCUS · BREAK · LONG |
| | Day over · Off hours · Welcome (mensaje al abrir) | END · FREE · WELCOME |
| **Menu: DAYS** | Text · Day · Month y Year (desplegables) | día 0 = apagado |
| **Menu: WORLD** | Name · UTC offset (`-05:00`, `+05:30`) | vacío = apagado |

Los textos admiten hasta 32 caracteres (48 los avisos) y rotan si no caben; si los dejas vacíos
vuelven al de por defecto. Las fuentes de la barra **no tienen tildes ni emojis**.

---

## Iconos en los avisos

En **Alerts → Break alert / Work alert** cada aviso tiene:

- **Icon**: `None` o un dibujo de 16×16. Lista: vaso de agua, pesas y brazo (dibujos propios de la
  app), café, té, bebida, tomate, manzanas, pizza, hamburguesa, maletín, pila de libros, libro,
  casa, fútbol, baloncesto, tenis, hoja, luna, destellos, check, corazones y caritas.
- **Icon position**: izquierda, derecha o a los dos lados.

El icono va sobre el mismo fondo que el texto, y el texto usa la letra más ancha que cabe en el
hueco que queda (bold → normal → small). Si no cabe, rota, y **el texto que rota va sin sombra**.
Con iconos a los dos lados quedan unas 9 letras: mejor textos cortos. Los emojis escritos en los textos se
quitan, porque las fuentes de la barra no los tienen.

Cada icono lleva una **sombra** (su silueta en negro, 1 px abajo a la derecha). Si la barra
rechazara las sombras, el aviso se redibuja sin ellas; si rechazara el icono, sin icono.

Para añadir un dibujo propio: añádelo en `ALERT_ICONS` de `icons.py` (16×16 en texto), ejecuta
`python icons.py` y ponlo en la lista de `src/appmeta/settings.json` como `my_<nombre>` (máximo 32 opciones).
Las sombras (`src/sh_*.png`) las crea `icons.py`; para las de los iconos de serie hay que pasarle
la carpeta `assets/shared/images/external` del firmware: `python icons.py <carpeta>`.

---

## Límites conocidos

- La app no puede abrir otras apps de la barra ni cambiar sus propios ajustes.
- Las horas y los textos de Setup solo se editan desde la web de la barra.
- Los cambios de Setup tardan **hasta 30 s** en verse (la app pide los ajustes cada 30 s y la hora
  cada minuto, para no cargar la barra; entre medias la cuenta atrás va sola).
- Calendarios muy grandes (más de ~200 KB) pueden dar `calendar too big`.
- El icono del menú de apps se cachea: tras cambiarlo hay que **reiniciar la barra**.
- Una sesión BUSY/CUSTOM activa en la barra tapa lo que dibuja la app.

---

## Desarrollo

```
src/main.js                 código de la app (se ejecuta en la barra)
src/appmeta/settings.json   pantalla de ajustes que genera la barra
src/appmeta/manifest.json   id, nombre, versión y memoria (heap_size_kib: 512)
src/appmeta/icon_*.png      iconos de la app (frontal 8×8 color, trasero 11×11 grises)
src/appmeta/img_*.png       iconos propios de los avisos (16×16) · sh_*.png sus sombras
icons.py                    dibuja los iconos desde pixel art en texto → src/appmeta/
build.py                    tests + busy-cli build → dist/io.github.womzilla.shifthappens.tgz
tools/screenshot.py         capturas 72×16 desde la barra (para el catálogo)
catalog.json                textos y capturas para el catálogo de apps de BUSY (busy-emulator submit)
tests/             tests en Node (barra falsa en tests/harness.js)
TODO.md            hoja de ruta, mejoras e ideas
CLAUDE.md          contexto para Claude Code (trampas de la barra, cómo probar)
```

- `npm install` una vez (instala `busy-cli`, la herramienta oficial). Sube `"version"` en
  `src/appmeta/manifest.json` en cada cambio y ejecuta `python build.py`.
- **Tests**: `node --test tests/*.test.js` (Node 18+, sin instalar nada). `build.py` los pasa antes
  de empaquetar y no genera el `.tgz` si alguno falla (`--skip-tests` para saltarlos).
  - `unit`: horario de pomodoros, sesión manual, anchos de texto, ajustes, calendario.
  - `rules`: lo que la barra rechazaría (sintaxis no soportada, `substr`, ASCII, reglas del
    firmware para `settings.json`, manifest, iconos y sombras, DEFAULTS = settings.json).
  - `scenarios`: la app entera en una barra falsa (reloj, pantalla, sonidos, volumen, botones,
    calendario): jornada, pomodoro manual, alarma, intro, tareas, iconos, reuniones y carga.
- El JS corre en **JerryScript**: `var`, funciones y Promesas (`.then`), sin `async/await`,
  sin `substr`, y el intérprete es lento (el trabajo pesado va por tandas).
- Endpoints locales desde la app: `http://localhost/api/...` (`display/draw`, `apps/settings`,
  `time`, `audio/play`). Detalles y trampas comprobadas en `CLAUDE.md`.
- Docs: https://docs.busy.app/bar/dev/js-apps/build · https://developer.busy.app/javascript-applications.html
