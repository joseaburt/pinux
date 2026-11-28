# Guía de prueba — la terminal `pinux`: cuentas, uso y conversación que sigue en otra cuenta

<!-- qa-launch: {"kind":"terminal","command":"pnpm install --frozen-lockfile && pnpm build && export PATH=\"$PWD/examples/node_modules/.bin:$PATH\" && export PINUX_HOME=\"$(mktemp -d)\" && echo 'pinux listo' && exec \"$SHELL\" -i","ready":"pinux listo","branch":"release/v0.1.0"} -->

## Cómo abrirla

Pulsa «Probar». Se abre una terminal con el comando `pinux` ya disponible. Cuando aparezca el aviso «pinux listo», escribe los comandos de cada paso tal cual. Los datos de `pinux` de esta prueba son temporales: no tocan los que uses de verdad.

## Datos de ejemplo

- Necesitas **dos cuentas de Claude Code ya iniciadas** en esta máquina (cada una en su carpeta, por ejemplo `~/.claude` y `~/.claude-trabajo`).
- Los nombres que usaremos para registrarlas: `uno` y `dos`.
- Frase para la conversación: «Remember this word: PINEAPPLE. Reply only with: ok».
- Pregunta para comprobar la memoria: «Which word did I ask you to remember? Reply only with that word.»

## Pasos

<!-- qa-step:version -->

### Ver la versión

**Haz**

1. Escribe `pinux --version` y pulsa Enter.
   - Sale una sola línea: `0.1.0`.

**Evidencia:** captura de la terminal con la versión

<!-- qa-step:descubrir-cuentas -->

### Descubrir las cuentas de esta máquina

**Haz**

1. Escribe `pinux accounts discover` y pulsa Enter.
   - Aparece una lista con una entrada por carpeta de cuenta, con el texto `claude-code` y `signed in` o `signed out`.
   - Debajo de cada carpeta aparece una línea que empieza por `pinux accounts add claude-code` y termina con `--dir` y la ruta de esa carpeta.

**Evidencia:** captura de la lista

<!-- qa-step:anadir-dos-cuentas -->

### Añadir dos cuentas que ya tienen sesión

**Haz**

1. Elige dos carpetas con `signed in` de la lista anterior.
2. Escribe `pinux accounts add claude-code uno --dir ` seguido de la ruta de la primera carpeta y pulsa Enter.
   - Sale `Registered claude-code-uno (` con la ruta de esa carpeta y `).`
   - Sale la línea `Signed in:` con un correo con asteriscos, por ejemplo `a******@example.com`, y el plan.
3. Escribe `pinux accounts add claude-code dos --dir ` seguido de la ruta de la segunda carpeta y pulsa Enter.
   - Sale `Registered claude-code-dos (` con la ruta de esa carpeta y `).`

**Evidencia:** captura de las dos altas

<!-- qa-step:ver-uso -->

### Ver el estado y el uso de las cuentas

**Haz**

1. Escribe `pinux accounts` y pulsa Enter.
   - La primera línea de la tabla tiene los nombres de columna `#`, `ACCOUNT`, `STATE`, `5H`, `7D`, `DATA` y `SESSIONS`.
   - Hay dos filas, `claude-code-uno` y `claude-code-dos`, las dos con `ready` en la columna STATE.
   - Las columnas 5H y 7D muestran un porcentaje y cuánto falta para que se reinicie, por ejemplo `15% 2h46`.
   - Debajo de la tabla, cada cuenta aparece con su correo con asteriscos y su plan.
   - Ninguna línea se sale del ancho de la ventana.

**Evidencia:** captura de la tabla

<!-- qa-step:conversacion-dos-turnos -->

### Conversar dos turnos recordando lo anterior

**Haz**

1. Escribe `pinux chat --model haiku` y pulsa Enter.
2. Escribe `Remember this word: PINEAPPLE. Reply only with: ok` y pulsa Enter.
   - Aparece la respuesta `ok`.
3. Escribe `Which word did I ask you to remember? Reply only with that word.` y pulsa Enter.
   - Aparece la respuesta `PINEAPPLE`.
4. Escribe `/exit` y pulsa Enter.
   - Sale una línea que empieza por `Session:` con un identificador largo y, entre paréntesis, `resume with: pinux chat --resume` seguido del mismo identificador.
5. Copia ese identificador: lo usarás en los pasos siguientes.

**Evidencia:** captura de la conversación y del identificador

<!-- qa-step:ver-tokens -->

### Ver los tokens gastados

**Haz**

1. Escribe `pinux usage --tokens` y pulsa Enter.
   - Aparece un bloque por cuenta, con `5 h:`, `7 d:` y `data:`.
   - La cuenta que acaba de conversar muestra una tabla con las columnas `MODEL`, `INPUT`, `OUTPUT`, `CACHE READ` y `CACHE WRITE` y una fila con el modelo usado.
   - La otra cuenta muestra `tokens: none recorded yet`.

**Evidencia:** captura del uso

<!-- qa-step:relevo-por-pausa -->

### Pausar una cuenta y ver que la conversación sigue en la otra

**Haz**

1. Escribe `pinux accounts pause claude-code-uno` y pulsa Enter.
   - Sale `claude-code-uno is paused until you run: pinux accounts resume claude-code-uno.`
2. Escribe `pinux chat --resume ` seguido del identificador copiado y ` --model haiku`, y pulsa Enter.
3. Escribe `Which word did I ask you to remember? Reply only with that word.` y pulsa Enter.
   - Aparece primero la línea `Switched account: claude-code-uno → claude-code-dos. This reply may be slower and use more tokens.`
   - Después aparece la respuesta `PINEAPPLE`: la conversación se acuerda de lo anterior en la otra cuenta.
4. Escribe `/exit` y pulsa Enter.
   - Sale la línea `Session:` con el mismo identificador de antes.

**Evidencia:** captura del aviso de cambio de cuenta y de la respuesta

<!-- qa-step:ver-sesiones -->

### Ver y retomar la sesión

**Haz**

1. Escribe `pinux sessions` y pulsa Enter.
   - Aparece una tabla con las columnas `SESSION`, `PROVIDER`, `ACCOUNT`, `WHEN`, `FOLDER` y `TITLE`.
   - Hay una fila con el identificador copiado, `claude-code` y `claude-code-dos` como cuenta.
2. Escribe `pinux chat --resume ` seguido del identificador y pulsa Enter.
3. Escribe `Which word did I ask you to remember? Reply only with that word.` y pulsa Enter.
   - Aparece la respuesta `PINEAPPLE`, sin ningún aviso de cambio de cuenta.
4. Escribe `/exit` y pulsa Enter.

**Evidencia:** captura de la tabla de sesiones

<!-- qa-step:todas-pausadas -->

### Con todas las cuentas pausadas, el mensaje dice cuándo vuelve la primera

**Haz**

1. Escribe `pinux accounts pause claude-code-dos --until 23:59` y pulsa Enter.
   - Sale `claude-code-dos is paused until 23:59.`
2. Escribe `pinux accounts` y pulsa Enter.
   - La cuenta `claude-code-uno` muestra `paused` y la cuenta `claude-code-dos` muestra `paused until 23:59`.
3. Escribe `pinux chat` y pulsa Enter.
   - Sale `Error: No claude-code account is available right now. The first one comes back at 23:59.`
4. Escribe `echo $?` y pulsa Enter.
   - Sale `75`.

**Evidencia:** captura del mensaje y del número 75

<!-- qa-step:quitar-cuenta -->

### Quitar una cuenta sin borrar su carpeta

**Haz**

1. Escribe `pinux accounts resume claude-code-dos` y pulsa Enter.
   - Sale `claude-code-dos is back.`
2. Escribe `pinux accounts remove claude-code-dos --yes` y pulsa Enter.
   - Sale `Removed claude-code-dos. Its folder was not deleted:` seguido de la ruta de la carpeta.
3. Escribe `ls -d ` seguido de esa ruta y pulsa Enter.
   - Sale la misma ruta: la carpeta sigue existiendo.
4. Escribe `pinux accounts` y pulsa Enter.
   - La tabla ya no tiene la fila `claude-code-dos`.

**Evidencia:** captura de la baja y de la carpeta

## Decisiones

- **Pausar una cuenta mueve la conversación a la otra, con aviso**: la spec decía que el relevo debía verse y avisar de que ese turno puede tardar y gastar más; se prueba con una pausa porque un límite de verdad no se puede forzar.
- **Los correos salen con asteriscos**: es lo seguro por defecto para capturas; con `--show-email` se ven enteros.
- **La hora de vuelta es la hora local de la terminal**: así coincide con la que muestra `pinux accounts`.
- **Quitar una cuenta nunca borra su carpeta**: borrar una carpeta de la persona no se puede deshacer.
