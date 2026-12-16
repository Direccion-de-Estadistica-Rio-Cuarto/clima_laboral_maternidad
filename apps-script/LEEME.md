# Receptor de respuestas en Google Sheets (Apps Script)

`Codigo.gs` recibe cada envío de la encuesta y agrega una fila en la hoja **Respuestas** de una planilla
de Google. No hace falta servidor propio.

## Instalación (una sola vez)

1. Crear una planilla de Google nueva, por ejemplo «Clima laboral Maternidad 2026 · Respuestas».
   Compartirla solo con quienes procesan los datos.
2. En la planilla: **Archivo → Configuración → Zona horaria**: `(GMT-03:00) Buenos Aires`.
3. **Extensiones → Apps Script**. Borrar el contenido de `Código.gs` y pegar el de `apps-script/Codigo.gs`. Guardar.
4. En el editor, elegir la función **`prepararPlanilla`** y tocar **Ejecutar**. Google pide autorizar el
   script con la cuenta institucional: aceptar. Se crea la hoja «Respuestas» con el encabezado.
5. **Implementar → Nueva implementación** → tipo **Aplicación web**:
   - Ejecutar como: **Yo** (la cuenta dueña de la planilla).
   - Quién tiene acceso: **Cualquier usuario** (sin iniciar sesión). Es necesario porque la encuesta es anónima.
     Si la cuenta es de Google Workspace y no aparece esa opción, la tiene que habilitar el administrador del dominio.
6. Copiar la **URL de la aplicación web** (termina en `/exec`) y pegarla en `index.html`:

   ```html
   <form class="encuesta" id="encuesta" … data-endpoint="https://script.google.com/macros/s/…/exec" novalidate>
   ```

7. Comprobar: abrir esa URL en el navegador debe mostrar `{"ok":true,"servicio":"clima-laboral-maternidad-kowalk-2026"}`.
   Después, responder la encuesta una vez y verificar que aparece la fila (borrarla antes de abrir la encuesta al personal).

`probarEnvio` (desde el editor) agrega una fila de prueba con el código `PRUEB2`, para verificar sin usar el formulario.

## Cambios en el script

Después de editar `Codigo.gs` hay que publicar una versión nueva para que el cambio tome efecto:
**Implementar → Gestionar implementaciones → ✏️ → Versión: Nueva versión → Implementar**. Así la URL no cambia.
(Una «Nueva implementación» genera otra URL, y habría que actualizar `data-endpoint`.)

## Qué guarda

- Una fila por respuesta: `codigo`, `fecha` (redondeada a la hora, tal como la manda el formulario),
  `formulario`, `version` y una columna por campo, en el orden del cuestionario (P0 a P29).
- Escalas (Likert 1 a 5, eNPS 0 a 10) como **número**; el resto, con los códigos del formulario (`ns_nc`, `otro`, `carga`…).
- Selección múltiple en una sola celda, separada por ` | ` (por ejemplo `carga | jefatura`).
- Preguntas condicionales que no se mostraron: celda vacía.
- Si llega un campo nuevo (se agregó una pregunta al HTML), se crea su columna al final.

## Resguardos

- **Anonimato**: no se registra la hora de recepción ni datos del navegador; Apps Script no recibe la IP.
  DNI y correos ya llegan enmascarados desde el formulario.
- **Sin duplicados**: si el mismo envío llega dos veces (por ejemplo, un reintento tras cortarse la
  conexión), se reconoce por el `codigo` y no se agrega otra fila.
- **Validación**: se rechaza lo que no venga de esta encuesta (`data-encuesta`), con código o fecha inválidos,
  nombres de campo que no sean del formulario o cuerpos de más de 100 KB.
- **Fórmulas**: un texto libre que empieza con `=`, `+`, `-` o `@` se guarda como texto, no como fórmula.
- Envíos simultáneos: se escriben de a uno (`LockService`).

**Límite**: la URL es pública, así que cualquiera que la tenga puede mandar respuestas que pasen la validación.
Es lo esperable en una encuesta anónima sin inicio de sesión. Conviene revisar códigos repetidos o ráfagas raras
antes de analizar.

## Por qué el formulario envía `text/plain`

`js/encuesta.js` manda el JSON con `Content-Type: text/plain;charset=utf-8`. Con `application/json`, el navegador
haría antes una consulta CORS (`OPTIONS`) que Apps Script no responde, y el envío fallaría. Además, Apps Script
devuelve siempre HTTP 200, así que el formulario lee la respuesta y toma `{"ok": false}` como error.
