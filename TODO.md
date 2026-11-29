# TODO – Shift Happens (app para BUSY Bar)

Objetivo: un `.tgz` que cualquiera instala desde **Apps** en la web de la barra y configura desde **Apps → ShiftHappens → Setup**, sin tocar código.

## Fase 1 – App base, funciona sola (sin PC) ✅
- [x] Ajustes en la barra (`settings.json`): hora de inicio, hora de fin, días de la semana
- [x] Ajustes de pomodoro: minutos de trabajo, minutos de pausa, pausa larga y cada cuántos pomodoros
- [x] Pomodoro automático que arranca solo a la hora de inicio y para a la hora de fin
      (el último pomodoro se ajusta a la hora de fin)
- [x] Aviso "Levántate" en cada pausa (texto en verde) + aviso al volver al trabajo (rojo), configurables
- [x] Mensaje de fin de jornada y pantalla "Fuera de jornada"

## Fase 2 – Que se note y se maneje desde la barra ✅
- [x] Sonido al empezar la pausa y al volver al trabajo (Setup → Alerts → … → Sound, con Off)
- [x] Cuenta atrás que se actualiza sola cada segundo (letra grande propia; la nativa queda como opción)
- [x] Extra: botón superior → resumen del día (pomodoros y descansos, con el bloque actual)

- [x] Botón OK → menú dentro de la app con temporizador (rueda para los minutos)
- [x] Recordatorio para moverse en el tiempo libre (cada N min, en una franja)
- [x] Menú: pomodoro manual a cualquier hora (cuántos, trabajo y pausa con la rueda)

Descartado: saltar la pausa con OK y pantalla trasera "Concentrado / En pausa".

## Fase 3 – Tareas de Obsidian (en marcha)
- [x] Sistema de tareas en la app: tarea actual, rueda para cambiar, menú TASKS para marcarlas
      (fuente de hoy: 5 campos en Setup; la fuente está separada para cambiarla luego)
- [ ] Ajuste opcional "IP del PC" (vacío = sin tareas)
- [ ] Servidor de tareas en el PC (lee `⚠️/Kanban/Tareas`: Doing → Diarias pendientes → To Do)
- [x] Mostrar la tarea actual durante el pomodoro (rosa, arriba a la derecha) y en `LET'S GO!`
- [ ] Pulsación larga en OK: marcar la tarea como hecha (escribe `estado: ✅ Done` en la nota)
- [ ] Arranque automático del servidor al encender Windows

## Fase 4 – Extras
- [x] Calendario `.ics` en el resumen: eventos de hoy sobre la fila y próximo evento
- [x] Pausar el pomodoro manual mientras hay una reunión (el del horario sigue)
- [x] Rueda en el pomodoro: pasar a la tarea siguiente o anterior
- [ ] Resumen del día: pomodoros hechos y tareas cerradas
      (ya hay resumen de pomodoros planificados/hechos; faltan las tareas → Fase 3)
- [x] Icono propio para el menú de apps (tomate + calendario, `icons.py`)
- [ ] Publicar la app (GitHub / catálogo) para que la instale cualquiera
- [x] Extra: pantalla con relieve, brillo animado, pulso del bloque actual, fundido entre fases
- [x] Extra: textos configurables (rotan si son largos), app en inglés
- [x] Iconos en los avisos: desplegable en Setup (31: 3 dibujos propios + 28 de serie), a uno o
      a los dos lados, con sombra

## Mejoras pendientes
- [x] Mejorar la transición de **Break alert** con icono: el icono (p. ej. el tomate) se ve
      grande sobre un recuadro negro y es lo único que se aprecia; el texto no rota
- [x] Mejorar la pantalla de fin del temporizador (`TIME'S UP!`)
- [x] Avisos con un mismo estilo (pausa, trabajo, pomodoro hecho, temporizador, respiración):
      título con sombra en la letra más ancha que cabe + línea de información debajo
- [x] Volumen propio para la alarma del temporizador (vuelve el tuyo al pararla)
- [x] Setup reorganizado: cada cosa en un solo sitio (Alerts, Calendar & meetings, Timer…)
- [x] Rendimiento: menos peticiones a la barra, cuenta atrás al segundo, ajuste Animation speed
- [x] Tests (`node --test tests/*.test.js`, barra falsa); `build.py` no empaqueta si fallan
- [x] **Avisos de reunión** con el estilo común: el evento de título, `STARTS IN 4:59` debajo, icono 💬
- [ ] Refactor por fases: dividir `main.js` en archivos (los junta `build.py`), `DEFAULTS` desde
      `settings.json`, pantallas como objetos, estado agrupado

## Ideas para el menú de apps
- [x] **Cronómetro**: contar hacia arriba; botón superior = empezar/pausar, OK = a cero
- [x] **Aviso de reunión**: 5 min antes de un evento del calendario, `MEETING IN 5` con
      sonido y cuenta atrás (enlaza con "pausar el pomodoro durante una reunión")
- [x] **Respiración guiada**: barra que crece y se encoge (4 s inspirar · 4 aguantar ·
      4 soltar) durante 1-3 min; opcional en cada pausa larga
- [ ] **Estadísticas**: pomodoros hechos hoy y en la semana, racha de días (memoria de la barra)
- [x] **Agua**: menú WATER (OK suma un vaso), meta diaria y aviso en horario si llevas rato sin beber
- [ ] **Tiempo (meteo)**: próximas horas y aviso de lluvia al salir (servicio gratis sin clave)
- [x] **Hábitos diarios**: hecho con las tareas + **Reset every day** (v1.35.0)
- [x] **Brillo automático** y **volumen por franjas** (trabajo / tiempo libre / noche)
- [x] **Cuenta atrás a una fecha** (menú DAYS y en FREE)
- [x] **Reloj de otra zona horaria** (menú WORLD)
- [ ] **Modo BUSY automático**: activar el estado BUSY de la barra en los pomodoros y reuniones
      (probar antes cómo convive con lo que dibuja la app)
- [x] **Tarea actual**: tareas escritas en Setup durante el pomodoro (las de Obsidian → Fase 3)
