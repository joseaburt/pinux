# v0.1.0 — Núcleo, Accounts y relevo de sesiones

> Visión general del plan. Lo escribe y lo lee el agente; la app solo lo muestra.

## Qué entrega (release 0.1.0)

La primera versión publicable de `base-harness`. Sirve para demostrar que la arquitectura aguanta con dos proveedores reales.

**Entra:**

- `@pinux/harness`, el núcleo: contenedor, contrato de módulo, Ports y Plugs, eventos, errores, configuración y estado.
- `@pinux/accounts`:
  - añadir, quitar, activar, ordenar y pausar cuentas;
  - el uso de las ventanas de 5 h y 7 días;
  - el uso en tokens por modelo (leerlo y fijarlo);
  - el reparto entre cuentas y sus enfriamientos.
- `@pinux/agents` (mínimo): sesiones por turnos con un agente CLI. Cuando la cuenta de la sesión se agota, la sesión sigue en otra cuenta del mismo proveedor (**Relay**).
- `@pinux/claude-code` y `@pinux/codex`: los Plugs de cada proveedor.
- `@pinux/cli`: el comando `pinux` (cuentas, uso, `pinux chat`).
- Documentación, ejemplos ejecutables y la publicación en npm con el scope `@pinux`.

**No entra** (va en otras versiones, según el catálogo de la spec):

- Universe (0.2.0) y Memory (0.3.0).
- Model Router.
- Plugs por API key e instalación bajo demanda.
- REST y SDK.
- Skills, MCP, Self-Improvement e Integraciones.
- Pasar una sesión de un proveedor a otro.
- Envolver la interfaz interactiva oficial de `claude` o `codex`: eso ya lo hace `ak-claude`.

## Cómo se verá

Una persona con dos cuentas de Claude Code en su máquina:

1. `pinux accounts add claude-code trabajo --dir ~/.claude-trabajo` registra una cuenta que ya tiene la sesión iniciada. Sin `--dir`, crea la carpeta y abre el login del propio CLI.
2. `pinux accounts` muestra cada cuenta con su estado, el uso de 5 h y de 7 días, cuándo se reinicia cada ventana y la antigüedad del dato. Es la información de las capturas de `agent-kanban`, en la terminal.
3. `pinux chat` abre una conversación con la cuenta que toca. Si esa cuenta se agota, o la persona la pone en pausa, el siguiente turno sigue **la misma conversación** en otra cuenta. La CLI avisa de que ese turno puede tardar más y gastar más.
4. Lo mismo se hace desde TypeScript, con unas 15 líneas (`examples/`).

## Decisiones tomadas

**Con la persona (2026-11-28):**

| # | Decisión |
| --- | --- |
| P1 | El comando se llama **`pinux`**. |
| P2 | Las sesiones se usan desde la **API por turnos** y, en la terminal, con un **`pinux chat` sencillo**. No se envuelve la interfaz interactiva oficial. |
| P3 | La 0.1.0 **se publica en npm** con el scope `@pinux`. La persona crea la organización y da acceso de publicación. La última fase lo deja todo listo y solo se para en ese paso. |
| P4 | Lo que viene de la spec: núcleo + Accounts; suscripciones solo para uso personal; Universe en la 0.2.0 y Memory en la 0.3.0. |

**Del agente** (cuestan poco de cambiar; se pueden rebatir):

| # | Decisión | Por qué |
| --- | --- | --- |
| A1 | Una cuenta se añade de dos maneras: se crea una carpeta nueva y se abre el login del CLI, o se registra una carpeta que ya tiene sesión iniciada | Es el flujo de `agent-kanban`, ya probado, y no toca credenciales |
| A2 | La cuenta por defecto (`~/.claude`, `~/.codex`) solo se usa si se registra. Al registrarla, su entorno **no** lleva `CLAUDE_CONFIG_DIR` ni `CODEX_HOME` | La persona decide qué cuentas se usan. Si se pone `CLAUDE_CONFIG_DIR` en la carpeta por defecto, `.claude.json` cambia de sitio y cambia la clave del llavero (D-J de `model-routing`) |
| A3 | Quitar una cuenta solo la da de baja. Nunca se borra su carpeta | Borrar una carpeta de la persona no se puede deshacer |
| A4 | Pausar una cuenta hasta una hora es una función normal (`pinux accounts pause`) | Sirve para reservar una cuenta, y permite ver un relevo real sin esperar a que una cuenta se agote de verdad |
| A5 | El uso de Codex se lee de sus sesiones locales (`rate_limits` en las *rollouts*: ventanas de 300 y 10 080 minutos) | Comprobado en esta máquina el 2026-11-28. En `agent-kanban` sale como «no disponible» |
| A6 | Se soportan macOS y Linux. Windows no queda garantizado en la 0.1 | La CI se ejecuta en los dos. Windows se puede añadir después sin romper nada |
| A7 | Los datos del harness viven en `~/.pinux`, cambiable con `PINUX_HOME` o por opción | Carpeta propia, separada de `~/.agent-kanban` |
| A8 | Los mensajes de la CLI y de error van en inglés | Regla del repo: los errores y la documentación técnica, en inglés. El público de npm es internacional |
| A9 | Un paquete privado `@pinux/testkit` con las suites de contrato y los CLI falsos | Spring tiene `spring-test`. Más adelante se podrá publicar para quien escriba sus propios Plugs |

## Arquitectura de la versión

Qué ofrece cada módulo (Port in), qué necesita de fuera (Port out) y qué lo implementa (Plug). Los nombres son orientativos y se fijan en la fase 2.

| Módulo | Port in (lo que ofrece) | Port out (lo que necesita) | Plugs en la 0.1 |
| --- | --- | --- | --- |
| `harness` | `Harness.create/get/stop`, eventos | `StateStore` | Archivos en `~/.pinux` |
| `accounts` | `Accounts` (registro, uso, tokens), `AccountPool` | `AccountProvider`, `UsageReader`, `StateStore` | `claude-code`, `codex` |
| `agents` | `Agents` (abrir y retomar sesiones, `send`) | `AgentRuntime`, `SessionMover`, `Accounts`, `AccountPool` | `claude-code`, `codex` |
| `cli` | — (es un Plug de entrada) | `Accounts`, `Agents` | — |

Cómo dependen los paquetes entre sí. Las flechas son imports permitidos; el chequeo de arquitectura rechaza cualquier otro:

```mermaid
flowchart LR
  cli --> agents --> accounts --> harness
  cli --> accounts
  plugs["claude-code · codex"] --> agents
  plugs --> accounts
```

## Orden y dependencias entre fases

```mermaid
flowchart LR
  F1["1 Andamiaje"] --> F2["2 Núcleo"] --> F3["3 Registro"]
  F3 --> F4["4 Uso"]
  F3 --> F5["5 Reparto"]
  F4 --> F6["6 Sesiones"]
  F5 --> F6
  F6 --> F7["7 Relay"] --> F8["8 CLI"] --> F9["9 Docs"] --> F10["10 Cierre"]
```

Las fases 4 y 5 son independientes entre sí. El resto va en orden. Por defecto se trabaja **fase a fase, en la carpeta principal**. Una ejecución en paralelo solo se lanza si la persona lo pide de forma explícita.

## Forma de trabajo

- **Una rama y un PR por fase** (`type/short-name`), con commits pequeños de tipo Conventional Commits. Se integra con *rebase-merge* cuando la CI está verde, como dice `CONTRIBUTING.md`. La spec y este plan se suben en el primer commit de la fase 1.
- **Definición de hecho de cada fase**:
  - compila y pasan el lint, los tipos, la arquitectura y los tests, con su cobertura;
  - la documentación del paquete está actualizada;
  - lo hecho se ha probado como lo usaría una persona;
  - se ha anotado el impacto en la versión (un *changeset*).
- **Calidad.** Los detalles se fijan en la fase 1:
  - TypeScript `strict`;
  - umbral de cobertura (punto de partida: 90 % de líneas y 85 % de ramas por paquete);
  - `dependency-cruiser` para que se cumplan las flechas de arriba;
  - CI en Ubuntu y macOS.
- **Los tests nunca llaman a un modelo real.**
  - Se usan CLI falsos (`fake-claude`, `fake-codex`, traídos de `agent-kanban`) y muestras reales guardadas como tests de contrato.
  - Las comprobaciones con cuentas reales son manuales y con un coste acotado: pocos turnos y el modelo más barato.
  - Cada fase dice cuáles hace.
- **Evals.** Casi todo el código de la 0.1 es determinista. Lo que no lo es tiene su eval en la fase 7: que el modelo continúe bien tras un relevo a mitad de respuesta. Se corre a mano, con un coste acotado y un corrector determinista.
- **`agent-kanban` es la referencia.** Está en `~/Documents/workspace/agent-kanban`. Se porta el diseño y, cuando conviene, el código. Los comentarios y los mensajes se reescriben en inglés, se quitan las rutas fijas y se adapta a los Ports. Cada fase dice qué leer.

## Seguridad (lo que aplica a esta versión)

| Riesgo | Medida | Quién responde |
| --- | --- | --- |
| Filtrar credenciales | El harness no lee, no guarda, no copia y no transmite tokens. De Codex solo se comprueba si existe `auth.json`, sin abrirlo. Hay un test con un «centinela»: un valor falso dentro de los archivos de credenciales que nunca debe aparecer en ninguna salida, evento o archivo de estado | Harness |
| Facturar por API sin querer | Se quitan del entorno del proceso hijo `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY` y `CODEX_API_KEY` | Harness |
| Inyección de comandos | Los CLI se lanzan sin shell (`spawn` con lista de argumentos). Las rutas y los textos nunca se concatenan en un comando | Harness |
| Exposición en disco | La carpeta `~/.pinux` es `0700` y sus archivos `0600`. Las copias de sesión mantienen esos permisos. Las escrituras son atómicas | Harness |
| Corromper sesiones | Una sola instancia viva por sesión (cerrojo). Si las dos copias avanzaron, se bifurca y nunca se pisa | Harness |
| Estado roto | Un archivo que no cumple su esquema se informa con su ruta y **no se repara solo** | Harness informa; la persona decide |
| Secretos en eventos y logs | Se enmascaran los secretos de los textos que salen en eventos y errores (se porta `secrets.ts` de `agent-kanban`) | Harness |
| Cadena de suministro | Pocas dependencias, todas maduras; lockfile; Dependabot (ya activo); publicación con *provenance*; `publint` antes de publicar | Harness |
| Suspensión de una cuenta por el proveedor | Postura de «uso personal» documentada. Nunca se oculta ni se suma el límite de una cuenta | La persona, con sus cuentas |
| Lo que hace el agente con la máquina | En la 0.1 lo controla el propio CLI (su modo de permisos y su carpeta de trabajo). El harness pasa las opciones tal cual. Universe (0.2) añadirá el límite propio | La persona elige los permisos |

## Riesgos del plan

- **No se puede forzar un límite real.** El camino «cuenta agotada» se prueba con CLI falsos y con los mensajes reales guardados. Con cuentas reales se prueba el relevo por pausa (A4), que recorre la misma copia y la misma reanudación.
- **Formatos de los CLI.** Se guardan las versiones probadas (`claude` 2.1.329 en esta máquina) junto a las muestras, y la lectura falla de forma clara si no reconoce el formato.
- **Que el núcleo crezca de más.** Solo entra en él lo que necesitan Accounts y Agents. El contrato se valida con dos proveedores reales.

## Build in public

La última fase prepara `specs/base-harness-nucleo-del-framework/docs/build-in-public-0.1.0.md`:

- la historia (problema, decisión, compromiso y lo aprendido, incluido lo que falló);
- el material: un GIF de `pinux chat` con un relevo, con correos tapados; los diagramas; las cifras de tests y cobertura; el resultado de la eval de la fase 7; el coste medido de un relevo;
- un post principal y un hilo corto, en español.

La persona los publica.
