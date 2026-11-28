# Accounts: registro de cuentas e identidad

## Objetivo

El módulo `@pinux/accounts` con el registro de cuentas: añadir, quitar, listar, activar o desactivar y ordenar. Además, las primeras piezas de los Plugs `@pinux/claude-code` y `@pinux/codex`: dónde vive cada cuenta, quién es (solo la identidad visible), si tiene sesión iniciada, cómo se inicia sesión y qué entorno necesita su proceso.

## Leer antes

- README del plan: A1, A2, A3 y la tabla de seguridad.
- README de la spec: D8 y «Condiciones de uso».
- En `agent-kanban`:
  - `src/main/infra/sessions/account-profiles.ts`: `identityFileFor`, `readIdentity`, `profileEnv`, `codexProfileEnv`, las variables `CONTAMINATING_ENV`, el descubrimiento de carpetas `~/.claude*` y `~/.codex*`, y el esquema del registro;
  - `account-profiles.test.ts`;
  - `src/main/infra/sessions/cli/profiles-command.ts` (cómo se añade una cuenta nueva y se abre el login);
  - `specs/sesiones-portables-entre-cuentas-y-agentes/README.md`, S1 y S7;
  - `specs/model-routing/README.md`, D-J (la cuenta por defecto).

## Qué se reutiliza

- La lógica de identidad, de entorno y de descubrimiento de `account-profiles.ts`, portada a los Plugs y en inglés.
- El `StateStore` y los errores del núcleo (fase 2).

## Diseño esperado

- `Account`: `{ id, provider: 'claude-code' | 'codex', label, configDir, order, enabled, createdAt }`. El `id` es el slug del proveedor y la etiqueta (`claude-code-trabajo`).
- **Port in `Accounts`**:
  - `add({ provider, label, configDir? })`;
  - `remove(id)`;
  - `list()` y `get(id)`;
  - `enable(id)` y `disable(id)`;
  - `reorder(id, position)`;
  - `health(id)`: sesión iniciada y la identidad.
- **Port out `AccountProvider`**, implementado una vez por proveedor:
  - `defaultConfigDir()`;
  - `identity(configDir)`: solo correo, organización y plan;
  - `isLoggedIn(configDir)`;
  - `loginCommand(configDir)`: el comando, sus argumentos y su entorno, para lanzarlo de forma interactiva;
  - `processEnv(configDir, baseEnv)`: el entorno limpio para el proceso hijo;
  - `discover(home)`: carpetas candidatas aún sin registrar.
- **Reglas:**
  - Con `configDir`, se valida que es una carpeta de ese proveedor y se registra.
  - Sin `configDir`, se crea `~/.pinux/accounts/<id>/` (`0700`) y se devuelve el comando de login.
  - No se puede registrar dos veces la misma carpeta.
  - `remove` nunca borra la carpeta.
  - La carpeta por defecto **no** lleva `CLAUDE_CONFIG_DIR` ni `CODEX_HOME`.
  - Claude: la identidad se lee solo de los campos `oauthAccount.emailAddress`, `organizationName` y `organizationType`, en `<dir>/.claude.json` o en `~/.claude.json` si es la carpeta por defecto.
  - Codex: la sesión iniciada se detecta solo porque existe `auth.json` (con `stat`, **sin abrirlo**). Sin correo disponible, la identidad es «sesión de Codex detectada».

## Cómo se verifica

- **Suite de contrato de `AccountProvider`** en `@pinux/testkit`, ejecutada contra los dos Plugs con carpetas temporales y archivos de ejemplo con datos falsos.
- **Test del centinela.** Se ponen valores falsos (`SENTINEL-…`) en `auth.json`, en los campos de token de `.claude.json` y en las variables de credenciales. Ningún valor centinela debe aparecer en el resultado de ninguna operación, en ningún evento ni en ningún archivo de `~/.pinux`.
- **Tests de entorno:**
  - se quitan las variables que facturarían por API;
  - la carpeta por defecto no lleva `CLAUDE_CONFIG_DIR`;
  - una carpeta no por defecto sí lo lleva.
- **Prueba real en esta máquina**, solo lectura y sin lanzar ningún modelo:
  - con un script temporal fuera del repo, `discover` y `health` sobre las carpetas `~/.claude*` y `~/.codex*` que existan;
  - se comprueba que salen las mismas cuentas y planes que muestra Ajustes > Cuentas de `agent-kanban`;
  - en el PR no se pegan correos.

## Qué verá quien lo use

```ts
await accounts.add({ provider: 'claude-code', label: 'trabajo', configDir: '~/.claude-trabajo' });
await accounts.list();
// [{ id: 'claude-code-trabajo', provider: 'claude-code', label: 'trabajo', enabled: true, order: 1, ... }]
await accounts.health('claude-code-trabajo');
// { loggedIn: true, identity: { email: 'ana@example.com', plan: 'claude_pro' } }
```

## Tareas

- [ ] Paquetes `@pinux/accounts`, `@pinux/claude-code` y `@pinux/codex` desde la plantilla
- [ ] Modelo `Account` y registro persistido en el `StateStore`, con esquema y versión
- [ ] Port in `Accounts`: `add`, `remove`, `list`, `get`, `enable`, `disable`, `reorder` y `health`, con sus errores tipados (duplicada, no encontrada, carpeta no válida)
- [ ] Port out `AccountProvider` y su suite de contrato en `@pinux/testkit`
- [ ] Plug de Claude Code: carpeta por defecto, identidad (solo los campos visibles), login, entorno y descubrimiento
- [ ] Plug de Codex: carpeta por defecto, sesión detectada sin abrir `auth.json`, login (`codex login`), entorno y descubrimiento
- [ ] Alta de una cuenta nueva: crea la carpeta `0700` y devuelve el comando de login
- [ ] Test del centinela y tests de entorno
- [ ] Prueba real de solo lectura en esta máquina, con el resultado anotado en el PR sin datos personales
- [ ] Changesets, README de los tres paquetes (lo mínimo; la fase 9 lo completa), PR e integración
