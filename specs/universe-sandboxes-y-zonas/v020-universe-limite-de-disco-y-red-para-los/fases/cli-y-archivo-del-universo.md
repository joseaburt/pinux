# CLI y archivo del universo

## Objetivo

Que la persona use Universe desde la terminal:

- `pinux chat` va dentro de su universo, muestra lo bloqueado y, al empezar, los dominios que añade el proyecto;
- `.pinux/universe.json` define el universo del proyecto (P1);
- las opciones `--universe`, `--zone`, `--allow-domain` y `--dangerously-skip-universe` lo cambian solo para esa sesión;
- `pinux universe` enseña el universo y lo comprueba sin lanzar nada.

Los mensajes están en inglés (A8 de la 0.1).

## Leer antes

- README del plan: «Cómo se verá» (los cinco puntos son los criterios de esta fase), P1 a P3, A2 a A4, A7 y A8.
- `packages/cli/src/`: `program.ts` (opciones de `chat`), `chat.ts` (`toolLine`, `RELAY_NOTICE`: el aviso de relevo es el modelo para el aviso de bloqueo), `format.ts` (`styler`) y `errors.ts` (`EXIT`).
- La fase CLI de la 0.1: `specs/base-harness-nucleo-del-framework/v010-nucleo-accounts-y-relevo-de-sesiones/fases/cli-pinux.md` (códigos de salida, salida `--json` y tests e2e).
- El esquema del archivo y los errores de la fase 2.

## Qué se reutiliza

- `commander`, el `styler` y los códigos de salida que ya usa la CLI.
- `Universes.resolve` y `Universes.check`: la CLI no tiene lógica propia, solo llama a los Ports in.
- Los tests e2e de la CLI de la 0.1 y sus CLI falsos.

## Diseño esperado

- **`pinux chat`:**
  - `--universe <dir>`: otra raíz;
  - `--zone <path>:<none|read|read-write>`: repetible;
  - `--allow-domain <domain>`: repetible;
  - `--dangerously-skip-universe`: pide escribir el motivo (o `--reason`) y muestra un aviso en rojo cada vez que se usa.
  - Al empezar imprime una línea con el universo (`universe: ~/proj (read-write) · 2 zones · network: claude defaults + registry.npmjs.org (from .pinux/universe.json)`).
  - Cada violación se imprime como `blocked: read ~/.ssh/id_rsa (protected path)` o `blocked: network example.com (not in allowed domains; use --allow-domain example.com)`.
- **`pinux universe`** (por defecto, `show`): el universo resuelto de la carpeta actual, regla por regla y con su origen. `--json` para máquinas.
- **`pinux universe check <path> [--write]`:** dice `allowed` o `denied` y por qué. Sale con 0 o con 1.
- **`pinux universe init`:** crea `.pinux/universe.json` con un ejemplo comentado en el README (JSON sin comentarios) y no sobrescribe uno que ya existe.
- **Errores:**
  - archivo inválido: dice ruta, campo y motivo;
  - sin aislamiento: dice qué instalar;
  - archivo que intenta salir del proyecto: lo rechaza y dice cómo hacerlo con una opción (A3).
  - Cada error tiene su código de salida documentado.

## Cómo se verifica

- Tests e2e de la CLI con los CLI falsos y `Confinement` real:
  - `chat` sin opciones: el falso intenta leer el canario y se ve la línea `blocked:`;
  - `chat` con `--zone` y `--allow-domain`;
  - `--dangerously-skip-universe`: aviso y evento;
  - `universe`, `universe check` y `universe init`;
  - archivo inválido y archivo que sale del proyecto;
  - dominios del archivo mostrados al empezar (A4).
- A mano, en esta máquina, con `claude` real (máximo 6 turnos con `haiku`): los puntos 1 a 4 de «Cómo se verá» del plan, tal cual. Se anota el coste.

## Qué verá quien lo use

Los cinco puntos de «Cómo se verá» del README del plan, en la terminal (el quinto, el ejemplo en TypeScript, llega en la fase 7).

## Tareas

- [ ] Opciones de `pinux chat`: `--universe`, `--zone`, `--allow-domain`, `--dangerously-skip-universe` y `--reason`
- [ ] Línea de universo al empezar y línea `blocked:` por cada violación
- [ ] `pinux universe` (`show`, `check`, `init`) con salida `--json`
- [ ] Errores y códigos de salida documentados
- [ ] Tests e2e de la CLI (los casos de arriba)
- [ ] Prueba a mano con `claude` real (máximo 6 turnos) y anotar el coste
- [ ] README de `@pinux/cli` al día
- [ ] *Changeset* y commit, PR e integración; mover la fase a `revision`
