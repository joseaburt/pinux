---
workflow: faceless-explainer
flow: automation
storyboard: no
message: "pinux es un núcleo pequeño al que se enchufa todo: cuentas, sesiones y el límite de lo que el agente puede tocar"
destination: embed
aspect: 1920x1080
language: es
audience: desarrolladores que usan Claude Code o Codex en su máquina, a veces con varias cuentas
length: 75s
angle: concept
voice: ef_dora
style_preset: broadside
---

## Intent

Explicar los conceptos de pinux (la página Concepts de la documentación) de forma intuitiva: qué es el harness, qué son
módulos, Ports y Plugs, y cómo encajan cuentas, sesión con relevo y universo. Tono de la marca: directo, técnico, con
cifras, sin hype. Términos técnicos y nombres de paquetes en inglés; narración en español.

## Customizations

- Voz local (Kokoro `ef_dora`, español), sin API ni cuenta externa. Sin música de fondo.
- Paleta y tipos de la marca pinux (`startup/marca/tokens.json`): fondo #17171D, texto #F4F4F6, acento #FF833B,
  Space Grotesk + Inter.

## Notes

- Nada de servicios con API key: ni TTS en la nube, ni música de catálogo, ni generación de imágenes.
- Solo hechos de `docs/concepts.mdx`, `docs/architecture.mdx` y los README de los paquetes.
- Lo que no hace pinux también se dice (no aísla como un contenedor; las suscripciones son para tus cuentas).
