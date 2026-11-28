# Núcleo: Harness, módulos, Ports y Plugs

## Objetivo

`@pinux/harness` funcionando:

- el contenedor (`Harness`);
- el contrato de módulo;
- los Ports (in y out) y los Plugs;
- el ciclo de vida;
- los eventos tipados;
- los errores tipados;
- la configuración (carpeta de datos);
- el Port `StateStore` con su Plug de archivos.

Aquí se **cierran los nombres públicos** del vocabulario: después de publicar, cambiarlos rompe a quien los use.

## Leer antes

- README de la spec: «Filosofía», «Vocabulario» y D3 a D7.
- [Spring Framework, overview](https://docs.spring.io/spring-framework/docs/3.0.x/spring-framework-reference/html/overview.html): contenedor IoC y módulos opcionales.
- En `agent-kanban`:
  - `src/main/infra/sessions/account-profiles.ts`: esquema con zod y `ProfileRegistryError`, el estado roto que se informa y no se repara;
  - `src/main/infra/sessions/limit-state.ts` y `pool-state.ts`: archivos de estado versionados con `write-file-atomic`.

## Qué se reutiliza

- `zod` para validar el estado.
- `write-file-atomic` para las escrituras atómicas.
- `proper-lockfile` (u otra librería madura equivalente) para el cerrojo entre procesos: la CLI y un programa pueden escribir a la vez.
- Para el contenedor, **antes de escribir uno**, se evalúan awilix, InversifyJS y tsyringe con estos criterios:
  - sin decoradores experimentales ni `reflect-metadata`;
  - funciona en el navegador (para el SDK futuro);
  - tokens tipados;
  - ganchos de ciclo de vida;
  - tamaño pequeño.

  Resultado en `docs/adr/0002-dependency-container.md`. Si ninguno cumple, se escribe uno pequeño y el ADR dice por qué.

## Diseño mínimo esperado (orientativo; el ADR y los tests lo fijan)

```ts
const harness = await Harness.create({
  home: '~/.pinux',                 // optional: option > PINUX_HOME > ~/.pinux
  modules: [AccountsModule],
  plugs: [claudeCode(), codex()],
});
const accounts = harness.get(Accounts); // typed in-port
harness.events.on('accounts.cooldown.started', (e) => { /* typed payload */ });
await harness.stop();
```

- Un **módulo** declara:
  - los Ports out que necesita;
  - los Ports in que ofrece;
  - los módulos de los que depende;
  - `start()` y `stop()` opcionales.
- El `Harness` comprueba al crearse que no falta ningún Plug y que no hay ciclos. Arranca en orden topológico y para en orden inverso.
- Errores con `code` estable: `MISSING_PLUG`, `MODULE_CYCLE`, `INVALID_STATE`… Un Plug que falta da un mensaje que dice qué hacer, por ejemplo: `Module "accounts" needs a plug for port "AccountProvider" (provider "codex"). Add one to Harness.create({ plugs: [...] }).`
- `StateStore`:
  - `read(key, schema)`, `write(key, value)` y `update(key, fn)`, serializados dentro del proceso y con cerrojo entre procesos;
  - la carpeta es `0700` y los archivos `0600`;
  - cada archivo lleva un campo `version`;
  - un archivo que no cumple el esquema lanza `INVALID_STATE` con su ruta y no se toca.

## Cómo se verifica

- **Tests unitarios:**
  - orden de arranque y de parada;
  - Plug que falta (el texto exacto del error);
  - ciclo entre módulos;
  - entrega de eventos tipados;
  - módulo sin `start`.
- **Tests de integración con carpetas temporales reales:**
  - escritura atómica;
  - dos procesos hijos que hacen `update` a la vez sin perder datos;
  - permisos `0600`/`0700`;
  - archivo inválido que no se repara;
  - resolución de la carpeta (opción > `PINUX_HOME` > `~/.pinux`).
- Un ejemplo `examples/00-hello-module.ts` con un módulo y un Plug falso: compila en la CI y se ejecuta con `node`, con la salida esperada comprobada en un test.
- Cobertura por encima del umbral y `arch:check` en verde.

## Qué verá quien lo use

Un desarrollador crea un `Harness` con un módulo y un Plug en unas 15 líneas. Si se olvida un Plug, el error le dice cuál falta y cómo añadirlo. El README del paquete incluye el glosario con los nombres finales.

## Tareas

- [x] Evaluar awilix, InversifyJS y tsyringe; escribir el ADR 0002 y elegir (o justificar uno propio)
- [x] Fijar los nombres públicos (Harness, Module, Port, Plug…) en el README del paquete, con el glosario
- [x] Contrato de módulo: Ports in y out, dependencias, `start` y `stop`
- [x] `Harness.create/get/stop`, con validación de Plugs y ciclos y arranque topológico
- [x] Bus de eventos tipado (`on`, `off`, iterador asíncrono) con nombres en espacios (`accounts.*`, `agents.*`)
- [x] Jerarquía de errores con `code` estable y mensajes que dicen qué hacer
- [x] Configuración de la carpeta de datos (opción > `PINUX_HOME` > `~/.pinux`)
- [x] Port `StateStore` y Plug de archivos: atómico, con cerrojo entre procesos, permisos, versión y sin reparación automática
- [x] Portar `maskSecrets` (`agent-kanban`, `src/main/infra/sessions/secrets.ts`) al núcleo, para los textos de eventos y errores
- [x] Tests unitarios y de integración de todo lo anterior, incluida la concurrencia entre dos procesos
- [x] `examples/00-hello-module.ts`, que compila y se ejecuta en la CI
- [ ] Changeset de `@pinux/harness`, PR con la CI en verde e integración
