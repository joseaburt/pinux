# Build in public — pinux 0.1.0

> Material para publicar la v0.1.0. **Lo publica la persona**: los agentes solo preparan borradores. Todo lo que dice este documento está
> verificado; lo que no se pudo verificar está en «Lo que no pudimos comprobar».

## La historia

**El problema.** Quien paga varias suscripciones de Claude Code o Codex conoce el coste de llegar a un límite a mitad de una tarea: parar,
cambiar de cuenta y perder el hilo. En `agent-kanban` ya había una rotación de cuentas que funcionaba, pero vivía dentro de una app y
escribía en rutas fijas. Cada producto que viniera después iba a tener que resolver lo mismo.

**La decisión.** Rehacerlo como pieza de framework, con la arquitectura de Spring como guía: un núcleo (`@pinux/harness`) que solo
conoce contratos (**Ports**), y proveedores y entradas que se enchufan (**Plugs**). Accounts, Agents, Claude Code, Codex y la CLI son
módulos y Plugs sobre ese núcleo. Un Plug nuevo debe pasar la misma **suite de contrato** que los demás: así Claude Code y Codex son
intercambiables, y se demuestra con tests, no con un diagrama.

**El compromiso.** Las suscripciones son para **uso personal, con tus propias cuentas**. Anthropic permite iniciar sesión en el binario
oficial sin modificar con tu suscripción y prohíbe que un tercero enrute peticiones con credenciales de plan en nombre de sus
usuarios; por eso pinux lanza el binario oficial, cada cuenta inicia sesión ella sola y el harness **nunca** lee, guarda ni copia un
token. Un producto que atiende a terceros usa API key. La cita y el enlace están en
[`docs/responsible-use.md`](../../../docs/responsible-use.md). Los términos de OpenAI para Codex están **sin verificar**.

**Lo que aprendimos.**

- El **test del centinela** (valores falsos plantados en todos los archivos y variables de credenciales, que no deben aparecer en ninguna
  salida) encontró un fallo real: el texto de error del CLI, sin enmascarar, acababa en el resultado de un turno fallido.
- Seguir el *quickstart* desde los `.tgz` empaquetados encontró otro: `pinux accounts | head` se caía con un `EPIPE`.
- Una guía de prueba manual seguida de verdad encontró un tercero: el mensaje de «sin cuenta» decía la hora en UTC y la tabla en hora local.
- **Lo que no salió bien:** la eval del relevo corta el turno con un aborto, pero el aborto no trunca la transcripción; en dos casos el
  modelo contestó «mi respuesta ya estaba completa». Cuentan para «no repetir», no para «continuar una respuesta a medias». Está
  escrito en el informe de la eval.
- Y Codex: el CLI instalado en la máquina de pruebas no contestó ni a un `codex exec` trivial, así que Codex está verificado con CLI
  falsos y formatos medidos, no con una cuenta real.

## Las cifras reales

| Qué | Cifra |
| --- | --- |
| Tests | 438 (unitarios, integración, e2e de la CLI compilada, suites de contrato y el test del centinela) |
| Cobertura de líneas | 96,6 % a 100 % por paquete (umbral de CI: 90 % líneas y 85 % ramas) |
| Eval `relay-continuation` (Claude Code, haiku) | sin repetir un efecto: **6/6**; continúa sin empezar de nuevo: **5/6** |
| Coste de un relevo (dos cuentas reales) | **29 301** tokens de caché escritos en el primer turno de la cuenta nueva, frente a **11 763** de un turno normal (≈ 2,5×) |
| *Quickstart* desde los `.tgz` con una cuenta real | 6 segundos de principio a fin |
| Paquetes | 6 publicables (`harness`, `accounts`, `agents`, `claude-code`, `codex`, `cli`) |

Fuentes: `docs/evals/relay-continuation-2026-11-28.md` y `docs/evals/relay-cost-2026-11-28.md` en el repo.

## El material

| Pieza | Estado |
| --- | --- |
| Diagramas | Hechos, en Mermaid: [`docs/architecture.md`](../../../docs/architecture.md). El del relevo (diagrama de secuencia) y el de «mover una sesión sin pisar nada» son los mejores para una imagen |
| GIF de `pinux chat` con un relevo por pausa | **Falta grabarlo.** En esta máquina no hay grabador (`vhs`, `agg`, `asciinema`). Está listo el guion `assets/demo.tape` para `vhs`; la CLI enmascara los correos por defecto, pero hay que mirar el GIF antes de publicarlo (sin rutas ni nombres de cuentas privadas) |
| Enlaces | Repo: <https://github.com/joseaburt/pinux> · Release: <https://github.com/joseaburt/pinux/releases/tag/v0.1.0> (cuando se publique) |

No publiques capturas de `agent-kanban` con cuentas reales (están en `.gitignore` por eso).

## Borrador del post principal

> Si pagas varias suscripciones de Claude Code o Codex, sabes lo que cuesta llegar al límite a mitad de una tarea: parar, cambiar de
> cuenta, perder el hilo.
>
> He publicado pinux 0.1.0: cuando una cuenta se agota (o la pausas), **la misma conversación sigue en otra cuenta**, sin `/login`.
>
> Cómo está hecho: un núcleo pequeño (puertos y adaptadores, al estilo Spring) y los proveedores como Plugs que pasan la misma suite
> de contrato. 438 tests; ninguno llama a un modelo real.
>
> Lo medido, con dos cuentas reales: el primer turno en la cuenta nueva escribe ≈ 2,5× más caché que un turno normal (29 301 frente a
> 11 763 tokens). El modelo continuó sin repetir ninguna herramienta en 6 de 6 casos de mi eval.
>
> Es para **tus propias cuentas, en tu máquina**; un producto con usuarios usa API key. Lo explico con las citas de los términos.
>
> Repo (MIT): https://github.com/joseaburt/pinux

## Borrador del hilo

1. **El problema.** Llegas al límite de tu suscripción a mitad de una tarea de un agente. Cambiar de cuenta es parar y perder el hilo. pinux 0.1.0 lo resuelve: la sesión sigue en otra cuenta.
2. **Cómo.** Copia la sesión a la otra cuenta (verificada, sin pisar nunca el historial; si las dos avanzaron, se bifurca) y la reanuda allí. Solo mueve transcripciones, nunca credenciales.
3. **Una regla fija.** Un turno nunca repite una herramienta que pudo ejecutarse: si se cortó con una herramienta lanzada sin resultado, el mensaje de continuación pide comprobar el estado antes de repetirla.
4. **Lo medido.** Relevo real entre dos cuentas: ≈ 2,5× de caché escrita en el primer turno. Eval de continuación: 6/6 sin repetir efectos, 5/6 continuando (y por qué dos de los casos son más débiles de lo que parecen).
5. **Lo que falló.** El test del centinela encontró una fuga real de texto de error; el *quickstart* encontró un `EPIPE`; Codex no pudo probarse con una cuenta real.
6. **Límites.** Uso personal con tus cuentas; macOS y Linux. Citas de las condiciones de Anthropic en el repo.
7. **Pruébalo.** `npm i -g @pinux/cli` · https://github.com/joseaburt/pinux

## Lo que no pudimos comprobar

- Codex con una cuenta real (el CLI instalado no contestó) y las condiciones de OpenAI para el uso programático con un plan de ChatGPT.
- Un límite de verdad (no se puede forzar): el relevo se probó con una pausa y con los mensajes reales de límite guardados como tests.
- Que los diagramas Mermaid se vean bien en la vista previa de GitHub (se revisó la sintaxis, no el resultado visual).

## Antes de publicar

- [ ] Grabar el GIF con `assets/demo.tape` y revisarlo.
- [ ] Publicar la release `v0.1.0` (lanza la publicación en npm) y comprobar que `npm i -g @pinux/cli` da `0.1.0`.
- [ ] Cambiar los enlaces provisionales por los reales.
