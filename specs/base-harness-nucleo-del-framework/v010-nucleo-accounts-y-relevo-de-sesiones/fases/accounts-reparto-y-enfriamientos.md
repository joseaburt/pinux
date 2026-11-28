# Accounts: reparto y enfriamientos

## Objetivo

El `AccountPool`, el cerebro que elige con qué cuenta se trabaja:

- reparte las sesiones nuevas en round-robin, eligiendo la cuenta usada hace más tiempo;
- pone al final las cuentas en aviso;
- aparta las agotadas hasta que se reinician;
- permite pausar una cuenta a mano hasta una hora;
- nunca da la misma cuenta a dos peticiones simultáneas si hay otra libre.

## Leer antes

- En `agent-kanban`:
  - `src/main/infra/sessions/account-pool.ts`: `ProfileAccountPool`, `ACCOUNT_COOLDOWN_MS`, `AUTH_COOLDOWN_MS`, `lastUsedAt` al elegir y la cola serializada;
  - `account-selector.ts` (`LruRoundRobinSelector`);
  - `limit-state.ts` (`parseResetTime` y `DEFAULT_COOLDOWN_MS`);
  - `pool-state.ts`;
  - `orchestrator-accounts.ts` (`detectQuota`);
  - las muestras reales de límites en `src/main/infra/sessions/fixtures/limites-reales.md` y `specs/model-routing/docs/muestras/`;
  - los tests `src/main/infra/testing/account-pool.test.ts` y `fake-clock.ts`;
  - `specs/model-routing/README.md`, decisiones 3, 5 y 8, y D-D.
- README del plan, A4.

## Qué se reutiliza

- El algoritmo de reparto, `parseResetTime` con sus formatos reales y `detectQuota`, portados y en inglés.
- El cerrojo del `StateStore` (fase 2) para serializar entre procesos.

## Diseño esperado

- **Port in `AccountPool`:**
  - `acquire({ provider, pin?, exclude? })` → `{ accountId, env }` o `null`;
  - `reportLimit(accountId, { message?, resetsAt?, kind })`, donde `kind` es `limit`, `account` (impago o sin saldo) o `auth`;
  - `pause(accountId, until?)` y `resume(accountId)`;
  - `status()`: por cuenta, `ready`, `warning`, `cooling(until)`, `paused(until)`, `disabled` o `logged-out`.
- **Port out `AccountSelector`**: la estrategia es intercambiable. La de serie es la de `agent-kanban` (LRU round-robin, cuentas en aviso al final y el `order` como desempate).
- **Reglas copiadas de `agent-kanban`:**
  - `lastUsedAt` se anota **al elegir**, de forma estrictamente creciente.
  - Una cuenta está en aviso si supera el 75 % de alguna ventana o si la CLI marcó `allowed_warning`. El aviso deja de contar cuando su ventana se reinicia.
  - **Nunca se salta una cuenta por porcentaje**: solo tras un límite real.
  - Enfriamiento hasta la hora de reinicio leída del mensaje. Si el mensaje no la trae: 30 min por límite, 6 h por problema de la cuenta y 30 min sin sesión.
  - Una cuenta fijada (`pin`) nunca se sustituye por otra.
- Eventos: `accounts.cooldown.started`, `accounts.cooldown.ended`, `accounts.paused` y `accounts.resumed`.

## Cómo se verifica

- **Tests con reloj falso:**
  - con 3 cuentas y 9 adquisiciones, cada cuenta sale 3 veces;
  - una cuenta en aviso va al final;
  - una cuenta enfriándose no sale hasta su hora, y después vuelve;
  - una pausa con hora caduca sola;
  - con `pin` y `exclude`, el resultado es el esperado.
- **Concurrencia:**
  - `Promise.all` de 3 `acquire` da 3 cuentas distintas;
  - dos procesos hijos que adquieren a la vez reciben cuentas distintas.
- **`parseResetTime` contra todas las muestras reales** de Claude Code y Codex, más casos inválidos (hora pasada, más de 8 días).
- **Sin modelos reales.** Opcionalmente, en esta máquina, `status()` sobre las cuentas registradas en la fase 3 (solo lectura).

## Qué verá quien lo use

```ts
await pool.status();
// [{ id: 'claude-code-a', state: 'ready' },
//  { id: 'claude-code-b', state: 'warning', window: 'fiveHour', percent: 82 },
//  { id: 'claude-code-c', state: 'cooling', until: '2026-11-28T17:10:00+01:00' }]
await pool.pause('claude-code-a', new Date('2026-11-28T18:00'));
```

## Tareas

- [x] Port in `AccountPool` y Port out `AccountSelector`, con el selector LRU de serie
- [x] Estado del pool (`lastUsedAt`, último uso visto, enfriamientos y pausas) en el `StateStore`
- [x] `acquire` serializado dentro del proceso y entre procesos, con `pin` y `exclude`
- [x] `reportLimit` con `parseResetTime` y los plazos por defecto según el tipo
- [x] `pause` y `resume`, con caducidad automática
- [x] `status()` y los eventos del pool
- [x] Portar `parseResetTime` y `detectQuota` con todas las muestras reales como tests de contrato
- [x] Tests con reloj falso y de concurrencia (en el mismo proceso y entre dos procesos)
- [x] Changeset, documentación mínima, PR e integración
