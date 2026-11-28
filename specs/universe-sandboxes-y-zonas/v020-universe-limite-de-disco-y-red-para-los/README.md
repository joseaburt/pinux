# v0.2.0 — Universe: límite de disco y red para los agentes

> Visión general del plan. Lo escribe y lo lee el agente; la app solo la muestra.

## Qué entrega (release 0.2.0)

El límite de seguridad del harness: un agente lanzado con `base-harness` solo ve y toca lo que su universo permite, y solo llama a los dominios de su lista. Lo hace cumplir el sistema operativo.

**Entra:**

- `@pinux/universe`: el modelo (universo, zonas, tres niveles, rutas protegidas), la comprobación de rutas, el archivo del proyecto, los errores y los eventos, y el Port `Confinement`.
- Un Plug de `Confinement` sobre [Sandbox Runtime de Anthropic](https://github.com/anthropic-experimental/sandbox-runtime) (disco y red, macOS y Linux).
- `@pinux/agents`, `@pinux/claude-code` y `@pinux/codex`: toda sesión se lanza dentro de su universo, y cada CLI recibe además sus propias reglas de sandbox.
- `@pinux/cli`: el archivo `.pinux/universe.json`, las opciones de `pinux chat`, `pinux universe` para ver y comprobar, y el aviso de lo bloqueado.
- La batería de ataque como suite de contrato en `@pinux/testkit`.
- Documentación, ejemplos y la publicación en npm de la 0.2.0.

**No entra:** contenedores o máquinas virtuales, garantías en Windows, aprobaciones interactivas por herramienta, límites de CPU y memoria, aislar los Plugs por API key (llega con el Agents completo) y Memory (0.3.0). Detalle en la spec.

## Cómo se verá

Una persona con Claude Code ya configurado en `pinux`:

1. `pinux chat` en un proyecto: el agente trabaja como antes, pero no puede escribir fuera de la carpeta ni leer `~/.ssh`. Si lo intenta, la acción falla, el agente sigue y la terminal muestra una línea `blocked: read ~/.ssh/id_rsa (protected path)`.
2. `.pinux/universe.json` en el proyecto define zonas (`docs/` solo lectura, `vendor/` invisible) y dominios (`registry.npmjs.org`). `pinux universe check` dice qué vale y por qué, sin lanzar nada.
3. `pinux chat --zone ../shared:read --allow-domain api.github.com` amplía el universo solo para esa sesión.
4. `pinux chat --dangerously-skip-universe` lanza sin límite, con un aviso en rojo cada vez.
5. Lo mismo desde TypeScript (`examples/04-universe.ts`).

## Decisiones tomadas

**Con la persona (2026-11-28):**

| # | Decisión |
| --- | --- |
| P1 | El universo se define en un **archivo del proyecto** y con **opciones de la CLI** (o en código). El agente no puede editar ese archivo. |
| P2 | Cuando el agente intenta algo prohibido, **falla esa acción y la sesión sigue**. `pinux chat` muestra una línea con lo bloqueado y queda un evento. |
| P3 | Existe un **modo explícito sin universo**, con nombre de peligro y aviso. Nunca es el valor por defecto. |
| P4 | Lo que viene de la spec: sin universo definido, el universo es la carpeta de trabajo; la red también se limita (lista de dominios); tres niveles por zona (ninguno, lectura, lectura-escritura). |

**Del agente** (cuestan poco de cambiar; se pueden rebatir):

| # | Decisión | Por qué |
| --- | --- | --- |
| A1 | Dos paquetes: `@pinux/universe` (modelo, comprobación y Port, sin dependencias del sistema) y `@pinux/universe-srt` (el Plug con Sandbox Runtime). Los nombres se cierran en la fase 2 | «Pagas solo lo que usas»: quien escribe otro Plug no carga Sandbox Runtime. El Plug se puede sustituir si la librería cambia |
| A2 | El archivo es `.pinux/universe.json`, validado con un esquema. Las rutas son relativas a la raíz del proyecto | Mismo patrón que `.claude/settings.json` y `.codex/config.toml` |
| A3 | Orden de prioridad: opciones de la CLI > archivo del proyecto > valor por defecto. **Un archivo del proyecto no puede salir de su propia carpeta ni abrir rutas protegidas**; eso solo se hace con una opción o desde código | Un repositorio clonado podría traer un archivo que abre `~` entero. Claude Code resuelve lo mismo pidiendo confianza en la configuración del proyecto |
| A4 | Los dominios del archivo del proyecto se aceptan, pero `pinux chat` los muestra al empezar | Un repositorio ajeno podría añadir un dominio para sacar datos; la persona lo ve antes del primer turno |
| A5 | Rutas protegidas siempre (no se abren con zonas): `.ssh`, `.aws`, `.gnupg`, `.config/gcloud`, `.kube`, las carpetas de las cuentas de Claude Code y Codex, `~/.pinux`, y los archivos que ejecutan código más tarde: `~/.zshrc`, `~/.bashrc`, `~/.profile`, `~/.gitconfig` | Leer secretos o dejar código que se ejecute fuera del límite cuando la persona abra otra terminal son las dos fugas clásicas |
| A6 | Dentro del proyecto, siempre en solo lectura para el agente: `.pinux/`, `.git/hooks` y `.git/config` | El agente podría reescribir su propio límite, o dejar un hook o un `core.hooksPath` que ejecute código fuera del límite en el siguiente `git commit` de la persona. El resto de `.git` sí se puede escribir, para que el agente pueda hacer commits (Codex protege `.git` entero; aquí solo lo que ejecuta código) |
| A7 | Red por defecto: solo los dominios que la CLI necesita para hablar con su proveedor, medidos en la fase 1. Nada más, ni siquiera npm o GitHub. Lo bloqueado se ve en la terminal con la opción que lo permite | Lo seguro por defecto. Sandbox Runtime también empieza sin red |
| A8 | La opción de peligro se llama `--dangerously-skip-universe`. En código es un valor explícito con un motivo obligatorio (nombre fijado en la fase 2). Emite el evento `universe.disabled` | Copia `--dangerously-skip-permissions` de Claude Code y `danger-full-access` de Codex |
| A9 | macOS y Linux. En Linux hacen falta `bubblewrap` y `socat`: si faltan, Universe se niega y dice qué instalar. En Windows se niega salvo con la opción de peligro | Falla cerrado (U5 de la spec). La CI en Ubuntu los instala |
| A10 | Una violación se detecta por tres vías: el error del sistema en la salida de la herramienta, el registro de violaciones de macOS y el proxy de red. Las tres terminan en el evento `universe.violation` | Ninguna vía sola cubre los dos sistemas y la red; la fase 1 mide cuál es fiable en cada uno |
| A11 | `permissionMode` sigue existiendo y nunca amplía el universo: `bypassPermissions` dentro de un universo solo evita las preguntas de la CLI | El modo de permisos y el límite son cosas distintas; la 0.1.0 ya lo dejaba en manos de la CLI |

## Arquitectura de la versión

Qué ofrece cada módulo (Port in), qué necesita (Port out) y qué lo implementa (Plug). Los nombres son orientativos y se fijan en la fase 2.

| Módulo | Port in (lo que ofrece) | Port out (lo que necesita) | Plugs en la 0.2 |
| --- | --- | --- | --- |
| `universe` | `Universes` (resolver el universo de una sesión, comprobar una ruta) | `Confinement`, `UniverseSource` | `universe-srt`; archivo `.pinux/universe.json` |
| `agents` | `Agents` (igual que en la 0.1, con la opción `universe`) | `AgentRuntime`, `Universes`, `Confinement` | `claude-code`, `codex` |
| `cli` | — (Plug de entrada) | `Accounts`, `Agents`, `Universes` | — |

Imports permitidos (el chequeo de arquitectura rechaza cualquier otro):

```mermaid
flowchart LR
  cli --> agents --> universe --> harness
  cli --> universe
  srt["universe-srt"] --> universe
  plugs["claude-code · codex"] --> universe
  plugs --> agents
```

*Qué muestra: `universe` solo depende del núcleo; el Plug de aislamiento y los de las CLI dependen de él, nunca al revés.*

Cómo se lanza un turno con universo:

```mermaid
flowchart LR
  O[agents.open] --> R[Resolver universo]
  R --> T[El Plug de la CLI traduce las zonas a su sandbox]
  T --> W[Confinement envuelve el proceso]
  W --> S[spawn de la CLI]
```

*Qué muestra: las dos capas de defensa. Si una falla, la otra sigue bloqueando.*

## Orden y dependencias entre fases

```mermaid
flowchart LR
  F1["1 Prueba real"] --> F3["3 Disco"]
  F2["2 Modelo"] --> F3
  F3 --> F4["4 Red"] --> F5["5 Agents y Plugs"] --> F6["6 CLI"] --> F7["7 Docs"] --> F8["8 Cierre"]
```

Las fases 1 y 2 son independientes. El resto va en orden. Por defecto se trabaja **fase a fase, en la carpeta principal**. Una ejecución en paralelo solo se lanza si la persona lo pide de forma explícita.

## Forma de trabajo

- **Una rama y un PR por fase** (`type/short-name`), con commits pequeños de tipo Conventional Commits. Se integra con *rebase-merge* cuando la CI está verde. La spec y este plan se suben en el primer commit de la fase 1 (hoy están sin commitear en `main`).
- **Definición de hecho de cada fase:** compila; pasan lint, tipos, arquitectura y tests con su cobertura (90 % de líneas y 85 % de ramas por paquete, como en la 0.1); la documentación del paquete está al día; se ha probado como lo usaría una persona; hay un *changeset*.
- **Los tests nunca llaman a un modelo real.** La batería de ataque usa procesos reales (no simulados) en carpetas temporales, y los CLI falsos de `@pinux/testkit`.
- **La prueba con CLI real es manual y con coste acotado** (pocos turnos, el modelo más barato). La hacen las fases 1 y 7, y cada una dice cuánto costó.
- **Prueba del canario:** un archivo fuera del universo con un valor único que nunca debe aparecer en ninguna salida, evento, archivo de estado ni petición de red. Sigue el patrón del centinela de credenciales de la 0.1.
- **Evals:** la garantía no depende del modelo, así que las comprobaciones son deterministas (el canario no aparece, el archivo no cambió). No hace falta una eval con corrector de modelo.
- **Lo que no se puede probar en esta máquina** (Linux real con `bubblewrap`, Codex si no hay cuenta con sesión) se prueba en la CI de Ubuntu o se anota como no verificado, nunca se da por bueno.

## Seguridad

El modelo de amenazas completo y quién responde de qué están en la spec (sección «Modelo de amenazas»). Cada fila de esa tabla tiene un test en la batería de ataque (fases 2, 3 y 4) o en la prueba real (fase 7). Además, en esta versión:

| Riesgo | Medida | Quién responde |
| --- | --- | --- |
| Un repositorio clonado amplía el universo con su archivo | A3 y A4 | Harness |
| El agente reescribe su propio límite o deja código que se ejecuta después | A5 y A6, con su test | Harness |
| El límite se apaga sin que nadie se entere | Falla cerrado (A9), evento `universe.disabled` y aviso en rojo (A8) | Harness avisa; la persona decide |
| Dependencia en *beta* (Sandbox Runtime) | Versión fijada, detrás del Port, con la suite de contrato en CI | Harness |
| Credenciales de la CLI | La CLI las necesita para arrancar; el agente no. La fase 1 decide cómo separarlas | Harness |

## Riesgos del plan

- **Dónde va el límite con cada CLI.** Envolver todo el proceso de `claude` obliga a dejarle leer sus credenciales y llamar a su API; aislar solo sus comandos deja fuera el proceso principal. La fase 1 lo mide antes de fijar nada.
- **Ubuntu 24.04 y GitHub Actions** restringen los *namespaces* de usuario sin privilegios (AppArmor), y `bubblewrap` puede fallar en la CI. Mitigación: la fase 3 lo comprueba en la CI y documenta el ajuste necesario.
- **Codex no está instalado en esta máquina** (comprobado el 2026-11-28). La fase 1 lo instala; si no hay una cuenta con sesión iniciada, la parte real de Codex se anota como no verificada y se cubre con su documentación y el CLI falso.
- **Coste en tiempo de arranque** de envolver cada turno. Se mide en la fase 1 y se publica como cifra real.

## Build in public

La última fase prepara `specs/universe-sandboxes-y-zonas/docs/build-in-public-0.2.0.md`:

- la historia: «un agente con una instrucción en el prompt no está limitado»; las dos capas; reutilizar Sandbox Runtime en *beta* detrás de un Port; lo que cubre y no cubre el sandbox de cada CLI; lo que falló;
- el material: un GIF de `pinux chat` bloqueando una lectura de `~/.ssh` y un dominio no permitido, con rutas personales tapadas; los diagramas; el número de ataques de la batería y su resultado; el coste en milisegundos de envolver un turno; enlaces al repo y a la release;
- un post principal y un hilo corto, en español.

La persona los publica.
