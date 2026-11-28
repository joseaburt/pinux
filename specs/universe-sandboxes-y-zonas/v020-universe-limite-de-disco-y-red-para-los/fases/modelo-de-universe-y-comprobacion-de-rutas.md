# Modelo de Universe y comprobación de rutas

## Objetivo

Crear `@pinux/universe` con la capa 1 de la spec (U1): el modelo, la resolución del universo de una sesión, la comprobación de rutas, el esquema del archivo `.pinux/universe.json`, los errores tipados y los eventos. Sin dependencias del sistema operativo, para que funcione también en el navegador (como el núcleo, D3).

Aquí se **cierran los nombres públicos** del módulo: después de publicarlos, cambiarlos rompe a quien los use.

## Leer antes

- La spec: «Qué es», «Decisiones cerradas», U1, U4 a U7 y la tabla de amenazas (filas de rutas, enlaces, TOCTOU y universo mal definido).
- README del plan: P1, P3, P4, A1 a A6 y A8.
- El vocabulario de la spec madre (`base-harness-nucleo-del-framework/README.md`): `Universe` y `Zone` son palabras propias (★).
- `packages/harness/src/`: `module.ts`, `ports.ts`, `plug.ts`, `errors.ts`, `events.ts` y `state.ts`. Es el contrato de módulo, los tokens tipados, los errores estables y los eventos que hay que seguir.
- `packages/accounts/src/module.ts` y `ports.ts`: un módulo real de la 0.1 como plantilla.
- `docs/writing-a-plug.md` y `docs/concepts.md`.
- `.dependency-cruiser.cjs`: dónde añadir las flechas de A1.

## Qué se reutiliza

- El contrato de módulo, los Ports y los errores del núcleo; nada de esto se reinventa.
- Para el esquema, el mismo enfoque de validación que ya usa el estado del harness (`state.ts`). Si no basta, se compara con una librería madura (zod o valibot) y se decide en el commit.
- Para normalizar rutas, `node:path` en el Plug de Node; el modelo trabaja con rutas ya resueltas que le pasa un Port, así sigue sin depender del sistema.

## Diseño esperado

- **Modelo:**
  - `Universe`: raíz absoluta y real, nivel base, zonas, dominios permitidos y origen de cada regla (por defecto, archivo, opción o código) para poder explicarla.
  - `Zone`: ruta y nivel (`none`, `read`, `read-write`). Gana la zona más específica (el prefijo más largo).
  - Rutas protegidas (A5) y rutas solo lectura del proyecto (A6): constantes públicas y documentadas, que no se pueden quitar con zonas.
  - El universo sin limitar (A8) es un valor explícito con un motivo obligatorio. Nunca se obtiene por omisión.
- **Resolución** (`Universes.resolve`): carpeta de trabajo + archivo del proyecto + opciones → `Universe`. Reglas:
  - sin nada, el universo es la carpeta de trabajo con nivel `read-write` (P4);
  - un universo definido con zonas debe declarar su nivel base;
  - el archivo del proyecto no puede salir de su carpeta ni abrir rutas protegidas (A3), y si lo intenta se rechaza con un error que dice qué línea y por qué;
  - la raíz `/` o una raíz que contiene rutas protegidas sin protegerlas se rechaza.
- **Comprobación** (`Universes.check(path, access)`): resuelve `..`, `~` y enlaces simbólicos (con el Port de rutas), y devuelve `allowed` o `denied` con la regla que decide. La capa 1 es para dar errores claros y para la API. La garantía la da la capa 2 (fase 3), y eso se dice en el código y en la documentación.
- **Errores** (D6): por ejemplo `UniverseConfigInvalid` (con ruta del archivo y motivo), `UniverseEscape` y `ConfinementUnavailable` (se usa en la fase 3). Los nombres se fijan aquí.
- **Eventos** (D5): `universe.resolved`, `universe.violation` (qué, regla, vía de detección) y `universe.disabled`. Se enmascaran rutas de usuario con el `secrets.ts` del núcleo cuando proceda.
- **Port `Confinement`** (solo el contrato, sin Plug): `available()` devuelve qué puede aislar este sistema y qué falta; `wrap(spawnSpec, policy)` devuelve un `spawnSpec` aislado. La forma exacta sale del ADR 0003 (fase 1).

## Cómo se verifica

- Tests unitarios del modelo: precedencia (opción > archivo > defecto), zona más específica, niveles, rutas protegidas inamovibles y universo sin limitar solo explícito.
- **Batería de rutas hostiles** contra `check`, con carpetas temporales reales: `..` encadenados, `~`, rutas absolutas fuera, enlaces simbólicos hacia fuera y en cadena, enlaces duros, mayúsculas en macOS (sistema de archivos que no distingue mayúsculas), Unicode normalizado de dos formas, rutas con `\0`, la propia `.pinux/universe.json` y `.git/hooks`.
- Tests del esquema: archivo válido, inválido, con campos desconocidos y con rutas que salen del proyecto. Cada error dice la ruta del archivo y el motivo.
- Chequeo de arquitectura: `universe` solo importa de `harness`.
- Cobertura dentro del umbral.

## Qué verá quien lo use

Desde TypeScript: `universes.resolve({ cwd })` devuelve el universo de la carpeta, y `universes.check("~/.ssh/id_rsa", "read")` devuelve `denied` con el motivo «protected path». Un `.pinux/universe.json` mal escrito da un error que dice qué línea falla y por qué. Todavía no aísla ningún proceso: eso llega en la fase 3.

## Tareas

- [ ] Crear el paquete `@pinux/universe` con la plantilla de la 0.1 (tsconfig, build, README, vitest, `publint` y `attw`)
- [ ] Modelo: `Universe`, `Zone`, niveles, rutas protegidas, rutas solo lectura del proyecto y universo sin limitar explícito
- [ ] Esquema de `.pinux/universe.json` y su validación con errores que dicen ruta y motivo
- [ ] `Universes.resolve` con la precedencia y las reglas del archivo del proyecto (A3)
- [ ] `Universes.check` con resolución de enlaces a través de un Port de rutas, y su Plug de Node
- [ ] Errores tipados y eventos del módulo
- [ ] Contrato del Port `Confinement` según el ADR 0003
- [ ] Batería de rutas hostiles
- [ ] Flechas nuevas en `.dependency-cruiser.cjs`
- [ ] README del paquete con un ejemplo que compila
- [ ] *Changeset* (minor) y commit, PR e integración; mover la fase a `revision`
