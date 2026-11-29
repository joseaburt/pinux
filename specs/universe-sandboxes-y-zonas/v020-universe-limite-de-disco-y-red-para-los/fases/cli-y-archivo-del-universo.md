# CLI y archivo del universo

## Objetivo

Que quien usa `pinux chat` **vea** el límite que lo protege, sin añadir comandos nuevos (recorte de la auditoría, ver el README del plan):

- al empezar, una línea con el universo y de dónde viene cada cosa;
- un aviso cuando el proyecto trae dominios propios (A4) o se abre uno demasiado amplio;
- una línea `blocked:` cada vez que la frontera para algo, con la opción que lo permitiría;
- el aviso en rojo de `--dangerously-skip-universe` en cada turno;
- errores en lenguaje llano para un archivo inválido, un archivo que intenta salir del proyecto o un sistema que no puede aislar.

Las opciones `--universe`, `--zone`, `--allow-domain` y `--dangerously-skip-universe --reason` ya existen (fase 5). **Quedan fuera** `pinux universe show`, `check` e `init`.

Los mensajes están en inglés (A8 de la 0.1).

## Leer antes

- README del plan: «Cómo se verá», P2, P3, A3, A4, A7, A8 y el recorte de la fase 6.
- `packages/cli/src/chat.ts` (`show`, `RELAY_NOTICE`, `toolLine`: el aviso de relevo es el modelo del aviso de bloqueo), `format.ts` (`styler`) y `errors.ts` (`EXIT`).
- `packages/agents/src/types.ts`: `AgentEvent` `universe.violation` y `TurnResult.violations`.
- `packages/universe/src/types.ts`: `Universe`, `DomainRule` (con su `origin`) y `UniverseViolation`.
- La fase CLI de la 0.1 (`specs/base-harness-nucleo-del-framework/v010-nucleo-accounts-y-relevo-de-sesiones/fases/cli-pinux.md`): códigos de salida y tests e2e.

## Qué se reutiliza

- El `styler`, los códigos de salida y los tests e2e con CLI falsos de la 0.1.
- Los eventos de la fase 5: la CLI solo los pinta, no tiene lógica de seguridad propia.

## Diseño esperado

- **Línea de universo al empezar** (una sola, en `stderr`): `universe: ~/proj (read-write) · 2 zones · network: provider + registry.npmjs.org`. Para ver el detalle por origen, el universo se pide a `Universes.resolve` con los mismos datos que usará la sesión.
- **Avisos al empezar**, uno por línea:
  - dominios que vienen de `.pinux/universe.json`: `network: this project's .pinux/universe.json allows registry.npmjs.org`;
  - dominios amplios: un comodín, o un servicio donde cualquiera puede alojar contenido (`github.com`, `githubusercontent.com`, `gist.github.com`, `pastebin.com`, `dropbox.com`, `drive.google.com`, `s3.amazonaws.com`, `*.amazonaws.com`, `*.cloudfront.net`): `warning: github.com lets data leave to any account on it`.
- **Líneas `blocked:`** por cada `universe.violation` del turno, en `stderr`, una vez por destino:
  - `blocked: read ~/.ssh/id_rsa`
  - `blocked: network example.com:443 — allow it with --allow-domain example.com`
  - lo creado donde el sistema no podía negar: `removed: .mcp.json (created inside a protected path)`.
- **Aviso en rojo** de `--dangerously-skip-universe`: al empezar y en cada turno, con el motivo.
- **Errores** con código de salida propio y documentado: archivo inválido (ruta, campo y motivo), archivo que sale del proyecto (cómo hacerlo con una opción), sistema que no puede aislar (qué instalar).

## Cómo se verifica

- Tests unitarios de los textos (línea de universo, avisos, `blocked:`), con eventos escritos a mano.
- Tests e2e de la CLI con CLI falsos:
  - `chat` confinado: se ve la línea de universo y, cuando el falso intenta salir, la línea `blocked:`;
  - un archivo del proyecto con un dominio: aparece el aviso;
  - `github.com` como `--allow-domain`: aparece el aviso de dominio amplio;
  - archivo inválido y archivo que sale del proyecto: error en llano y código de salida;
  - `--dangerously-skip-universe`: aviso en cada turno.
- A mano, con `claude` real (máximo 3 turnos con `haiku`): ver las líneas de verdad y anotar el coste.

## Qué verá quien lo use

En la terminal, al abrir `pinux chat`: una línea que dice dentro de qué carpeta trabaja el agente y a qué red puede salir; y, durante la conversación, una línea `blocked:` por cada cosa que la frontera ha parado.

## Resultado

- **Hecho:** línea de universo al empezar, avisos de dominios del proyecto y de dominios amplios, líneas `blocked:` y `removed:`, aviso en rojo en cada turno sin frontera, código de salida 78, universo resuelto al abrir la sesión (un archivo inválido falla antes del primer mensaje) y README de la CLI.
- **Recortado tras la auditoría:** `pinux universe show`, `check` e `init`. Quedan como idea en el tablero.
- **Hallazgos de las pruebas:** un dominio inválido del archivo del proyecto no nombraba el archivo (arreglado), y la primera ejecución real mostraba 6 líneas `blocked:` de las que 5 eran la CLI sondeando su entorno. Ahora se filtran las lecturas de las carpetas del `PATH`, los archivos de configuración habituales y los temporales de la shell y de la CLI; el resto de lecturas se limita a 5 por turno y se cuenta.
- **Prueba real:** 2 turnos con `claude` (`haiku`) de los 3 permitidos. Se ven la línea de universo, el canario bloqueado y la red con la opción que la permitiría; no se filtra nada.

## Tareas

- [x] Línea de universo al empezar (`stderr`), con el origen de zonas y dominios
- [x] Avisos de dominios del archivo del proyecto y de dominios amplios
- [x] Líneas `blocked:` y `removed:` por cada violación del turno, una vez por destino
- [x] Aviso en rojo de `--dangerously-skip-universe` al empezar y en cada turno
- [x] Errores en llano y códigos de salida documentados (archivo inválido, archivo que sale, sin aislamiento)
- [x] Tests unitarios y e2e de lo anterior
- [x] Prueba a mano con `claude` real (máximo 3 turnos) y anotar el coste
- [x] README de `@pinux/cli` al día y *changeset*
- [x] Commit, PR e integración; mover la fase a `revision`
