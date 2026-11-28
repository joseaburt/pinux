# Cierre de la 0.1.0: release, npm y build in public

## Objetivo

Cerrar la versión:

- comprobar todo el plan junto;
- `CHANGELOG`, subida a 0.1.0, tag y notas de la release en GitHub;
- dejar la publicación en npm preparada y probada (scope `@pinux`, con *provenance*);
- preparar el material de *build in public*;
- escribir la guía de prueba manual (`QA.md`).

Es la última fase: también cierra el plan.

## Leer antes

- `AGENTS.md` del repo: «Versioning», «Build in public» y la definición de hecho.
- `specs/AGENTS.md`, «Manual test guide (QA.md)»: el formato exacto. Esta es una app de **terminal**, así que los comandos sí van en los pasos.
- README de la spec («Build in public») y de este plan (P3 y «Build in public»).
- Los resultados que dejaron las fases 6 y 7: el coste de la prueba real, el informe de la eval en `docs/evals/` y el coste medido de un relevo.
- `CHANGELOG.md` de la raíz y `.changeset/config.json`.

## Qué se reutiliza

- Changesets (versión común con el grupo `fixed` de la fase 1).
- El CHANGELOG de la raíz en formato Keep a Changelog, generado a partir de los Conventional Commits de la versión.
- `publint` y `@arethetypeswrong/cli` para validar los paquetes antes de publicarlos.

## Diseño esperado

- **Flujo de release en `.github/workflows/release.yml`:**
  - publica en npm con `--provenance --access public` cuando se integra el PR de versión (o con el tag `v0.1.0`);
  - usa el método vigente de npm (*trusted publishing* por OIDC si se puede para paquetes nuevos, o un token en un secreto). Se decide con la documentación oficial actual de npm.
- **Comprobaciones antes de publicar:**
  - `pnpm pack --dry-run`: cada paquete contiene solo `dist`, `README.md` y `LICENSE`; ningún test, muestra ni dato personal;
  - `publint` y `attw` en verde.
- **CHANGELOG de la raíz:** sección `0.1.0` en formato Keep a Changelog. Cada paquete tiene además el suyo, de changesets.
- **Notas de la release en GitHub:** qué trae, el *quickstart*, los límites conocidos (macOS y Linux, sin Windows garantizado; uso personal de suscripciones) y enlaces. Se crean como **borrador** (`gh release create v0.1.0 --draft`).
- **`specs/base-harness-nucleo-del-framework/docs/build-in-public-0.1.0.md`** (en español):
  - **La historia:** el problema, la decisión (puertos, Plugs, suite de contrato), el compromiso (suscripciones solo para uso personal, con la cita) y lo aprendido, incluido lo que falló.
  - **Las cifras reales:** número de tests, cobertura, resultado de la eval de continuación y coste medido de un relevo.
  - **El material:**
    - un GIF de `pinux chat` con un relevo por pausa, grabado con correos enmascarados (la CLI los enmascara por defecto) y sin rutas personales;
    - los diagramas;
    - enlaces al repo y a la release.
  - **Los borradores:** un post principal y un hilo corto. **Los publica la persona.**
- **`specs/base-harness-nucleo-del-framework/v010-nucleo-accounts-y-relevo-de-sesiones/QA.md`**, con un `qa-launch` de tipo `terminal` que compila el workspace y deja `pinux` disponible. Pasos con comandos y salida exactos:
  - versión;
  - descubrir cuentas;
  - añadir dos cuentas existentes;
  - ver el uso;
  - ver los tokens tras un chat;
  - chat de dos turnos;
  - pausar una cuenta y ver el relevo con el aviso;
  - retomar una sesión;
  - pausar todas y ver el mensaje con la hora (salida 75);
  - quitar una cuenta sin que se borre su carpeta.

## Cómo se verifica

- **Todo el plan junto,** en una copia limpia: `pnpm install --frozen-lockfile && pnpm build && pnpm lint && pnpm typecheck && pnpm arch:check && pnpm test`, todo en verde, y la CI en verde en Ubuntu y macOS.
- **Los paquetes empaquetados:** se instalan los `.tgz` en una carpeta temporal y se ejecutan el *quickstart* y `pinux --version` (0.1.0).
- **La guía `QA.md`:** se sigue al pie de la letra sobre lo que arranca su `qa-launch`. Un paso que no se puede seguir es un fallo de la guía o del código, y se corrige.
- **El flujo de release:** se valida sin publicar (`--dry-run`), hasta donde se pueda sin las credenciales de la persona.

## Qué verá quien lo use

Después de que la persona publique: `npm i -g @pinux/cli` y `pinux --version` dan `0.1.0`; en GitHub, la release `v0.1.0` con sus notas; en el repo, el CHANGELOG y la documentación al día.

## Tareas

- [x] Verificación del plan completo en una copia limpia (todos los comandos de calidad y la CI en verde)
- [x] `pnpm pack --dry-run`, `publint` y `attw` en todos los paquetes; corregir el contenido publicado si hace falta
- [x] Changesets aplicados: versión 0.1.0 en todos los `@pinux/*` y CHANGELOG por paquete
- [x] CHANGELOG de la raíz con la sección 0.1.0 (Keep a Changelog)
- [x] `release.yml`: publicación con *provenance* y acceso público, validada en seco
- [x] Instalar los `.tgz` en una carpeta temporal y comprobar el *quickstart* y `pinux --version`
- [ ] Borrador de las notas de la release en GitHub (`v0.1.0`, `--draft`)
- [x] `docs/build-in-public-0.1.0.md`: historia, cifras reales, material (GIF enmascarado, diagramas) y borradores del post y del hilo
- [x] `QA.md` en el formato de `specs/AGENTS.md`, seguida al pie de la letra y corregida
- [ ] Commit, PR e integración; mover la fase a `revision`

## Al terminar

Lo que solo puede hacer la persona está en la sección siguiente (`## Human in the loop`).

## Human in the loop

- [ ] ¿Creas la organización `pinux` en npmjs.com y guardas un token de publicación como secreto `NPM_TOKEN` del repo en GitHub?
  - Por qué hace falta: son credenciales y cuentas que solo tienes tú; el agente no puede ni debe crearlas.
  - Cuando respondas: dejo el flujo `release.yml` listo para usar ese secreto (ya está escrito) y no hay nada más que hacer por mi parte.
  - Recomiendo: crear la organización y un token de publicación (*granular*, solo para el scope `@pinux`). Tras la 0.1.0, cambiar a *trusted publishing* (OIDC), que ya no necesita token.
- [ ] ¿Publicas la release `v0.1.0` en GitHub (el borrador ya está creado)?
  - Por qué hace falta: publicarla lanza la publicación en npm de seis paquetes, algo irreversible y fuera de esta máquina.
  - Cuando respondas: el flujo comprueba que la etiqueta coincide con la versión, pasa todas las comprobaciones y publica con *provenance*.
  - Recomiendo: publicarla solo cuando el secreto `NPM_TOKEN` esté guardado y hayas probado la guía «Prueba manual» de este plan.
- [ ] ¿Grabas el GIF de `pinux chat` con un relevo y publicas los borradores de `docs/build-in-public-0.1.0.md`?
  - Por qué hace falta: en esta máquina no hay grabador de terminal (`vhs`), y los posts los publicas tú, nunca un agente.
  - Cuando respondas: si algo del borrador no te encaja, lo corrijo.
  - Recomiendo: grabarlo con `vhs specs/base-harness-nucleo-del-framework/docs/assets/demo.tape` (hay que cambiar las dos carpetas de ejemplo por las tuyas) y mirar el GIF entero antes de subirlo.
