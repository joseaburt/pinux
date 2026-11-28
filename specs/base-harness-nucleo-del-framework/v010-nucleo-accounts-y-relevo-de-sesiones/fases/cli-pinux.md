# CLI pinux

## Objetivo

El comando `pinux` (`@pinux/cli`), un Plug de entrada sobre las mismas operaciones que la API:

- gestionar cuentas;
- ver el uso y los tokens;
- conversar con `pinux chat`, con relevo automático y un aviso visible.

Los mensajes están en inglés (A8).

## Leer antes

- `base-harness/accounts-agent-kanban-01.png` a `-03.png`: la información de cada cuenta y el flujo de alta.
- En `agent-kanban`:
  - `src/main/infra/sessions/cli/ak-claude.ts`: códigos de salida, 75 cuando no queda ninguna cuenta;
  - `profiles-command.ts`: alta con login;
  - `sessions-command.ts`;
  - `cli.test.ts`.
- README del plan: P1, P2, A3, A4 y A8.

## Qué se reutiliza

- Las fases 3 a 7: la CLI no tiene lógica propia; solo llama a los Ports in.
- Una librería madura de argumentos (`commander` u otra equivalente, según tamaño y tipos).
- `node:readline` para el chat.

## Diseño esperado

| Comando | Qué hace |
| --- | --- |
| `pinux accounts` (o `accounts list`) | Por cuenta: orden, etiqueta, proveedor, correo enmascarado (`--show-email` para verlo), plan, estado (`ready`, `warning`, `paused until`, `cooling until`, `logged out`), 5 h % y cuándo se reinicia, 7 d % y cuándo se reinicia, antigüedad del dato, sesiones y última actividad |
| `pinux accounts add <claude-code\|codex> <label> [--dir <path>]` | Con `--dir`, registra la carpeta y muestra la identidad. Sin `--dir`, crea la carpeta y abre el login del CLI de forma interactiva; al volver, confirma la identidad |
| `pinux accounts remove <id> [--yes]` | Pide confirmación y deja claro que la carpeta no se borra |
| `pinux accounts enable\|disable <id>` · `order <id> <pos>` · `pause <id> [--until HH:MM]` · `resume <id>` | Lo mismo que la API |
| `pinux accounts discover` | Lista las carpetas `~/.claude*` y `~/.codex*` sin registrar, con el comando para añadir cada una |
| `pinux usage [<id>] [--tokens]` | Uso de cuota y, con `--tokens`, una tabla de tokens por modelo |
| `pinux chat [--provider] [--model] [--effort] [--account <id>] [--resume <sessionId>] [--cwd]` | Conversación: texto en streaming; una línea corta por herramienta; aviso `Switched account: A → B. This reply may be slower and use more tokens.`; `/exit`; Ctrl+C aborta el turno; al salir muestra el id de la sesión para retomarla |
| `pinux sessions` | Sesiones conocidas (id, proveedor, cuenta, carpeta, fecha) |

- **Global:** `--json` en los comandos de lectura, `--home`, `--help` y `--version`.
- **Códigos de salida:** `0` bien, `1` error, `2` uso incorrecto y `75` sin cuenta disponible (como `ak-claude`). En este último caso, el mensaje dice la hora del primer reinicio.

## Cómo se verifica

- **e2e de la CLI ya compilada**, con un `PINUX_HOME` temporal y `fake-claude`/`fake-codex` en el `PATH`:
  - alta con `--dir`;
  - listado (texto y `--json`);
  - pausa y reanudación;
  - `chat` con dos turnos;
  - relevo con aviso;
  - todas agotadas, con salida 75;
  - `remove` sin borrar la carpeta.
- **Prueba real en esta máquina, como la haría una persona:**
  - registrar dos cuentas existentes de Claude Code con `--dir`;
  - `pinux accounts` muestra el uso real;
  - `pinux chat --model haiku`, dos turnos;
  - `pinux accounts pause <A>` desde otra terminal; el tercer turno sigue en B con el aviso y recordando la conversación;
  - `/exit`;
  - `pinux chat --resume <id>` retoma la sesión.
  - Al terminar, se cierran los procesos abiertos.
  - Se anota en el PR, sin correos.
- **Revisión de salida:** las tablas se leen bien a 80 columnas, sin colores si `NO_COLOR` o si no hay TTY, y el `--json` es estable.

## Qué verá quien lo use

```text
$ pinux accounts
#  ACCOUNT               STATE   5H        7D        DATA     SESSIONS
1  claude-code-trabajo   ready   29% 1h46  11% 5d    now      119 · 13h ago
2  claude-code-personal  paused until 18:00 · 48% 1d  51m ago  308 · 3h ago
3  codex-main            ready   5% 4h10   7% 6d     2m ago   3 · 3h ago
```

## Tareas

- [ ] Paquete `@pinux/cli` con el bin `pinux`, `--help`, `--version`, `--home` y `--json`
- [ ] `accounts` (list, add con y sin `--dir`, remove, enable, disable, order, pause, resume y discover)
- [ ] `usage`, con `--tokens`
- [ ] `chat`: streaming, herramientas, aviso de relevo, `/exit`, Ctrl+C, `--resume` y el id de la sesión al salir
- [ ] `sessions`
- [ ] Códigos de salida (0, 1, 2 y 75) y mensajes de error que dicen qué hacer
- [ ] Salida legible a 80 columnas, respeto de `NO_COLOR` y de la ausencia de TTY, `--json` estable
- [ ] e2e con `PINUX_HOME` temporal y los CLI falsos en el `PATH`
- [ ] Prueba real en esta máquina (dos cuentas, pausa con relevo y `--resume`) y cierre de los procesos abiertos
- [ ] Changeset, README del paquete, PR e integración
