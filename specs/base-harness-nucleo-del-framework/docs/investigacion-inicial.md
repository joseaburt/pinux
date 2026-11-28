# Investigación inicial (2026-11-28)

Material que se leyó antes de escribir la spec y de qué sirve. Las rutas de `agent-kanban` son relativas a ese repositorio.

## 1. El brief

- `base-harness/README.md` (raíz de este repo) y sus imágenes:
  - `base-harness.png`: el núcleo con cinco módulos (Accounts, Model Router, Memory, Skills, Agents) y sus puertos de entrada y salida.
  - `accounts-agent-kanban-01..03.png`: la página de cuentas de `agent-kanban` (uso de 5 h y 7 días, añadir cuenta, cambio automático al llegar al límite). **Muestran correos y rutas: no se publican tal cual.**
  - `RAG-vs-OKF.png`: comparación entre RAG y carpetas de Markdown curadas (OKF). Es material para la spec de Memory.

## 2. Lo que ya resolvió `agent-kanban`

| Pieza | Archivo | Qué se aprovecha (como diseño, no como código copiado) |
| --- | --- | --- |
| Pool de cuentas | `src/main/infra/sessions/account-pool.ts` | Elegir la cuenta usada hace más tiempo (LRU round-robin); las cuentas en aviso van al final; `lastUsedAt` se anota al elegir, para que dos llamadas simultáneas reciban cuentas distintas. |
| Selector | `src/main/infra/sessions/account-selector.ts` | La estrategia de selección es intercambiable. |
| Enfriamientos | `src/main/infra/sessions/limit-state.ts` | Una cuenta agotada se aparta hasta su reinicio. El reinicio se lee del mensaje real de la CLI (formatos de Claude Code y Codex ya vistos); si no se entiende, 30 min. |
| Uso | `src/main/infra/sessions/claude-usage.ts` | Uso de las ventanas de 5 h y 7 días que Claude Code ya guarda en su `.claude.json`. No se lee ningún token ni se llama a ninguna API. |
| Perfiles | `src/main/infra/sessions/account-profiles.ts` | Una cuenta = proveedor + directorio de configuración (`CLAUDE_CONFIG_DIR` / `CODEX_HOME`) + etiqueta. Se quitan del entorno las variables que harían facturar por API (`ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, `OPENAI_API_KEY`…). |
| Relevo | `src/main/infra/sessions/relay.ts` | Si la cuenta se agota, se copia la sesión (copia verificada) a la siguiente cuenta del mismo CLI y se reanuda con `--resume`. Código de salida 75 cuando no queda ninguna. |
| Reglas | `specs/model-routing/README.md` (D-A a D-J) | Una conversación se queda en su cuenta mientras tenga cuota (la caché de prompt y el razonamiento son por cuenta). Un turno nunca repite una herramienta ya ejecutada. Las cuentas solo se saltan tras un límite real, nunca por porcentaje. |
| Portabilidad | `specs/sesiones-portables-entre-cuentas-y-agentes/README.md` (S1 a S13) | Nunca se leen ni copian credenciales. Si las dos copias de una sesión avanzaron, se bifurca y nunca se pisa. Una sola instancia viva por sesión. Los formatos de sesión de los CLI no son API pública: se comprueba la versión y se falla con un mensaje claro. |

Allí todo vive dentro de una app Electron y escribe en `~/.agent-kanban`. Aquí pasa a ser un paquete npm con puertos públicos y sin rutas fijadas en el código.

## 3. Condiciones de uso de las suscripciones

**Anthropic**, [Legal and compliance de Claude Code](https://code.claude.com/docs/en/legal-and-compliance), leída el 2026-11-28:

- Permitido: «Nor does it prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription.»
- Prohibido: «Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users.» Y: «developers may not collect, store, or intermediate Claude.ai credentials or session tokens.»
- «Advertised usage limits for Pro, Max, and Ultra plans assume ordinary, individual usage of Claude Code and the Agent SDK.»
- «The Claude Code binary must not be modified.» «Anthropic reserves the right to take measures to enforce these restrictions and may do so without prior notice.»
- La página no menciona varias cuentas ni la rotación entre ellas.

[Use the Agent SDK with your Claude plan](https://support.claude.com/en/articles/15036540-use-the-agent-sdk-with-your-claude-plan): actualización del 2026-10-07: con la sesión del plan, el Agent SDK y `claude -p` siguen descontando de los límites de la suscripción. El crédito aparte anunciado para el 15 de junio quedó en pausa («For now, nothing has changed»). Contexto: [VentureBeat, 2026-05-13](https://venturebeat.com/ai/anthropic-reinstates-openclaw-and-third-party-agent-usage-on-claude-subscriptions-with-a-catch/).

**OpenAI / Codex:** al entrar con una cuenta de ChatGPT se aplican sus términos de uso ([ayuda de Codex](https://help.openai.com/en/articles/11369540)). No se encontró una regla explícita sobre herramientas de terceros que usen el plan de forma programática. **Queda pendiente de verificar** antes de publicar el Plug de Codex.

**Conclusión aplicada en la spec:** el Plug de suscripciones lanza el binario oficial sin modificar, cada cuenta inicia sesión ella misma y el harness nunca toca credenciales. Se documenta como uso local y personal con tus propias cuentas. Un producto que atiende a terceros usa API key.

## 4. Referencias para módulos posteriores

- **Spring Framework**, [overview 3.0](https://docs.spring.io/spring-framework/docs/3.0.x/spring-framework-reference/html/overview.html): contenedor de inversión de control, módulos que se eligen según lo que se necesita, objetos simples sin dependencia del framework y un modelo de programación coherente. Es la filosofía que pide el brief.
- **LLM Wiki de Karpathy** ([gist, 2026-04-04](https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f)): una wiki en Markdown que mantiene el propio modelo, en tres capas: fuentes en bruto, la wiki y un archivo de esquema (`CLAUDE.md`/`AGENTS.md`). Tres operaciones: ingest, query y lint. `index.md` es el catálogo para navegar y `log.md` el registro cronológico. Riesgo conocido: si el índice se queda viejo, la wiki engaña. → Spec de Memory.
- **deepagents (LangChain JS)** ([backends](https://docs.langchain.com/oss/javascript/deepagents/backends)): agente con sistema de archivos, resumen, subagentes y caché de prompt de serie. El sistema de archivos es un *backend* intercambiable (en memoria, disco, compuesto, shell) y los subagentes lo comparten con el supervisor. → Specs de Agents (API key) y de Universe.
