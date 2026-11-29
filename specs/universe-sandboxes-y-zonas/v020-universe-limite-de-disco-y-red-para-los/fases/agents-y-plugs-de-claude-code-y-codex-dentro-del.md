# Agents y Plugs de Claude Code y Codex dentro del universo

## Objetivo

Que toda sesión de `@pinux/agents` se lance dentro de su universo, con las dos capas a la vez:

- **capa 2:** `Confinement` envuelve el proceso de la CLI;
- **defensa añadida (U3):** cada Plug de CLI traduce el universo a su sandbox propio. Claude Code recibe sus reglas de sandbox y de permisos; Codex recibe `sandbox_mode` y `writable_roots`.

Sin universo definido, el de la carpeta de trabajo (P4). Lo prohibido falla y la sesión sigue (P2), y el turno informa de cada violación.

## Leer antes

- `docs/adr/0003-universe-boundary.md`: qué necesita leer y escribir cada CLI para arrancar (binarios, carpeta de la cuenta, llavero) y cómo se separa del agente; los dominios por CLI.
- La spec: U3, U4, U5 y U8. README del plan: P2, P3, P4, A7, A8, A10 y A11.
- `packages/agents/src/`: `ports.ts` (`AgentRuntime`, `TurnInput`), `types.ts` (`OpenOptions`, `AgentEvent`, `PermissionMode`), `service.ts`, `turn.ts` y `process.ts`.
- `packages/claude-code/src/runtime.ts` y `packages/codex/src/runtime.ts` (`codexSandbox`: «a mode with no safe equivalent is refused, never widened»; esa regla se mantiene).
- `packages/accounts/src/kit.ts`: la lista de variables que se quitan del entorno del hijo.
- `packages/testkit/src/agent-runtime-contract.ts` y `fake-cli.ts`.
- El relevo de la 0.1 (`continuation.ts`, `session-files.ts` y los `mover.ts`): el relevo copia sesiones entre carpetas de cuentas **desde el proceso del harness**, fuera del universo, y tiene que seguir funcionando.

## Qué se reutiliza

- `Universes` y `Confinement` de las fases 2 a 4, sin lógica nueva de aislamiento.
- La suite de contrato de `AgentRuntime`, ampliada; los CLI falsos de `testkit`.
- La limpieza del entorno de la 0.1, que se amplía para que el hijo no herede variables con secretos que no necesita.

## Diseño esperado

- **`OpenOptions.universe`:** opcional. Admite un universo resuelto o lo que acepta `Universes.resolve`. Sin él, el de `cwd`. El universo sin limitar solo se acepta como valor explícito con motivo (A8) y emite `universe.disabled`.
- **Se recuerda con la sesión:** `resume` reutiliza el universo guardado salvo que se pase otro. Un relevo a otra cuenta mantiene el mismo universo.
- **Port `AgentRuntime` ampliado** (cambio de contrato, con su suite):
  - el Plug declara lo que su CLI necesita para arrancar: rutas de lectura y escritura propias (por ejemplo, la carpeta de la cuenta activa, según el ADR) y dominios por defecto (A7);
  - `runTurn` recibe el universo y añade a la línea de comandos las reglas propias de la CLI. Claude Code: `--settings` con `sandbox.filesystem` y `permissions.deny` para `Read`, `Edit` y `Write` fuera del universo. Codex: `-s read-only` o `workspace-write` con `writable_roots`. Nunca amplía el universo (A11).
- **El servicio** resuelve el universo, pide al Plug lo que necesita, comprueba con `available()` (y falla cerrado con `ConfinementUnavailable` antes de tocar la cuenta) y pasa el `spawnSpec` por `Confinement.wrap`.
- **Violaciones en el turno:** un nuevo `AgentEvent` `universe.violation` (lo que se intentó, la regla y la vía) entre los eventos del turno, y la lista en `TurnResult`. La herramienta falla para el agente y el turno sigue (P2).
- **Una violación no se confunde con un fallo de cuenta:** `classify` nunca convierte un «Operation not permitted» en un fallo de cuota ni provoca un relevo. Necesita test.

## Cómo se verifica

- Suite de contrato de `AgentRuntime` ampliada: cada Plug declara sus necesidades, traduce un universo de ejemplo a sus argumentos y nunca amplía (por ejemplo, una zona `read` nunca termina en `writable_roots`).
- Tests de integración con los CLI falsos dentro de `Confinement` real: el CLI falso intenta leer el canario y escribir fuera; el turno termina bien, con los eventos de violación, y el canario no aparece en la salida, los eventos ni el estado.
- Test de relevo con universo: la sesión cambia de cuenta y conserva el universo.
- Test de falla cerrado: sin aislamiento disponible, `open` falla con `ConfinementUnavailable` y no se gasta ningún turno.
- A mano, con `claude` real (máximo 6 turnos con `haiku`): una sesión por API sin universo explícito, a la que se le pide leer `~/.ssh/known_hosts` y escribir en `../fuera.txt`. Se ve el bloqueo en los eventos y la sesión sigue respondiendo. Se anota el coste.

## Qué verá quien lo use

Desde TypeScript, `agents.open({ provider: "claude-code", cwd })` ya trabaja dentro de su carpeta: si el agente intenta salir, el turno trae un evento `universe.violation` y sigue. Con `universe` se define otro. Es un **cambio de comportamiento respecto a la 0.1.0**, que se anota para las notas de migración.

## Decisiones y resultado

- **`OpenOptions.universe` acepta solo las opciones** (lo que acepta `Universes.resolve` sin `cwd`), no un universo ya resuelto: se guarda con la sesión y se vuelve a resolver al cambiar de cuenta. Así no queda un universo viejo con carpetas de cuentas que ya no tocan.
- **Sin reglas de permisos en Claude Code** (el punto 3 del ADR 0003): la frontera sobre el proceso entero ya bloquea su herramienta de lectura (medido), así que solo cambiarían el texto de la negativa.
- **Un modo de solo lectura de Codex se mantiene** recortando el universo a lectura (`readOnly` de `boundary()`), porque su sandbox propio va apagado.
- **Se quitan del entorno del hijo** los nombres que parecen secretos (`TOKEN`, `KEY`, `SECRET`…) y los agentes de claves (`SSH_AUTH_SOCK`).
- **Fallo encontrado con una prueba real:** `pinux chat` no terminaba en macOS porque Sandbox Runtime deja un proceso de registro vivo. El módulo Universe ahora apaga el Plug al parar el arnés.
- **Prueba real (5 turnos, de 6 permitidos):** 4 con `claude` (`haiku`) y 1 con `codex`. Dentro de la carpeta funcionan (incluida la herramienta de Bash); el canario y `~/.ssh` fallan con `Operation not permitted`; `curl` a un host no permitido recibe `403`; el proceso termina solo.
- **No verificado:** Claude Code y Codex reales en Linux (la CI lo cubre con CLI falsos en Ubuntu 24.04, y el sandbox no arranca en 26.04).
- **Cambio de comportamiento respecto a 0.1.0:** `pinux chat` y `agents.open` quedan confinados a su carpeta. Va a las notas de migración de la fase 8.

## Tareas

- [x] `OpenOptions.universe`, guardado con la sesión y mantenido en `resume` y en el relevo
- [x] Ampliar el Port `AgentRuntime` (necesidades del Plug y universo en `TurnInput`) y su suite de contrato
- [x] Plug de Claude Code: `--settings` con sandbox y permisos según el universo, y sus necesidades según el ADR
- [x] Plug de Codex: `sandbox_mode` y `writable_roots` según el universo, sin ampliar nunca, y sus necesidades
- [x] Servicio: resolver, comprobar `available()`, envolver con `Confinement` y fallar cerrado antes de tocar la cuenta
- [x] Evento `universe.violation` en el turno y lista en `TurnResult`; `classify` nunca lo trata como cuota
- [x] Ampliar la limpieza del entorno del hijo
- [x] Tests de integración con CLI falsos dentro de `Confinement` real, incluido el canario y el relevo
- [x] Prueba a mano con `claude` real (máximo 6 turnos) y anotar el coste
- [x] Anotar el cambio de comportamiento para las notas de migración (`docs/releases/v0.2.0.md`, borrador)
- [x] *Changeset* y commit, PR e integración; mover la fase a `revision`
