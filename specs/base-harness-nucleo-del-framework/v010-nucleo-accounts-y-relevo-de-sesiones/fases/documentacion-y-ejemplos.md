# Documentación y ejemplos

## Objetivo

Que alguien que no conoce el proyecto entienda **qué es, por qué existe y lo use en menos de 5 minutos**, desde la CLI o desde código. Toda la documentación va en inglés, es breve y se puede comprobar: los ejemplos compilan y se ejecutan en la CI.

## Leer antes

- `AGENTS.md` del repo: documentación y diagramas.
- `README.md` de la raíz (tabla de componentes) y los README de los paquetes que han ido dejando las fases 2 a 8.
- README de la spec: «Filosofía», «Vocabulario» y «Condiciones de uso», más `docs/investigacion-inicial.md` §3 (las citas y fuentes de los términos).
- ADR 0001 y 0002 (fases 1 y 2).

## Qué se reutiliza

Los diagramas Mermaid de la spec y del plan, adaptados y en inglés. El glosario de `@pinux/harness`. Los ejemplos que ya existen (`examples/00-hello-module.ts`).

## Diseño esperado

- **README de la raíz:**
  - qué es;
  - por qué;
  - *quickstart* en menos de 5 minutos (instalar, añadir una cuenta existente, `pinux accounts`, `pinux chat`);
  - la tabla de componentes al día (`base-harness` 0.1.0);
  - enlaces.
- **README por paquete** (`harness`, `accounts`, `agents`, `claude-code`, `codex` y `cli`): qué hace, cómo se instala, un ejemplo mínimo, la API en una tabla corta y enlaces.
- **`docs/`** (en inglés):
  - `concepts.md`: los seis principios y el glosario;
  - `architecture.md`: diagramas Mermaid separados, uno por idea (contexto, módulo hexagonal, dependencias entre paquetes y flujo de un relevo);
  - `writing-a-plug.md`: cómo implementar un Port y pasar la suite de contrato de `@pinux/testkit`;
  - `responsible-use.md`: las suscripciones son para uso local y personal con tus propias cuentas; un producto que atiende a terceros usa API key; las citas literales, con enlace y fecha. Se enlaza desde los README de `claude-code`, `codex` y `cli`.
- **`examples/`** ejecutables:
  - `01-list-accounts.ts`;
  - `02-chat-with-relay.ts` (en la CI, con los CLI falsos);
  - `03-custom-plug.ts` (un Plug propio de `UsageReader`).
  - En la CI se comprueban los tipos y se ejecutan contra los CLI falsos.
- **TSDoc en toda la API pública** (una regla de lint lo exige en los `export`).

## Cómo se verifica

- **Prueba del *quickstart* como lo haría una persona.** En una carpeta temporal fuera del repo:
  - se instalan los paquetes desde los `.tgz` de `pnpm pack`, que simulan la instalación desde npm;
  - se siguen los pasos del README **literalmente**, con una cuenta real existente;
  - se cronometra. Si tarda más de 5 minutos o algún paso no funciona tal como está escrito, se corrige el README.
- Los ejemplos compilan y se ejecutan en la CI.
- Los diagramas se ven en la vista previa de GitHub del PR.
- Ningún documento ni ejemplo contiene correos, tokens, rutas personales ni capturas de cuentas reales.

## Qué verá quien lo use

En GitHub, un README que en un minuto explica qué es `base-harness`, y un *quickstart* que funciona copiando y pegando. En cada paquete, un ejemplo que se puede ejecutar.

## Tareas

- [ ] README de la raíz: qué, por qué, *quickstart* de menos de 5 minutos y tabla de componentes
- [ ] README de los seis paquetes, con un ejemplo mínimo y la tabla de API
- [ ] `docs/concepts.md`, con los principios y el glosario
- [ ] `docs/architecture.md`, con diagramas Mermaid separados, uno por idea
- [ ] `docs/writing-a-plug.md`, con el uso de las suites de `@pinux/testkit`
- [ ] `docs/responsible-use.md`, con las citas y fuentes, enlazado desde `claude-code`, `codex` y `cli`
- [ ] `examples/01` a `03`, con tipos comprobados y ejecutados en la CI contra los CLI falsos
- [ ] Regla de lint para TSDoc en la API pública, y completar los comentarios que falten
- [ ] Prueba del *quickstart* desde los `.tgz` de `pnpm pack`, cronometrada, y corrección de lo que falle
- [ ] Revisión de que no hay datos personales en ningún documento o ejemplo
- [ ] PR e integración
