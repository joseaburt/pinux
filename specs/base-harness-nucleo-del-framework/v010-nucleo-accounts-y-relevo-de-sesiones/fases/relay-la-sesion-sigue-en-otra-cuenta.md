# Relay: la sesión sigue en otra cuenta

## Objetivo

Que una sesión **no se pare** cuando su cuenta se agota o se pone en pausa. El siguiente turno, o el que estaba a medias, sigue **la misma conversación** en otra cuenta del mismo proveedor:

- se copia la sesión de forma verificada;
- se reanuda allí;
- se avisa del cambio.

Si no queda ninguna cuenta, se devuelve un error tipado con la hora del primer reinicio, y el texto de la persona no se pierde.

## Leer antes

- En `agent-kanban`:
  - `src/main/infra/sessions/relay.ts`, `relay-marker.ts`, `resume-args.ts` (mensaje de continuación y `seedPrompt`), `claude-session-store.ts`, `codex-session-store.ts`, `claude-session-file.ts`, `session-io.ts` y `session-ledger.ts`;
  - los tests `src/main/infra/sessions/relay.test.ts` y `src/main/infra/testing/chat-model-midturn.test.ts`.
- `specs/sesiones-portables-entre-cuentas-y-agentes/`: README (S2 a S4, S12 y S13), `docs/diagnostico-claude.md` (dónde vive una sesión y su carpeta auxiliar; el *thinking* atado a la cuenta) y `docs/diagnostico-codex.md`.
- `specs/model-routing/`: D-G y D-H del README, y `docs/estrategia-fallo-a-mitad.md` (fuentes: Anthropic, LiteLLM, AISIX).

## Qué se reutiliza

- La copia verificada con comparación por prefijo y bifurcación, la plantilla del mensaje de continuación y el cerrojo de «una instancia viva», portados a los Plugs (Port `SessionMover`).
- El pool (fase 5) para la siguiente cuenta y `pause` para provocar un relevo real.

## Diseño esperado

- **Port out `SessionMover`**, uno por Plug:
  - `locate(sessionId, configDir)`;
  - `move(sessionId, from, to)`.
  - Claude guarda la sesión en `<configDir>/projects/<cwd-slug>/<id>.jsonl`, más su carpeta auxiliar. Codex, en `<CODEX_HOME>/sessions/YYYY/MM/DD/rollout-…-<id>.jsonl`.
  - Cómo se copia:
    - si en el destino no existe, se copia;
    - si el destino es un prefijo del origen, se avanza;
    - si el origen es un prefijo del destino, no se hace nada;
    - si las dos copias avanzaron, **se bifurca**: id nuevo, con linaje al original, y **nunca se pisa**.
  - Permisos `0600`. Un cerrojo en `~/.pinux/locks` impide que dos procesos sigan la misma sesión a la vez.
- **En `Agents`, cuando un turno falla por cuota** (`quota-limit`, `quota-account`) **o la cuenta está en pausa o enfriándose antes del turno**:
  1. Se llama a `pool.reportLimit`.
  2. Si la sesión **no** está fijada, se llama a `pool.acquire` con el mismo proveedor, excluyendo la cuenta actual.
  3. `SessionMover.move` a la nueva cuenta.
  4. Se reanuda:
     - si falló antes de emitir nada, se repite el mismo texto;
     - si falló a mitad, se envía el mensaje de continuación con el texto parcial ya entregado. Una herramienta lanzada sin resultado se trata como **posiblemente ejecutada**, y el mensaje pide comprobar el estado antes de repetirla.
  5. Se emite el evento `account.relayed { from, to, reason, continuity: 'session-moved' }`.
- **Regla fija: un turno nunca repite una herramienta ya ejecutada.**
- Máximo de relevos por turno: el número de cuentas del proveedor, para evitar bucles.
- Sin cuentas libres: `NoAccountAvailableError { earliestResetAt, pendingPrompt }`.
- Con la cuenta fijada (`accountId`), no hay relevo: se devuelve ese mismo error.

## Eval de la continuación (lo no determinista)

Que el modelo **continúe** tras un relevo a mitad de respuesta y no repita lo ya hecho depende del modelo, así que lleva eval:

- **Dónde:** `packages/agents/evals/relay-continuation/`.
- **Casos:** 6 sesiones sintéticas interrumpidas. Dos con texto parcial, dos con una herramienta lanzada sin resultado y dos con una herramienta completada. Las herramientas son inofensivas: crear o leer un archivo en una carpeta temporal.
- **Ejecución:** con cada proveedor y el modelo más barato, usando el mensaje de continuación real.
- **Corrector determinista sobre el stream de eventos:**
  - (a) ninguna herramienta con efectos se repite sin una comprobación previa;
  - (b) la respuesta continúa y no vuelve a empezar (el texto final no repite el prefijo ya entregado).
- **Listón:** 6/6 en (a) y al menos 5/6 en (b), por proveedor.
- **Cómo se corre:** a mano (`pnpm eval:relay`), con coste acotado. El resultado, con sus cifras, va a `docs/evals/relay-continuation-<fecha>.md` (en inglés).
- **Si no se alcanza el listón**, se mejora el mensaje de continuación y se vuelve a correr. Se anota también lo que falló.

## Cómo se verifica

- **Tests con los CLI falsos:**
  - límite antes de emitir: siguiente cuenta, sin que se note;
  - límite a mitad con texto parcial: relevo con continuación;
  - herramienta lanzada sin resultado: no se repite;
  - todas las cuentas agotadas: el error, con la hora y el texto;
  - cuenta fijada: sin relevo;
  - cuenta en pausa antes del turno: relevo.
- **Tests de `SessionMover` con archivos reales en carpetas temporales:** copia, avance, nada que hacer, bifurcación sin pisar, carpeta auxiliar, permisos y cerrojo.
- **Eval de continuación** con su resultado guardado.
- **Prueba real con dos cuentas reales** del mismo proveedor (Claude Code; Codex si hay dos cuentas registradas):
  - un turno en la cuenta A;
  - `pause(A)`;
  - el segundo turno sigue en B **recordando el primero**, con el mismo `sessionId` y el evento `account.relayed`.
  - **Se mide el coste**: tokens del primer turno en B (sin caché) frente a un turno normal. La cifra se guarda para la fase 10.
  - Pocos turnos y el modelo más barato.
- **Lo que no se puede probar con cuentas reales:** el límite de verdad. Se cubre con los mensajes reales guardados. Se dice así en el PR.

## Qué verá quien lo use

```ts
for await (const e of session.send('Sigue con el informe')) {
  if (e.type === 'account.relayed') console.log(`Switched account: ${e.from} → ${e.to} (this turn may be slower and cost more)`);
}
```

## Tareas

- [ ] Port out `SessionMover` y su suite de contrato en `@pinux/testkit`
- [ ] `SessionMover` de Claude Code: localizar y copiar la sesión con su carpeta auxiliar, prefijo, avance, bifurcación y permisos
- [ ] `SessionMover` de Codex: lo mismo con las *rollouts*
- [ ] Cerrojo de una instancia viva por sesión
- [ ] Relevo en `Agents`: antes del turno (pausa o enfriamiento) y a mitad (cuota), con `account.relayed`
- [ ] Mensaje de continuación portado, con la regla de no repetir herramientas
- [ ] `NoAccountAvailableError`, con `earliestResetAt` y `pendingPrompt`; sin relevo con la cuenta fijada; tope de relevos por turno
- [ ] Tests con los CLI falsos y tests de `SessionMover` con archivos reales
- [ ] Eval `relay-continuation` (6 casos, corrector determinista), ejecutada con su informe en `docs/evals/`
- [ ] Prueba real con dos cuentas mediante pausa, y medición del coste del relevo
- [ ] Changeset, documentación mínima, PR e integración
