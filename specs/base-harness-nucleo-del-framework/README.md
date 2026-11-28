# Base Harness: núcleo del framework

> Visión general del spec. Lo escribe y lo lee el agente; la app solo lo muestra.
>
> Es la **spec mapa** de `base-harness`: filosofía, vocabulario, arquitectura y catálogo de módulos. Cada módulo grande tendrá su propia spec. El primer plan de esta spec entrega la **v0.1.0**: el núcleo y Accounts.

## Qué es

`base-harness` es el **núcleo de un framework para agentes**, publicado como paquetes npm. Por sí solo no hace nada concreto: lo concreto se construye encima, en otros paquetes que lo tienen como corazón. Esos paquetes son RAG, Knowledge Base, Brains y apps de empresa (CRM de ventas, fábricas de contenido, Company Brains, chats multicanal, gestión de proyectos, constructores de apps y de webs…).

La filosofía de diseño es la de [Spring](https://docs.spring.io/spring-framework/docs/3.0.x/spring-framework-reference/html/overview.html):

- un contenedor que conecta las piezas;
- módulos que se eligen según lo que se necesita;
- un mismo modelo de programación para todo.

La meta es dejar listo para usar un harness de agentes muy preparado y resolutivo.

## Por qué

- Todo lo que vendrá después necesita lo mismo: cuentas, elegir modelo, memoria, skills, agentes y un límite de seguridad. Si cada producto lo resuelve por su cuenta, se repite y diverge. `agent-kanban` llegó a tener **cuatro maneras distintas** de lanzar un modelo antes de unificarlas (`specs/model-routing` en ese repo).
- La rotación de cuentas ya funciona en `agent-kanban`, pero vive dentro de una app Electron y escribe en rutas fijas. Aquí se rehace como pieza de framework: puertos públicos, adaptadores intercambiables y una batería de contrato.
- El repo se construye en público, y su autor se presenta como ingeniero senior de IA. El núcleo es lo primero que se juzgará: tiene que resistir una revisión experta.

## Decisiones cerradas con la persona (2026-11-28)

1. **Forma: mapa + una spec por módulo.** Esta spec fija la filosofía, el vocabulario, la arquitectura y el catálogo. Memory, Model Router, Universe, Skills y MCP, Self-Improvement, Integraciones y el Agents completo tendrán cada uno su spec, y el alcance de cada uno se decide en ella. No se quita nada del brief: todo queda en el catálogo.
2. **Vocabulario: términos conocidos y pocos propios.** Se usan palabras que un ingeniero ya conoce (Module, Port…). Solo se inventan nombres para conceptos nuevos, como hizo Spring con *Bean*.
3. **Suscripciones: uso personal; API key para productos.** El Plug de suscripciones de Claude Code y Codex es para **tus propias cuentas, en local**. La documentación dice claramente que un producto que atiende a terceros va por API key (ver «Condiciones de uso»).
4. **v0.1.0: núcleo + Accounts, desde código y desde una CLI.** Con ella, alguien puede:
   - añadir sus cuentas;
   - ver el uso de cada una;
   - lanzar una sesión con Claude Code o Codex, y que siga sola en otra cuenta cuando la suya se agote.
5. **Orden después de la v0.1.0:** primero **Universe** (0.2.0), el límite de seguridad; luego **Memory** (0.3.0), que se apoya en sus zonas. El orden del resto se decide cuando toque.
6. **Nombre en npm: scope `@pinux`** (`@pinux/harness`, `@pinux/accounts`…). La organización «pinux» en npm la crea la persona.

Del brief, también cerrado:

- Paquetes npm.
- Programación orientada a objetos y patrones de diseño.
- Arquitectura hexagonal (puertos y adaptadores).
- Tests unitarios, de integración, e2e y cobertura.
- Evals para todo lo que no sea determinista.
- La persona tiene la última palabra al elegir modelo.
- La instalación bajo demanda de proveedores (al estilo de TypeORM con `mysql2`) llega en una versión posterior.

## Filosofía

Seis principios. Cada decisión de diseño se contrasta con ellos.

1. **Todo es un Plug.** El núcleo solo conoce contratos (Ports). Ningún proveedor, almacén o puerta de entrada está fijado en el código: todo se enchufa y se desenchufa.
2. **El Universo es el límite.** Un agente solo ve el directorio que se le asigna. Lo que queda fuera no existe para él.
3. **Evidencia, no confianza.** Nada se da por bueno sin un test. Lo no determinista, además, trae su eval.
4. **Pagas solo lo que usas.** Los módulos y sus dependencias son opcionales: quien no usa Memory no carga Memory.
5. **La persona tiene la última palabra.** El framework sugiere (un modelo, una cuenta, un cambio) y la persona puede decidir otra cosa.
6. **Un solo modelo de programación.** El SDK, la CLI y la API REST exponen las mismas operaciones, con los mismos nombres y los mismos errores.

## Vocabulario

La tabla fija los **conceptos**. Los nombres exactos de clases e interfaces se fijan en el plan, y quedan cerrados antes de publicar la v0.1.0, porque después cambiarlos rompe a quien los use. Las palabras propias están marcadas con ★.

| Término | Qué es | Equivalente conocido |
| --- | --- | --- |
| `Harness` ★ | El contenedor: arranca los módulos, resuelve sus dependencias y los apaga | `ApplicationContext` de Spring |
| `Module` | Una funcionalidad con sus puertos (Accounts, Memory…) | Módulo de Spring o NestJS |
| `Port` (in / out) | Un contrato. *In*: lo que el módulo ofrece (lo llaman el SDK, la CLI y REST). *Out*: lo que el módulo necesita de fuera (un proveedor, un almacén) | Puerto hexagonal |
| `Plug` ★ | Una implementación que se conecta a un Port: Claude Code, Codex, el sistema de archivos, la CLI, el servidor REST | Adaptador |
| `Universe` ★ | El directorio raíz donde opera el agente; fuera de él no existe nada. Puede ser `~` entero si la persona quiere | Sandbox, chroot |
| `Zone` ★ | Un subdirectorio del universo con su propio nivel de acceso | Scope |
| `Account` | Una suscripción o una clave con la que se llama a un modelo | — |
| `Session` / `Turn` | Una conversación con su historial / una petición con su respuesta | La sesión del CLI |
| `Relay` ★ | La misma sesión continúa en otra cuenta cuando la suya se agota | El relevo de `ak-claude` |

## Arquitectura

Dónde está el núcleo respecto a lo que se construye encima y a los proveedores:

```mermaid
flowchart LR
  P["Productos<br/>RAG · KB · CRM · apps"] --> H["base-harness"]
  H --> V["Proveedores<br/>Claude Code · Codex · API keys"]
```

Por dentro, cada módulo es hexagonal: las puertas de entrada y los proveedores son Plugs, y el módulo solo ve Ports.

```mermaid
flowchart LR
  subgraph in["Plugs de entrada"]
    SDK
    CLI
    REST
  end
  in --> PI["Port in"] --> M["Module"] --> PO["Port out"]
  PO --> out["Plugs de salida<br/>Claude Code · Codex · archivos"]
```

El `Harness` crea los módulos, les inyecta sus Plugs y controla su ciclo de vida:

```mermaid
flowchart TB
  H["Harness"] -->|"crea e inyecta"| A["Accounts"]
  H -->|"crea e inyecta"| G["Agents"]
  G -->|"pide cuenta"| A
```

### Decisiones técnicas (las tomó el agente; se pueden rebatir)

- **D1. TypeScript, ESM, Node ≥ 22, pnpm.** Los paquetes van en `packages/*`, que es lo que ya espera el workspace. El brief se queda en `base-harness/` como material de partida.
- **D2. Paquetes por responsabilidad, versión común en `0.x`.** Propuesta de partida, que se fija en el plan:

  | Paquete | Qué contiene |
  | --- | --- |
  | `harness` | Núcleo: contenedor, contrato de módulo, Ports base, eventos, configuración, errores |
  | `accounts` | El módulo Accounts |
  | `agents` | El módulo Agents (en la v0.1, solo lanzar sesiones con un agente CLI) |
  | `claude-code`, `codex` | Plugs de proveedor: cada uno implementa los Ports de Accounts y de Agents para su CLI |
  | `cli` | Plug de entrada: la CLI |

  Todos se publican con el scope `@pinux` (decisión 6) y llevan la misma versión mientras estemos en `0.x`. Para eso se añade un grupo *fixed* a la configuración de changesets, que ya está en el repo pero con ese grupo vacío.
- **D3. Contenedor sin magia.** Las dependencias se registran explícitamente con tokens tipados. No se usan decoradores experimentales ni `reflect-metadata`, para que el SDK pueda funcionar también en el navegador. En el plan se compara con contenedores maduros (InversifyJS, tsyringe, awilix): si alguno cumple ese criterio, se usa; si no, se escribe uno pequeño y se dice por qué.
- **D4. Ciclo de vida y dependencias entre módulos.** Cada módulo declara qué Ports necesita y de qué otros módulos depende. El `Harness` lo comprueba al arrancar y falla con un mensaje claro si a un Port le falta su Plug. Arranca los módulos en orden y los para en orden inverso.
- **D5. Eventos tipados.** Todo lo que pasa se emite como evento tipado: una sesión empieza, una cuenta se agota, una sesión pasa a otra cuenta, cambia el uso… El streaming del SDK y de REST, y la observabilidad futura (convenciones GenAI de OpenTelemetry), se construyen sobre esos eventos.
- **D6. Errores tipados y estables.** Por ejemplo, «no queda ninguna cuenta», con la hora del primer reinicio. Forman parte de la API pública.
- **D7. Estado detrás de un Port.** Cuentas, uso y enfriamientos se guardan a través de un Port de estado. El Plug por defecto usa archivos, en una carpeta propia del harness que se puede configurar. Nunca se escribe en `~/.agent-kanban`.
- **D8. Credenciales: nunca.** El harness no lee, no guarda, no copia y no transmite tokens. Cada cuenta inicia sesión en su propio CLI. Del CLI solo se lee la identidad visible (correo y plan) y el uso que el propio CLI ya guarda. Se quitan del entorno del proceso hijo las variables que harían facturar por API.
- **D9. Las reglas del relevo se copian de `agent-kanban`** (D-A a D-J de `model-routing` y S1 a S13 de `sesiones-portables`, resumidas en `docs/investigacion-inicial.md`):
  - Una sesión se queda en su cuenta mientras esta tenga cuota.
  - Las cuentas nuevas se reparten en round-robin, eligiendo la usada hace más tiempo. Las que están en aviso van al final.
  - Una cuenta solo se salta cuando llega de verdad a su límite.
  - El relevo copia la sesión, verificada, a otra cuenta **del mismo CLI** y la reanuda allí.
  - Si las dos copias de la sesión avanzaron, se bifurca: nunca se pisa.
  - Un turno nunca repite una herramienta ya ejecutada.
  - Si no queda ninguna cuenta, se devuelve un error tipado con la hora del primer reinicio.
- **D10. Pruebas.**
  - vitest.
  - Tests unitarios.
  - Tests de integración con carpetas temporales reales y un `claude`/`codex` falso (no se simula lo que importa).
  - e2e de la CLI.
  - Un umbral de cobertura en CI.
  - **Suite de contrato por Port**: cada Plug de un Port pasa la misma batería. Así se demuestra que Claude Code y Codex son intercambiables.
  - Los mensajes de límite reales se guardan como muestras y son tests de contrato.
  - **Los tests nunca llaman a un modelo real.** La comprobación con cuentas reales es manual, mínima y con un coste acotado.
  - En la v0.1 casi todo es determinista. Si algo no lo es, lleva su eval.

## Catálogo de módulos

Esta tabla es el mapa. «Llega en» es la versión prevista. Universe y Memory tienen versión fijada (decisión 5); el orden del resto se decide cuando toque.

| Módulo | Qué hará (del brief) | Llega en | Dónde se especifica |
| --- | --- | --- | --- |
| **Núcleo** (`Harness`) | Contenedor, contrato de módulo, Ports y Plugs, eventos, configuración y errores | 0.1.0 | Esta spec |
| **Accounts** | Añadir y quitar cuentas, ver el uso, leer y fijar el uso en tokens por modelo (entrada y salida), rotación automática (`Relay`). Suscripciones de Claude Code y Codex | 0.1.0 | Esta spec |
| **Agents** (mínimo) | Lanzar una sesión turno a turno con un agente CLI (Claude Code, Codex), que ya sabe crear sus propios subagentes | 0.1.0 | Esta spec |
| Puertas: API TS + CLI | Usar todo lo anterior desde código y desde la terminal | 0.1.0 | Esta spec |
| **Universe** (Sandboxes y Scopes) | El directorio universo, zonas y niveles de acceso (global o un subdirectorio), incluido `~` si la persona lo elige | 0.2.0 | Su spec |
| **Memory** | Memoria a corto plazo, a largo plazo, de trabajo, semántica, episódica y procedimental, en máquina local o en la nube. LLM Wiki de Karpathy (sin Obsidian), RAG frente a OKF | 0.3.0 | Su spec |
| **Model Router** | Elegir el modelo según la tarea para no gastar de más, con la última palabra para la persona | por decidir | Su spec |
| **Agents** (completo) + Plugs por API key | API para crear agentes y subagentes con API keys. Plug del Claude Agent SDK y Plug de deepagents (cualquier proveedor, también OpenRouter), con instalación bajo demanda | por decidir | Su spec |
| **Skills** y **MCP** | API estándar para gestionar skills (formato abierto `SKILL.md`) y servidores MCP | por decidir | Su spec |
| Puertas: REST + SDK | Usar el harness desde un frontend | por decidir | Su spec o un plan de esta |
| **Self-Improvement** | Aprender de la memoria y mejorar de forma recursiva (técnicas, estrategias y arquitecturas estándar) | por decidir | Su spec |
| **Integraciones** | Vercel, GitHub, Instagram, Meta, LinkedIn…, siempre con skills: el agente hace la integración o guía a la persona, y luego los agentes saben que existe | por decidir | Su spec |

## Condiciones de uso de las suscripciones

Detalle y citas en `docs/investigacion-inicial.md` §3. En resumen, a fecha 2026-11-28:

- Anthropic **permite** que una persona use el binario oficial de Claude Code, sin modificar, con su propia suscripción.
- Anthropic **prohíbe** que un desarrollador enrute peticiones con credenciales de plan en nombre de sus usuarios, o que recoja o intermedie credenciales.
- Los límites de los planes suponen un uso individual normal, y Anthropic puede actuar sin previo aviso.

Cómo lo cumple el diseño:

- El Plug lanza el binario oficial.
- Cada cuenta inicia sesión ella misma.
- El harness nunca toca credenciales (D8).
- La documentación pública del Plug dice que es para **uso local y personal con tus propias cuentas**, y que un producto que atiende a terceros usa API key.

Los términos de OpenAI para el uso programático de Codex con un plan de ChatGPT **están por verificar** antes de publicar ese Plug.

## Target version

- **0.1.0** (primer plan de esta spec):
  - Núcleo, Accounts y Agents mínimo, con los Plugs de Claude Code y Codex.
  - Uso desde la API de TypeScript y desde la CLI.
  - Demostrable así: registras dos cuentas, lanzas una sesión, la cuenta llega a su límite y la misma conversación sigue en la otra, sin `/login`.
- **0.2.0**: Universe. **0.3.0**: Memory. Después, un módulo o grupo de módulos por versión, según el catálogo. Cada spec de módulo indica su versión.
- SemVer `0.x` hasta que la API pública sea estable. La última fase de cada plan cierra la versión: `CHANGELOG.md`, subida de versión, tag, notas de la release en GitHub y notas de migración si algo se rompe.

## Build in public

- **La historia de la 0.1.0:** de un script de relevo dentro de una app a un framework con puertos.
  - El problema: las cuentas se agotan a mitad de una sesión.
  - La decisión: arquitectura hexagonal, con una suite de contrato que demuestra que Claude Code y Codex son intercambiables.
  - El compromiso: las suscripciones solo para uso personal, y por qué lo decimos tan claro.
  - Lo que aprendimos: cuánto cuesta de verdad un relevo, porque se pierde la caché de prompt y el razonamiento, medido con números reales.
- **Material:**
  - Un GIF de la CLI rotando de cuenta, con correos y rutas tapados.
  - Los diagramas de arquitectura (Mermaid).
  - Las cifras de tests y cobertura.
  - El coste medido de un relevo.
  - Enlaces al repo y a la release.
- **Borradores** (post principal e hilo corto, en español): `specs/base-harness-nucleo-del-framework/docs/build-in-public-0.1.0.md`, preparados en la última fase del plan. Los publica la persona.
- **Seguridad:** las capturas de `base-harness/accounts-agent-kanban-*.png` muestran cuentas y rutas, así que no se publican tal cual. En cualquier material se tapan correos, tokens, rutas y datos privados.

## Restricciones

- Las reglas del repo (`AGENTS.md`): código y documentación técnica en inglés; Conventional Commits pequeños; rama y PR siempre; CI verde; diagramas Mermaid; un README por paquete con ejemplos que compilan.
- Las condiciones de uso de arriba, y D8: ninguna credencial pasa por el harness.
- Los formatos de sesión y de configuración de Claude Code y Codex no son API pública. Cada Plug comprueba lo que lee y falla con un mensaje claro, sin corromper nada, si no lo reconoce. Las muestras reales se guardan como tests de contrato.
- Antes de escribir una pieza no trivial, se busca si existe una dependencia madura que la resuelva (D3 es el primer caso).

## Riesgos

- **Condiciones de uso.** Anthropic puede cambiarlas o aplicarlas sin aviso.
  - Mitigación: la postura de «uso personal»; el camino por API key en el catálogo; el diseño en Plugs, que permite quitar o sustituir el Plug de suscripciones sin tocar el núcleo.
- **Cambios de formato en las CLI.** Mitigación: comprobación de versión y tests de contrato con muestras reales.
- **Sobrediseñar el núcleo** antes de tener módulos que lo usen.
  - Mitigación: el núcleo solo incluye lo que necesitan Accounts y Agents.
  - Su contrato se valida con dos proveedores reales (Claude Code y Codex) antes de dar el diseño por bueno.
- **Nombres públicos.** Una vez publicados, cambiarlos rompe a quien los use. Mitigación: el vocabulario se cierra antes de la release 0.1.0.

## Fuera de alcance de esta spec

- Implementar los módulos que no son el núcleo, Accounts o el Agents mínimo: cada uno tiene su spec.
- Pasar una sesión de un proveedor a otro (de Claude a Codex o al revés). Plugs por API key. Instalación bajo demanda. REST y SDK. Todo llega en versiones posteriores, según el catálogo.
- Las conversaciones de claude.ai, la app de escritorio o la web: viven en un servidor y no son archivos locales.

## Preguntas abiertas

1. **Términos de OpenAI** para usar Codex de forma programática con un plan de ChatGPT (por verificar).
2. Idea para más adelante, sin decidir: que `agent-kanban` acabe usando `base-harness` en lugar de su propia implementación.
3. El orden de los módulos después de Memory.

## Material de partida

- El brief: `base-harness/README.md` y sus imágenes, en la raíz del repo.
- La investigación: `docs/investigacion-inicial.md` (qué se aprovecha de `agent-kanban`, las condiciones de uso con sus citas y las referencias para los módulos siguientes).
