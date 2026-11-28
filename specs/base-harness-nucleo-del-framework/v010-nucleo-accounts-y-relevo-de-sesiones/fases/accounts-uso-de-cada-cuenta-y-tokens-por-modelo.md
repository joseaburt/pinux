# Accounts: uso de cada cuenta y tokens por modelo

## Objetivo

Que Accounts responda a dos preguntas sobre cada cuenta:

1. **Cuánta cuota le queda**: ventanas de 5 h y de 7 días, cuándo se reinicia cada una y la antigüedad del dato.
2. **Cuántos tokens ha gastado por modelo**: un diccionario con entrada, salida y caché, que se puede leer y fijar. La fase 6 lo alimenta con cada turno.

Además, la actividad de cada cuenta: número de sesiones y la última vez que se usó. Es lo que muestran las capturas de `agent-kanban`.

## Leer antes

- `base-harness/accounts-agent-kanban-01.png` y `-02.png`: qué datos ve la persona.
- README del plan, A5.
- En `agent-kanban`:
  - `src/main/infra/sessions/claude-usage.ts` (`readUsage`, `scanActivity`);
  - `src/main/infra/sessions/pool-state.ts`;
  - `src/main/infra/sessions/codex-session-store.ts`: dónde y cómo se guardan las *rollouts* de Codex;
  - `src/main/infra/agents/fixtures/usage-turn.jsonl`;
  - `specs/model-routing/README.md`, decisión 12 (se gasta cuota, no dinero; el `costUsd` de Claude es teórico) y D-J (el `usage` de Claude es acumulado por sesión; el de Codex, por turno).

## Qué se reutiliza

- `readUsage` y `scanActivity`, portados al Plug de Claude Code.
- La lectura de *rollouts* de `codex-session-store.ts`, para el Plug de Codex.

## Diseño esperado

- **Port in, en `Accounts`:**
  - `usage(id)` → `{ fetchedAt, fiveHour: { percent, resetsAt } | null, sevenDay: { … } | null, source }`. Si no hay dato, `null` con el motivo. **Nunca se estima.**
  - `activity(id)` → `{ sessions, lastActivityAt }`.
  - `tokenUsage(id)` → `{ [model]: { input, output, cacheRead, cacheWrite } }`.
  - `setTokenUsage(id, dict)`: sobrescribe, por ejemplo para ponerlo a cero o importarlo.
  - `recordTokenUsage(id, model, delta)`: suma; es lo que usará la fase 6.
- **Port out `UsageReader`**, uno por proveedor:
  - **Claude Code**: `cachedUsageUtilization` del `.claude.json` de la cuenta. El dato se descarta si su `accountUuid` no coincide con el de `oauthAccount`, porque eso indica que se cambió de login en esa carpeta.
  - **Codex**: el último evento con `rate_limits` en la *rollout* más reciente de `<CODEX_HOME>/sessions/YYYY/MM/DD/`. `primary` (`window_minutes: 300`) es la ventana de 5 h y `secondary` (`window_minutes: 10080`) la de 7 días. `resets_at` viene en segundos epoch. `credits` se ignora. Comprobado en esta máquina el 2026-11-28.
- Los tokens por cuenta se guardan en el `StateStore` (`token-usage.json`, con versión).
- Si un formato no se reconoce, se devuelve `null` con un diagnóstico. Nunca se rompe.

## Cómo se verifica

- **Muestras reales anonimizadas como tests de contrato**:
  - un `.claude.json` con solo los campos de uso y de identidad, y datos falsos;
  - un fragmento de *rollout* de Codex con eventos `token_count`.
  - Se anota la versión del CLI de cada muestra (`claude` 2.1.329 en esta máquina; la de `codex` se mira al hacer la fase).
- **Suite de contrato de `UsageReader`** en `@pinux/testkit`, contra los dos Plugs.
- **Tests de borde:**
  - sin archivo;
  - dato de otra cuenta;
  - ventanas ya reiniciadas;
  - formato desconocido;
  - `setTokenUsage` seguido de `recordTokenUsage`;
  - dos procesos que registran tokens a la vez.
- **Prueba real en esta máquina** (solo lectura): el uso de cada cuenta registrada coincide con el que muestra Ajustes > Cuentas de `agent-kanban` para la misma carpeta, y el de Codex con `/status` dentro de `codex`. Se anota en el PR sin datos personales.

## Qué verá quien lo use

```ts
await accounts.usage('claude-code-trabajo');
// { fetchedAt: '2026-11-28T14:02:00Z', fiveHour: { percent: 29, resetsAt: '…' }, sevenDay: { percent: 11, resetsAt: '…' }, source: 'claude-code' }
await accounts.tokenUsage('claude-code-trabajo');
// { 'claude-sonnet-…': { input: 1200, output: 340, cacheRead: 8000, cacheWrite: 0 } }
```

## Tareas

- [x] Port out `UsageReader` y su suite de contrato en `@pinux/testkit`
- [x] Plug de Claude Code: `usage` (con la comprobación de `accountUuid`) y `activity`
- [x] Plug de Codex: `usage` desde las *rollouts* y `activity`
- [x] Muestras reales anonimizadas como tests de contrato, con la versión del CLI
- [x] Port in: `usage`, `activity`, `tokenUsage`, `setTokenUsage` y `recordTokenUsage`, persistidos en el `StateStore`
- [x] Tests de borde y de concurrencia
- [x] Prueba real de solo lectura en esta máquina, comparada con `agent-kanban` y con `/status`
- [x] Changeset, documentación mínima en los README, PR e integración
