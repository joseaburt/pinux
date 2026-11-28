# Agents: sesiones por turnos con Claude Code y Codex

## Objetivo

`@pinux/agents` (mínimo): abrir una sesión con un agente CLI (Claude Code o Codex), enviarle turnos y recibir la respuesta en streaming como eventos tipados.

- Cada turno usa una cuenta que da el pool.
- La sesión se queda en su cuenta mientras esta tenga cuota.
- Los tokens de cada turno se apuntan en Accounts.

El relevo a otra cuenta es la fase 7. Aquí, un turno que falla por cuota termina con un fallo bien clasificado.

## Leer antes

- En `agent-kanban`:
  - `src/main/infra/agents/claude-agent-runner.ts`, `codex-agent-runner.ts`, `stream-normalizer.ts`, `codex-stream-normalizer.ts`, `failure-classifiers.ts`, `cli-chat-model.ts`, `agent-env.ts` y `process-tree.ts`;
  - `src/main/core/common/workspace/chat-model.type.ts`: el contrato de ChatModel, `AttemptOutcome` y el `session` tipado;
  - para los tests: `src/main/infra/testing/fake-claude.mjs`, `fake-codex.mjs`, `chat-model-contract.ts` y `scripted-chat-model.ts`;
  - `specs/orquestador-de-agentes-en-paralelo/docs/contrato-claude.md`, §3: `--resume` es la misma sesión, y los acumulados son de la sesión;
  - `specs/model-routing/README.md`, D-A, D-G y D-J (cómo se suma el `usage` del turno).
- La ayuda actual de los dos CLI (`claude --help`, `codex exec --help`), para confirmar los flags de la versión instalada: modelo, esfuerzo de razonamiento, modo de permisos, `--resume`.

## Qué se reutiliza

- Los runners, los normalizadores de stream y los clasificadores de fallo, portados a los Plugs.
- `fake-claude.mjs` y `fake-codex.mjs`, llevados a `@pinux/testkit`.
- Accounts y el pool (fases 3, 4 y 5).

## Diseño esperado

- **Port in `Agents`:**
  - `open({ provider, model?, effort?, cwd, permissionMode?, systemPrompt?, accountId? })` → `Session`. `accountId` fija la cuenta; si no se da, la elige el pool.
  - `session.send(text, { signal? })` → `Turn`: se puede iterar (`for await` de eventos) y tiene `turn.result`.
  - `session.ref`, serializable: `{ provider, accountId, sessionId, started }`.
  - `agents.resume(ref)`.
  - Registro opcional de sesiones en el `StateStore` (id, proveedor, cuenta, carpeta, fecha y título), para que la CLI pueda listarlas y retomarlas.
- **Eventos (`AgentEvent`)**:
  - `turn.started`, `text.delta`, `text.completed`, `tool.started`, `tool.completed`, `usage`, `turn.completed`;
  - `turn.failed`, con `kind` = `quota-limit`, `quota-account`, `auth`, `transient` o `unknown`;
  - `account.relayed` se añade en la fase 7.
- **Port out `AgentRuntime`**, uno por Plug:
  - `runTurn({ env, sessionId?, prompt, options, signal })` → eventos normalizados y la información de salida.
  - Claude: `claude -p --output-format stream-json --verbose` (con `--resume <id>` a partir del segundo turno).
  - Codex: `codex exec --json` (con `codex exec resume <id>`).
  - Se lanza **sin shell**, con el entorno limpio y el de la cuenta, en la carpeta `cwd`. `signal` mata el árbol de procesos.
- **Tokens:** el `modelUsage` de Claude es acumulado de la sesión, así que el turno es la resta. El de Codex ya es por turno. Se llama a `accounts.recordTokenUsage` por modelo. El coste de Codex es `null`, nunca 0.
- **Fallos:** solo se clasifican como cuota los mensajes **reconocidos**. Un proceso que cae sin más es `unknown` y no se trata como agotamiento.

## Cómo se verifica

- **Suite de contrato de `AgentRuntime`** en `@pinux/testkit`, contra los dos Plugs con los CLI falsos:
  - texto en streaming;
  - herramienta;
  - el segundo turno conserva el `sessionId`;
  - aborto;
  - límite antes de emitir y a mitad;
  - error de sesión;
  - proceso que cae.
- **Tests de los clasificadores** con los mensajes reales guardados.
- **Test de tokens**: tres turnos de Claude falso con acumulados dan tres restas correctas; tres de Codex se suman tal cual.
- **Test del centinela** de la fase 3, ampliado a los eventos de `Agents`.
- **Prueba real acotada** (fuera de la CI: `pnpm smoke:real`). Con una cuenta registrada de cada proveedor y el modelo más barato, dos turnos: «Responde solo: hola» y «¿Qué te pedí antes? Responde en 5 palabras».
  - El segundo turno recuerda el primero y conserva el `sessionId`.
  - Los tokens aparecen en `tokenUsage`.
  - Se anotan el coste y la duración en el PR.

## Qué verá quien lo use

```ts
const session = await agents.open({ provider: 'claude-code', model: 'haiku', cwd: process.cwd() });
for await (const event of session.send('Responde solo: hola')) {
  if (event.type === 'text.delta') process.stdout.write(event.text);
}
const turn = session.send('¿Qué te pedí antes?');
console.log((await turn.result).text); // remembers the first turn: same session
```

## Tareas

- [x] Paquete `@pinux/agents`: Port in `Agents`, `Session`, `Turn` y los tipos `AgentEvent`
- [x] Port out `AgentRuntime` y su suite de contrato en `@pinux/testkit`, con `fake-claude` y `fake-codex` portados
- [x] Plug de Claude Code: `runTurn` con stream-json, `--resume`, opciones, entorno de la cuenta y aborto
- [x] Plug de Codex: `runTurn` con `exec --json`, `resume`, opciones, entorno de la cuenta y aborto
- [x] Clasificadores de fallo por proveedor, con las muestras reales
- [x] La sesión se queda en su cuenta; el pool la da al abrir; `accountId` la fija
- [x] Cálculo del uso en tokens por turno y `recordTokenUsage`
- [x] Registro opcional de sesiones y `agents.resume(ref)`
- [x] Tests (contrato, clasificadores, tokens, centinela)
- [x] Script `pnpm smoke:real` y la prueba real acotada, con el coste anotado
- [x] Changeset, documentación mínima, PR e integración
