---
workflow: faceless-explainer
flow: automation
storyboard: no
message: "Un Port es la forma del enchufe, un Plug es lo que encaja, un módulo lo usa y el Harness lo comprueba; con eso se usan cuentas, sesiones y el universo"
destination: embed
aspect: 1920x1080
language: es
audience: desarrolladores TypeScript que van a usar pinux como librería por primera vez
length: 180s
angle: how-to
voice: ef_dora
style_preset: broadside
---

## Intent

Segundo vídeo, más largo (unos 3 minutos): enseñar con una analogía y con el código real qué es un Port, un Plug, un módulo,
el Harness y una Account, y cómo se usan el pool, una sesión con relevo y el universo. El primero (`pinux-concepts-explained`)
contaba el qué; este enseña el cómo. Quien lo vea debe poder escribir su primer módulo.

## Customizations

- Código en pantalla, exacto y real: sale de `examples/00-hello-module.ts`, `examples/02-chat-with-relay.ts`,
  `examples/04-universe.ts` y los README de los paquetes. El Plug alternativo «soft» es ilustrativo y usa la misma API.
- Voz local (Kokoro `ef_dora`), sin música, sin API.

## Notes

- La narración no lee el código: explica la idea; el código aparece línea a línea cuando la voz lo nombra.
- Mismo sistema visual que el primer vídeo (`frame.md` copiado).
