# Andamiaje del monorepo

## Objetivo

Dejar el workspace listo para paquetes TypeScript publicables:

- la estructura de `packages/`;
- la configuración compartida;
- build, tests con cobertura, lint, tipos y chequeo de arquitectura;
- la CI ampliada;
- changesets con versión común.

Al terminar no hay ninguna funcionalidad todavía, pero cualquier paquete nuevo nace con las reglas de calidad del repo.

## Leer antes

- En este repo: `AGENTS.md`, `CONTRIBUTING.md`, `package.json`, `pnpm-workspace.yaml`, `.github/workflows/ci.yml`, `.changeset/config.json` y `commitlint.config.js`.
- El README de la spec (D1, D2 y D10) y el README de este plan («Forma de trabajo» y el diagrama de dependencias).
- En `agent-kanban` (como referencia, no para copiar entero): `.dependency-cruiser.cjs` (reglas de arquitectura), `vitest.config.mts` y los scripts `typecheck`, `arch:check` y `format` de su `package.json`.

## Qué se reutiliza

- Lo que ya hay en el repo: commitlint, husky, changesets, Dependabot y la CI con `build` y `test`.
- Herramientas maduras: vitest con `@vitest/coverage-v8`, ESLint (configuración plana) con `typescript-eslint`, Prettier y `dependency-cruiser`.

## Decisiones de esta fase (las toma el agente y las escribe en un ADR)

- **Herramienta de build.** Se compara `tsc -b` con *project references* frente a `tsup`, y se documenta en `docs/adr/0001-build-tooling.md` (en inglés).
  - Criterio: declaraciones `.d.ts` exactas, solo ESM (Node ≥ 22 permite `require` de ESM) y el menor número de piezas posible.
- **Plantilla de paquete**: `exports`, `files`, `sideEffects: false`, `publishConfig.access: public`, `engines`, licencia MIT y campo `repository`.

## Cómo se verifica

- `pnpm install && pnpm build && pnpm lint && pnpm typecheck && pnpm arch:check && pnpm test` pasa en local y en la CI, en Ubuntu y en macOS.
- **Prueba de que las reglas muerden:**
  - un import prohibido de prueba (de `harness` hacia otro paquete) hace fallar `arch:check`;
  - un paquete por debajo del umbral hace fallar `test`.
  - Las dos pruebas se hacen una vez en local y se deshacen. El resultado se anota en el PR.
- El PR muestra la CI en verde.

## Qué verá quien lo use

Todavía nada desde fuera. Quien contribuya verá que `pnpm test` recorre todos los paquetes con cobertura, y que `CONTRIBUTING.md` explica los nuevos comandos.

## Tareas

- [x] Crear la rama `build/monorepo-scaffold` y hacer el primer commit con la spec y este plan (`docs(specs): add base-harness spec and v0.1.0 plan`)
- [x] `tsconfig.base.json` estricto (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`, `module`/`moduleResolution` `NodeNext`)
- [x] ADR 0001 sobre la herramienta de build, e implementarla
- [x] Paquete esqueleto `packages/harness` (`@pinux/harness`) con la plantilla completa, un README mínimo y un test de humo
- [x] Paquete privado `packages/testkit` (`@pinux/testkit`, `private: true`) vacío, preparado para las suites de contrato
- [x] vitest en todo el workspace, con cobertura v8 y su umbral (90 % de líneas y 85 % de ramas por paquete como punto de partida)
- [x] ESLint + Prettier, con los scripts `lint`, `format` y `typecheck` en la raíz
- [x] `dependency-cruiser` con las reglas del plan (sin ciclos; `harness` no importa ningún otro `@pinux`; los módulos no importan Plugs) y el script `arch:check`
- [x] Changesets: grupo `fixed` con `@pinux/*` (testkit ignorado)
- [x] CI: añadir lint, typecheck, `arch:check` y cobertura; matriz con `ubuntu-latest` y `macos-latest`
- [x] Actualizar `CONTRIBUTING.md` con los comandos nuevos
- [x] Comprobar que las reglas muerden (import prohibido y umbral) y anotarlo en el PR
- [x] Abrir el PR, dejar la CI en verde e integrarlo con *rebase-merge*
