# Cierre de la 0.2.0: release y build in public

## Objetivo

Cerrar la versión y el plan:

- comprobar todo el plan junto;
- `CHANGELOG`, subida a 0.2.0, tag y notas de la release en GitHub (borrador), con notas de migración;
- dejar la publicación en npm lista, incluidos los paquetes nuevos;
- preparar el material de *build in public*;
- escribir la guía de prueba manual (`QA.md`).

Es la última fase: también cierra el plan.

## Leer antes

- `AGENTS.md` del repo: «Versioning», «Build in public» y la definición de hecho.
- `specs/AGENTS.md`, «Manual test guide (QA.md)»: el formato exacto. Es una app de **terminal**, así que los comandos sí van en los pasos.
- La fase de cierre de la 0.1 (`specs/base-harness-nucleo-del-framework/v010-nucleo-accounts-y-relevo-de-sesiones/fases/cierre-de-la-010-release-npm-y-build-in-public.md`) y su `QA.md`: mismo flujo y mismo formato.
- `.github/workflows/release.yml`, `.changeset/config.json` (el grupo `fixed` `@pinux/*` ya cubre los paquetes nuevos) y `docs/releases/v0.1.0.md`.
- Los informes de `docs/evals/` de las fases 1 y 7, y el borrador de migración de la fase 5.
- README de la spec y del plan: «Build in public».

## Qué se reutiliza

- Changesets, `release.yml`, `publint`, `attw` y `pnpm pack --dry-run`, como en la 0.1.
- El formato de `docs/releases/v0.1.0.md` y de `build-in-public-0.1.0.md`.

## Diseño esperado

- **Comprobaciones antes de publicar:**
  - cada paquete nuevo (`@pinux/universe` y `@pinux/universe-srt`) contiene solo `dist`, `README.md` y `LICENSE`;
  - `publint` y `attw` en verde;
  - la licencia de Sandbox Runtime (Apache-2.0) y su aviso, si lo exige, en `@pinux/universe-srt`.
- **`docs/releases/v0.2.0.md` y notas de la release:**
  - qué trae;
  - el *quickstart*;
  - **notas de migración**: `pinux chat` y `agents.open` ahora van dentro de su carpeta; cómo ampliar el universo; cómo usar la opción de peligro;
  - los límites conocidos (macOS y Linux, requisitos de Linux, Sandbox Runtime en *beta*);
  - enlaces.
  - Se crean como borrador (`gh release create v0.2.0 --draft`).
- **`specs/universe-sandboxes-y-zonas/docs/build-in-public-0.2.0.md`** (en español):
  - **La historia:** «un agente con una instrucción en el prompt no está limitado»; las dos capas; reutilizar una librería en *beta* detrás de un Port; lo que el sandbox de cada CLI cubre y no cubre; lo que falló.
  - **Las cifras reales:** ataques de la batería y resultado, prompts hostiles y resultado, el coste en milisegundos de envolver un turno, tests y cobertura.
  - **El material:**
    - un GIF de `pinux chat` bloqueando `~/.ssh` y un dominio, con rutas personales tapadas (un guion `vhs` en `docs/assets/`);
    - los diagramas;
    - enlaces.
  - **Los borradores:** post principal e hilo corto. Los publica la persona.
- **`specs/universe-sandboxes-y-zonas/v020-universe-limite-de-disco-y-red-para-los/QA.md`**, con un `qa-launch` de tipo `terminal` que compila el workspace y deja `pinux` disponible. Pasos con comandos y salida exactos:
  - versión 0.2.0;
  - `pinux universe` en un proyecto de ejemplo;
  - `pinux universe check ~/.ssh/id_rsa`;
  - `pinux chat` pidiendo leer un archivo fuera y ver `blocked:`;
  - `pinux chat` pidiendo un dominio no permitido y luego con `--allow-domain`;
  - una zona de solo lectura en `.pinux/universe.json`;
  - un archivo que intenta salir del proyecto y su error;
  - `--dangerously-skip-universe` y su aviso.

## Cómo se verifica

- **Todo el plan junto,** en una copia limpia: `pnpm install --frozen-lockfile && pnpm build && pnpm lint && pnpm typecheck && pnpm arch:check && pnpm test`, todo en verde, y la CI en verde en Ubuntu y macOS (incluida la suite de contrato de `Confinement`).
- **Los paquetes empaquetados:** se instalan los `.tgz` en una carpeta temporal y se ejecutan el *quickstart*, `pinux --version` (0.2.0) y `pinux universe check ~/.ssh/id_rsa`.
- **La guía `QA.md`:** se sigue al pie de la letra sobre lo que arranca su `qa-launch`. Un paso que no se puede seguir es un fallo de la guía o del código, y se corrige.
- **El flujo de release:** se valida sin publicar, hasta donde se pueda sin las credenciales de la persona.

## Qué verá quien lo use

Después de que la persona publique: `npm i -g @pinux/cli` y `pinux --version` dan `0.2.0`, y `pinux chat` trabaja dentro de su universo. En GitHub, la release `v0.2.0` con sus notas de migración. En el repo, el CHANGELOG y la documentación al día.

## Tareas

- [ ] Verificación del plan completo en una copia limpia (todos los comandos de calidad y la CI en verde)
- [ ] `pnpm pack --dry-run`, `publint` y `attw` en todos los paquetes, incluidos los nuevos; licencia de Sandbox Runtime
- [ ] Changesets aplicados: versión 0.2.0 en todos los `@pinux/*` y CHANGELOG por paquete
- [ ] CHANGELOG de la raíz con la sección 0.2.0 (Keep a Changelog)
- [ ] `docs/releases/v0.2.0.md` con notas de migración
- [ ] Instalar los `.tgz` en una carpeta temporal y comprobar el *quickstart*, `pinux --version` y `pinux universe check`
- [ ] Borrador de las notas de la release en GitHub (`v0.2.0`, `--draft`)
- [ ] `docs/build-in-public-0.2.0.md`: historia, cifras reales, material (guion del GIF, diagramas) y borradores del post y del hilo
- [ ] `QA.md` en el formato de `specs/AGENTS.md`, seguida al pie de la letra y corregida
- [ ] Commit, PR e integración; mover la fase a `revision`

## Al terminar

Lo que solo puede hacer la persona (publicar la release, que publica en npm, y publicar los posts) se escribe entonces en una sección `## Human in the loop`. Si la 0.1.0 aún no está publicada en npm, se avisa: la 0.2.0 se publica después.
