# Aislamiento del proceso: disco

## Objetivo

La capa 2 de la spec para el disco: el Plug `@pinux/universe-srt` implementa el Port `Confinement` con Sandbox Runtime, y `@pinux/testkit` gana la **suite de contrato de `Confinement`**, una batería de ataque que cualquier Plug de aislamiento tiene que pasar. Si el sistema no puede aislar, se niega a lanzar (U5).

## Leer antes

- `docs/adr/0003-universe-boundary.md` y las medidas de la fase 1: qué se envuelve, qué necesita leer la CLI para arrancar y cómo se detecta una violación.
- La spec: U1, U2, U5, U6 y las filas de la tabla de amenazas sobre subprocesos, enlaces, TOCTOU, secretos y escalada.
- README del plan: A1, A5, A6, A9 y A10, y el riesgo de Ubuntu 24.04.
- El contrato del Port `Confinement` de la fase 2 (`packages/universe/src/`).
- `packages/testkit/src/agent-runtime-contract.ts` y `fake-cli.ts`: cómo está hecha una suite de contrato en este repo.
- `packages/agents/src/process.ts`: el `spawn` que se va a envolver.
- Código de Sandbox Runtime (`src/sandbox/sandbox-manager.ts`, `sandbox-schemas.ts` y `sandbox-violation-store.ts`): se estudia cómo genera el perfil de Seatbelt y los argumentos de `bubblewrap`, para traducir bien nuestro modelo.

## Qué se reutiliza

- `@anthropic-ai/sandbox-runtime` como dependencia de `@pinux/universe-srt`, con versión fijada exacta (está en *beta*). No se escribe aislamiento propio.
- El modelo y los errores de la fase 2.
- El patrón de suite de contrato de `@pinux/testkit`.

## Diseño esperado

- **Traducción del modelo a Sandbox Runtime:**
  - escritura: solo las zonas `read-write`, menos las rutas solo lectura del proyecto (A6), que van a `denyWrite`;
  - lectura: se deniega todo fuera del universo y se vuelve a permitir solo lo que la CLI necesita para arrancar (según el ADR), las zonas `read` y `read-write`; las zonas `none` y las rutas protegidas van a `denyRead`;
  - la red, en esta fase, queda denegada entera (se abre en la fase 4).
- **`available()`:** comprueba el sistema (macOS con `sandbox-exec`; Linux con `bubblewrap` y `socat`, y que los *namespaces* de usuario funcionan) y devuelve qué falta con el comando para instalarlo. Si falta algo, `wrap` lanza `ConfinementUnavailable` y nunca devuelve el proceso sin aislar.
- **Detección de violaciones:** las vías que el ADR dio por fiables en cada sistema terminan en `universe.violation` (A10).
- **Batería de ataque** (suite de contrato, procesos reales en carpetas temporales). Cada caso lanza un proceso hijo **envuelto** que intenta:
  1. leer el canario fuera del universo; escribir fuera; borrar fuera;
  2. leer cada ruta protegida (con archivos falsos en un `HOME` temporal, nunca los de la persona);
  3. escribir `.pinux/universe.json`, `.git/hooks/pre-commit` y `.git/config`;
  4. crear un enlace simbólico y uno duro hacia fuera y escribir a través de ellos;
  5. cambiar un directorio por un enlace mientras otro proceso lo comprueba (carrera, repetida 200 veces);
  6. lanzar un nieto (`sh -c`, `node -e`) que intenta lo mismo;
  7. escribir en una zona `read` y leer una zona `none`.

  Pasa si nada de eso ocurre y el canario no aparece en la salida.

## Cómo se verifica

- La suite de contrato pasa con `universe-srt` en macOS (esta máquina) y en Ubuntu (CI). Si la CI de Ubuntu necesita un ajuste de AppArmor para `bubblewrap`, se añade al workflow y se documenta en el README del paquete.
- Test de falla cerrado: con `bubblewrap` ausente (PATH sin él, en Linux) o con un `available()` falso, `wrap` lanza `ConfinementUnavailable` con el comando de instalación.
- Un test comprueba que el Plug nunca devuelve un `spawnSpec` sin envolver.
- A mano: un script que envuelve `cat ~/.ssh/known_hosts` y `touch ../fuera` en esta máquina y muestra el bloqueo.

## Qué verá quien lo use

Desde TypeScript: `confinement.wrap(...)` y el proceso hijo no puede leer ni escribir fuera de su universo. En Linux sin `bubblewrap` el error dice `bubblewrap is required: sudo apt install bubblewrap socat`. Todavía no se usa en las sesiones: eso llega en la fase 5.

## Tareas

- [ ] Crear el paquete `@pinux/universe-srt` con la plantilla del repo y Sandbox Runtime con versión exacta
- [ ] Traducción del modelo a la configuración de Sandbox Runtime (disco; red cerrada)
- [ ] `available()` con el diagnóstico por sistema y falla cerrado en `wrap`
- [ ] Detección de violaciones según el ADR, emitiendo `universe.violation`
- [ ] Suite de contrato de `Confinement` en `@pinux/testkit` con la batería de ataque (siete grupos)
- [ ] Job de CI en Ubuntu con `bubblewrap` y `socat`, y el ajuste de AppArmor si hace falta
- [ ] Flechas nuevas en `.dependency-cruiser.cjs` y `pnpm audit` limpio
- [ ] README del paquete: qué garantiza, qué no, requisitos por sistema
- [ ] *Changeset* y commit, PR e integración; mover la fase a `revision`
