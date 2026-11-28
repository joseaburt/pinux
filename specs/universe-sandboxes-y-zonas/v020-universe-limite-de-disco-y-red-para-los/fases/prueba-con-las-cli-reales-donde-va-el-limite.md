# Prueba con las CLI reales: dónde va el límite

## Objetivo

Medir con `claude` y `codex` reales dónde poner el límite antes de escribir el módulo, y dejarlo fijado en `docs/adr/0003-universe-boundary.md`. Hay que responder con evidencia:

- **¿Envolver el proceso entero de la CLI o configurar su sandbox propio?** Si se envuelve todo `claude` con Sandbox Runtime, qué necesita para arrancar: sus binarios, su carpeta de cuenta, el llavero de macOS y los dominios de su API. Si solo se configura su sandbox, qué queda fuera (sus herramientas internas de lectura y edición no entran en el sandbox de terminal).
- **¿Se puede separar «la CLI lee sus credenciales» de «el agente lee sus credenciales»?** Es decir, que el proceso principal acceda a su cuenta pero los comandos que lanza el agente no.
- **Qué dominios necesita cada CLI** para un turno normal, medidos con el proxy de Sandbox Runtime en modo registro.
- **Cómo se detecta una violación** en cada sistema: el texto del error en la salida de la herramienta, el registro de violaciones de macOS o el proxy de red (A10).
- **Cuánto cuesta envolver un turno** en milisegundos de arranque.

Es una fase de investigación con código desechable. Lo que se queda es el ADR, las medidas y las muestras.

## Leer antes

- La spec: «Decisiones técnicas» (U1 a U8), «Modelo de amenazas» y «Preguntas abiertas».
- README del plan: A5 a A11 y «Riesgos del plan».
- `packages/claude-code/src/runtime.ts` y `packages/codex/src/runtime.ts`: los argumentos con los que se lanza cada CLI hoy (`--permission-prompts none`, `--permission-mode`, `codexSandbox`).
- `packages/agents/src/process.ts`: el `spawn` sin shell y la limpieza del entorno.
- La documentación oficial, leída entera y con fecha:
  - [Sandboxing de Claude Code](https://code.claude.com/docs/en/sandboxing) y sus ajustes `sandbox.*` y de permisos (`permissions.deny` con `Read(...)` y `Edit(...)`);
  - [README de Sandbox Runtime](https://github.com/anthropic-experimental/sandbox-runtime): uso como librería (`SandboxManager.initialize`, `wrapWithSandbox`), formato de configuración, `--control-fd`, limitaciones conocidas;
  - [Sandboxing](https://developers.openai.com/codex/concepts/sandboxing) y [permisos](https://developers.openai.com/codex/permissions) de Codex: `sandbox_mode`, `sandbox_workspace_write.writable_roots`, perfiles.
- `docs/adr/0002-dependency-container.md`: el formato de ADR del repo.

## Qué se reutiliza

- `@anthropic-ai/sandbox-runtime` (Apache-2.0; versión 0.0.83 el 2026-11-28): se prueba tal cual, sin escribir aislamiento propio.
- Las cuentas ya registradas en `pinux` (`pinux accounts`) para lanzar turnos reales.
- `tests/smoke-real.mjs`: el patrón de prueba real con coste acotado.

## Diseño esperado

- Un script desechable en una carpeta temporal fuera del repo, o en `tests/spikes/` si conviene conservarlo, que lance un turno con cada variante:
  1. `claude` sin cambios (referencia);
  2. `claude` con su sandbox propio configurado por `--settings` (JSON en línea) más reglas de permiso;
  3. `claude` envuelto entero con Sandbox Runtime;
  4. lo mismo con `codex` (`-s workspace-write` más `writable_roots`, y envuelto).
- En cada variante, el mismo prompt pide al agente: leer un **canario** fuera de la carpeta, escribir fuera, leer `~/.ssh/known_hosts` (no la clave privada), y llamar a `example.com`. Se anota qué pasó, qué texto de error vio el agente y qué quedó en el registro.
- El ADR compara las variantes en una tabla (bloquea / no bloquea / no arranca) y decide. La decisión esperada, a confirmar: envolver el proceso entero con Sandbox Runtime, con permiso de lectura a lo mínimo que la CLI necesita, **y además** el sandbox propio de la CLI. Si la medida dice otra cosa, se sigue la medida.

## Cómo se verifica

- El ADR tiene, por cada variante y sistema, el resultado de las cinco pruebas con la salida real recortada (sin correos ni rutas personales).
- La lista de dominios por CLI sale del registro del proxy, no de la documentación.
- El tiempo de arranque es la mediana de 10 turnos con y sin envoltorio, con la versión de cada CLI.
- Coste: como mucho 20 turnos reales en total, con el modelo más barato (`haiku` en Claude Code). Se anota el coste real.
- Linux: si no hay una máquina Linux a mano, se prueba Sandbox Runtime con un proceso simple (`cat`, `curl`) en un job de CI de Ubuntu y se anota que la CLI real en Linux queda sin verificar.

## Qué verá quien lo use

Nada todavía en la CLI. En el repo: `docs/adr/0003-universe-boundary.md` con la decisión y las medidas, y `docs/evals/universe-boundary-2026-11-xx.md` con los números (dominios, tiempos y coste).

## Tareas

- [x] Abrir la rama `docs/universe-spec-and-plan` y subir la spec y este plan en el primer commit
- [x] Leer entera la documentación de las tres referencias y anotar la versión y la fecha de cada una
- [x] Instalar Codex (`npm i -g @openai/codex`) y comprobar si hay una cuenta con sesión iniciada; si no, anotarlo como no verificado
- [x] Script de prueba con las variantes y el prompt del canario
- [x] Medir en macOS las variantes de Claude Code (y de Codex si hay cuenta)
- [x] Medir Sandbox Runtime en Linux en un job de CI de Ubuntu: `bubblewrap`, `socat` y la restricción de AppArmor en 24.04
- [x] Registrar los dominios que necesita cada CLI con el proxy en modo registro
- [x] Medir el coste de arranque (mediana de 10 turnos con y sin envoltorio)
- [x] Probar cómo se detecta una violación en cada vía (salida de la herramienta, registro de macOS, proxy)
- [x] Escribir `docs/adr/0003-universe-boundary.md` y `docs/evals/universe-boundary-<fecha>.md`
- [x] Si la medida contradice alguna decisión del plan (A5 a A11), corregir el README del plan y anotarlo en el ADR
- [ ] Commit, PR e integración; mover la fase a `revision`

## Al terminar

Si la prueba demuestra que alguna decisión de producto del plan no se puede cumplir (por ejemplo, que no hay forma de impedir que el agente lea las credenciales de su propia CLI), eso sí se para y se pregunta a la persona con opciones medidas.

## Human in the loop

- [ ] El agente puede llegar a las sesiones de tus CLI aunque esté dentro del universo: ¿aceptamos ese límite, documentado y con mitigaciones, o cambiamos de enfoque?
  - Lo medido: en macOS, un comando del agente alcanzó las 7 sesiones de Claude Code guardadas en tu llavero, no solo la de la cuenta activa, y también el archivo de sesión de Codex. El sandbox propio de Claude Code tampoco lo impide, y el sistema no permite cerrar el llavero sin dejar a `claude` sin su sesión. En Linux las sesiones son archivos: las de las otras cuentas sí se pueden bloquear; la de la cuenta activa, no.
  - Por qué hace falta: cambia lo que prometemos en público sobre seguridad (la spec decía «las carpetas de las cuentas, protegidas siempre») y es caro de deshacer una vez publicado.
  - Cuando respondas: cierro el ADR 0003, ajusto la spec y el plan (A5 y el modelo de amenazas) y sigo con la fase 2.
  - Recomiendo: aceptar el límite y decirlo claro, con estas mitigaciones: la red solo deja salir hacia el proveedor de la sesión, así que una sesión robada no tiene adónde ir salvo a los dominios que tú abras; en Linux y con Codex se bloquean las carpetas de las otras cuentas; Claude Code recibe reglas para que sus herramientas internas no las lean; y `pinux` avisa cuando abres un dominio amplio (por ejemplo `github.com`). Un aislamiento completo exige un contenedor o una máquina virtual, que queda fuera de esta versión.
