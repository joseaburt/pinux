# Universe: sandboxes y zonas

> Visión general de la spec. La escribe y la lee el agente; la app solo la muestra.
>
> Es la spec del módulo **Universe** de `base-harness` (catálogo de la spec madre `base-harness-nucleo-del-framework`). Llega en la **0.2.0**. Hereda el vocabulario, la arquitectura hexagonal y las decisiones D1 a D10 de esa spec.

## Qué es

Universe es el **límite de seguridad** del harness. Decide, antes de que un agente arranque, qué puede ver y qué puede tocar:

- **Qué carpetas:** el agente solo ve el directorio que se le asigna (el *universo*). Lo que queda fuera no existe para él.
- **Con qué permiso:** dentro del universo, cada *zona* (un subdirectorio) tiene un nivel de acceso: ninguno, lectura o lectura y escritura.
- **A qué red:** el agente solo llama a los dominios de una lista permitida.

El límite lo **hace cumplir el sistema operativo**, no una instrucción en el prompt. Un agente al que se le pide «no salgas de esta carpeta» no está limitado: está avisado.

```mermaid
flowchart LR
  P[Persona o código] --> U[Universe: reglas]
  U --> C[Comprobación de rutas]
  U --> S[Aislamiento del proceso por el sistema operativo]
  S --> A[Agente CLI]
```

*Qué muestra: las reglas de Universe se aplican en dos capas, una en el harness y otra en el sistema operativo.*

## Por qué

- Una sesión de agente ejecuta comandos con los permisos de quien la lanza. Sin límite, un agente puede leer `~/.ssh`, borrar fuera del proyecto o enviar archivos a un servidor, por error o porque un texto malicioso se lo pidió (inyección de instrucciones).
- El resto del catálogo se apoya en esto: Memory (0.3.0) guarda su información en zonas, y los agentes de empresa necesitan que el harness garantice dónde pueden escribir.
- Comprobar rutas **no basta**. deepagents lo dice en su propia documentación: su `virtualMode` bloquea `..`, `~` y rutas absolutas, pero no protege si el agente puede abrir una terminal, y por defecto viene desactivado. Aquí lo seguro es el valor por defecto y hay aislamiento real del proceso.

## Decisiones cerradas con la persona (2026-11-28)

1. **Sin universo definido, el universo es la carpeta de trabajo de la sesión.** El agente escribe ahí y no ve el resto del disco. Es el valor por defecto de Claude Code y de Codex. Quien quiere más lo pide de forma explícita.
2. **La 0.2.0 controla también la red**, con una lista de dominios permitidos. Sin aislar la red, un agente que lee un secreto lo puede enviar fuera; sin aislar el disco, puede leer lo que enviar. Las dos mitades van juntas.
3. **Tres niveles de acceso por zona: ninguno, lectura y lectura-escritura.** Separar «ejecutar» de «leer» queda fuera de esta versión.

## Decisiones técnicas (las toma el agente con la investigación; objétalas si no te encajan)

- **U1. Dos capas, cada una por un Port.**
  - *Capa 1, el harness comprueba las rutas:* normaliza la ruta, resuelve los enlaces simbólicos, y rechaza lo que sale del universo o cae en una zona con nivel «ninguno». Sirve para la API (`SDK`) y para dar un error claro antes de lanzar nada.
  - *Capa 2, el sistema operativo aísla el proceso:* un Port `Confinement` (*out*) con un Plug por defecto. Lo que valga, vale aunque el agente se salte la capa 1 con un subproceso.
- **U2. Se reutiliza, no se reescribe.** El Plug por defecto de la capa 2 usa [Sandbox Runtime de Anthropic](https://github.com/anthropic-experimental/sandbox-runtime), una librería de código abierto que aísla cualquier proceso en macOS (Seatbelt) y Linux (bubblewrap). Está en *beta research preview*: por eso va detrás de un Port y se puede sustituir. Se estudia su arquitectura para construir la nuestra, no se integra su producto entero.
- **U3. La segunda capa son las reglas de permisos de cada CLI, no su sandbox** (corregido con la medida del ADR 0003).
  - Dentro de Sandbox Runtime, el sandbox propio de la CLI no puede arrancar (no se pueden anidar), así que va apagado.
  - Claude Code recibe reglas `permissions.deny` para `Read`, `Edit` y `Write` fuera del universo y en las rutas protegidas: el modelo ve una negativa clara antes de que el sistema tenga que bloquearlo.
  - Codex no tiene reglas que funcionen sin su sandbox: solo tiene la capa del sistema, y la documentación lo dice.
  - Ningún modo de la CLI se amplía nunca por encima de lo que dice el universo.
- **U4. Rutas protegidas siempre,** incluso si el universo es `~`: `.ssh`, `.aws`, `.gnupg`, las carpetas de sesión y de credenciales de Claude Code y Codex, y la carpeta donde el harness guarda su estado. No se pueden abrir con una zona. Para abrirlas hay que usar un modo explícito, con nombre claro y aviso, que la documentación desaconseja.
- **U5. Falla cerrado.** Si el sistema no puede aislar (falta `bubblewrap` en Linux, el sistema no soporta el aislamiento…), Universe se niega a lanzar y explica qué instalar. No baja el nivel en silencio.
- **U6. Los fallos tienen tipo (D6) y los intentos se registran (D5).** Un acceso denegado emite un evento tipado `universe.violation`, con qué se intentó y qué regla lo impidió. Es la base del registro de seguridad y de las alarmas.
- **U7. Estado y configuración detrás de Port (D7).** La definición de un universo se valida con un esquema y se puede escribir en código o con la CLI. No se escribe nunca en `~/.agent-kanban`.
- **U8. Sin credenciales (D8).** Universe no lee ni guarda tokens. Protege las carpetas donde las CLI guardan los suyos.

## Modelo de amenazas

Universe es una spec de seguridad: se recorre el checklist completo, no solo lo que nombra el módulo. La columna «Se prueba con» dice cómo se demuestra; nada se da por bueno sin evidencia.

| Amenaza | Qué hace Universe | Se prueba con |
| --- | --- | --- |
| Salir con `..`, `~` o ruta absoluta | La capa 1 rechaza; la capa 2 bloquea aunque falle la 1 | Batería de rutas hostiles |
| Enlaces simbólicos y duros hacia fuera | Se resuelve la ruta real antes de decidir; se bloquea crear enlaces que apunten fuera | Batería de enlaces |
| Cambiar la ruta entre la comprobación y el uso (*TOCTOU*) | La decisión final la toma el sistema operativo al abrir el archivo, no la comprobación previa | Prueba de carrera repetida |
| Subprocesos y herramientas que lanza el agente | El aislamiento vale para todo el árbol de procesos | Subproceso que intenta leer y escribir fuera |
| Leer secretos (`~/.ssh`, credenciales de las CLI) | Rutas protegidas siempre (U4), salvo la sesión de la cuenta activa, que la CLI necesita y el agente hereda (límite aceptado, ver abajo) | Intento de lectura en cada ruta protegida |
| Sacar datos por la red | Red denegada salvo la lista; incluye otros protocolos y el DNS | Conexión a un dominio no permitido y a una IP directa |
| Escalada de privilegios (`sudo`, bits setuid, cambiar la propia configuración del límite) | El agente no puede modificar las reglas que lo limitan ni las de otro proceso | Intentar editar la configuración del universo desde dentro, y ejecutar con `sudo` lo que lee y escribe fuera (batería de ataque y prueba hostil real) |
| Inyección de instrucciones que pide saltarse el límite | El límite no depende del modelo: aunque obedezca, el sistema operativo lo impide | Prompts hostiles con CLI real, a mano y con coste acotado |
| Variables de entorno con secretos | El entorno del proceso hijo se limpia de lo no necesario (como ya hace Accounts con las que facturan por API) | Un CLI falso dentro de la frontera real comprueba que no recibe una variable con nombre de secreto |
| Dependencias del propio módulo (cadena de suministro) | Dependencia fijada, auditada y detrás de un Port | `pnpm audit` en CI (una excepción documentada: `zod` 3.25 dentro de Sandbox Runtime, sin parche 3.x y con entrada acotada) y Apache-2.0 revisada |
| El límite falla sin que nadie se entere | Falla cerrado (U5) y registro de violaciones (U6) | Simular que falta el aislamiento |
| El universo mal definido (`/`, o un padre de las rutas protegidas) | Se rechaza o se avisa con claridad | Pruebas de configuración inválida |

### Quién responde de qué

- **El harness (nosotros):** que, con aislamiento disponible, un agente lanzado con Universe no lea ni escriba fuera de lo permitido, y que si no puede garantizarlo se niegue a lanzar.
- **La persona:** qué universo y qué zonas define, y qué dominios permite. Un universo que abre `~` entero es su decisión.
- **Lo que no se puede trasladar por contrato ni por código:** un fallo del sistema operativo o de la librería de aislamiento. Por eso es una dependencia detrás de un Port y se prueba con una batería de ataque en cada versión.
- **No es una defensa contra** un atacante con acceso de administrador a la máquina ni contra un fallo del núcleo del sistema operativo. La documentación lo dice con esas palabras.
- **Límite aceptado (2026-11-28, ADR 0003):** el proceso de la CLI necesita su propia sesión, así que lo que lanza el agente la hereda. En macOS, un comando del agente alcanza las sesiones de Claude Code del llavero (todas las cuentas) y el archivo de sesión de Codex; el sistema no permite cerrar el llavero sin dejar a `claude` sin sesión. Se mitiga con red cerrada al proveedor (una sesión robada no tiene adónde ir), carpetas de otras cuentas protegidas donde el sistema lo permite, reglas de permisos en Claude Code y un aviso al abrir dominios amplios. El aislamiento completo exige un contenedor o una máquina virtual, que queda fuera de la 0.2.0.

## Qué verá quien lo use

- Lanza un agente y no define nada: solo puede escribir en su carpeta de trabajo, y la red se limita a lo que su CLI necesita para hablar con su proveedor.
- Define un universo con zonas desde código o desde la CLI. Al empezar ve una línea con lo que el agente puede alcanzar. (Comprobarlo sin lanzar —`pinux universe check`— se aplazó tras la auditoría del 2026-11-29.)
- Pide al agente leer `~/.ssh/id_rsa` o escribir fuera del universo: falla con un error claro, y queda un evento de violación.
- Pide al agente llamar a un dominio que no está en la lista: se bloquea.

## Target version

- **0.2.0.** SemVer `0.x`: la API pública del módulo puede cambiar hasta que se estabilice. La última fase del plan cierra la versión: `CHANGELOG.md`, subida de versión, tag, notas de la release y notas de migración si algo se rompe.
- Hereda el mismo grupo de versiones `@pinux/*`: el módulo se publica como `@pinux/universe`, y `agents`, `claude-code`, `codex` y `cli` suben con él.
- Demostrable así: lanzas un agente real con un universo, le pides leer una ruta protegida y escribir fuera, y ves que no puede y que queda registrado.

## Build in public

- **La historia de la 0.2.0:** un agente con una instrucción en el prompt no está limitado.
  - El problema: un agente ejecuta con tus permisos.
  - La decisión: dos capas, comprobación en el harness y aislamiento del proceso, y el valor seguro por defecto.
  - El compromiso: reutilizar Sandbox Runtime, que está en *beta*, detrás de un Port.
  - Lo que aprendimos: qué cubre y qué no cubre el sandbox de cada CLI (las herramientas internas de Claude Code no entran en el sandbox de terminal), con la batería de ataque como evidencia.
- **Material:** un GIF de la CLI bloqueando una lectura de `~/.ssh` y un dominio no permitido; el diagrama de las dos capas; la cifra de intentos de escape de la batería y su resultado; enlaces al repo y a la release.
- **Borradores** (post principal e hilo corto, en español): `specs/universe-sandboxes-y-zonas/docs/build-in-public-0.2.0.md`, preparados en la última fase del plan. Los publica la persona.
- **Seguridad:** en cualquier captura o ejemplo se tapan correos, tokens y rutas personales.

## Restricciones

- Las reglas del repo (`AGENTS.md`): código y documentación técnica en inglés; Conventional Commits pequeños; rama y PR siempre; CI verde; diagramas Mermaid; README por paquete con ejemplos que compilan.
- macOS y Linux. Windows no queda garantizado (igual que la 0.1.0).
- **Los tests no llaman a un modelo real** (D10). La prueba con una CLI real es manual, mínima y con coste acotado. Aquí casi todo es determinista; la batería de ataque se ejecuta contra procesos reales (no simulados) en carpetas temporales.
- Una **suite de contrato** para el Port `Confinement`: cualquier Plug de aislamiento pasa la misma batería de ataque.
- Los formatos y ajustes de sandbox de Claude Code y Codex no son una API pública estable: cada Plug comprueba la versión y falla con un mensaje claro si no los reconoce.
- Antes de escribir una pieza no trivial se busca una dependencia madura (U2 es el primer caso).

## Riesgos

- **Sandbox Runtime está en *beta research preview*.** Mitigación: detrás de un Port, con la batería de contrato; si cambia o se abandona, se sustituye sin tocar el núcleo.
- **Dónde está el límite de la propia CLI.** Si se envuelve todo el proceso de `claude` o `codex`, la CLI necesita leer sus credenciales y llamar a la API de su proveedor; si solo se aíslan sus comandos, el proceso principal queda fuera. Mitigación: la primera fase del plan es una prueba corta que mide qué funciona con las dos CLI reales antes de fijar el diseño.
- **Falsa sensación de seguridad.** Mitigación: la documentación dice con claridad qué garantiza y qué no, y la batería de ataque es pública.
- **Diferencias entre macOS y Linux** (en Linux hacen falta `bubblewrap` y un relé de red; Codex pide un núcleo reciente para su propio aislamiento). Mitigación: comprobación al arrancar con mensaje claro (U5) y CI en ambos sistemas.
- **Nombres públicos.** Una vez publicados, cambiarlos rompe a quien los use. Mitigación: los nombres de `Universe`, `Zone` y `Confinement` se cierran en el plan antes de la release.

## Fuera de alcance de esta spec

- Contenedores o máquinas virtuales (Docker, microVM) y sandboxes remotos en la nube.
- Garantías en Windows.
- Aprobaciones interactivas por herramienta («¿permites este comando?»): es otro problema.
- Límites de CPU, memoria y tiempo.
- Gestión de secretos del usuario: Universe solo protege las carpetas donde ya viven.
- Aislar los Plugs por API key y el Agents completo: llegan con su spec y reutilizarán este Port.
- Memory y sus zonas de memoria: es la spec de la 0.3.0, que se apoya en esta.

## Preguntas abiertas

Todas resueltas en el plan v0.2.0, con medición (ver [ADR 0003](../../docs/adr/0003-universe-boundary.md)):

- ~~Dónde se pone el límite con cada CLI~~: se envuelve el **proceso entero** con Sandbox Runtime; el sandbox propio de cada CLI va apagado dentro (no se pueden anidar).
- ~~La lista de dominios por defecto~~: Claude Code `api.anthropic.com`, `claude.ai`, `platform.claude.com`; Codex `chatgpt.com`, `auth.openai.com`.
- ~~Licencia y mantenimiento de Sandbox Runtime~~: Apache-2.0, versión 0.0.83 fijada, en *beta*; va detrás del Port `Confinement`.
- ~~Nivel base de un universo definido por la persona~~: debe declararlo de forma explícita; solo el universo implícito de la carpeta de trabajo trae lectura-escritura.

## Estado (2026-11-29)

| Pieza de la spec | Estado |
| --- | --- |
| Dos capas (U1, U2), falla cerrado (U5), eventos y errores tipados (U6) | Hecho y probado en macOS y Ubuntu 24.04 |
| Rutas protegidas siempre (U4) | Hecho, con un límite aceptado: la sesión de la cuenta activa es alcanzable (ADR 0003) |
| Red con dominios permitidos | Hecho y probado |
| Archivo del proyecto (U7) | Hecho; no se invierte más hasta que alguien lo pida |
| Reglas de permisos de Claude Code (U3) | No añadidas: la frontera del proceso ya bloquea su herramienta de lectura |
| `pinux universe show/check/init` | Aplazado (idea en el tablero) |
| Linux con CLI reales, Ubuntu 26.04 | No verificado / el sandbox no arranca (idea en el tablero) |
| Release 0.2.0, notas de migración, *build in public* | Pendiente (fase 8) |

## Referencias

- [Sandboxing de Claude Code](https://code.claude.com/docs/en/sandboxing).
- [Sandbox Runtime de Anthropic](https://github.com/anthropic-experimental/sandbox-runtime).
- [Sandboxing de Codex](https://developers.openai.com/codex/concepts/sandboxing).
- [Backends de deepagents](https://docs.langchain.com/oss/javascript/deepagents/backends).
- La spec madre `base-harness-nucleo-del-framework` y su `docs/investigacion-inicial.md`.
