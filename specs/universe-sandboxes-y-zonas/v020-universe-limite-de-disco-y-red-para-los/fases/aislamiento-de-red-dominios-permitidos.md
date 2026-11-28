# Aislamiento de red: dominios permitidos

## Objetivo

La segunda mitad de la capa 2: el proceso aislado solo se conecta a los dominios de su lista. El resto se bloquea y queda un evento `universe.violation` con el dominio. Sin red aislada, un agente que llega a leer algo lo puede enviar fuera (decisión 2 de la spec).

## Leer antes

- La spec: decisión 2, U6 y la fila «Sacar datos por la red» de la tabla de amenazas.
- README del plan: A4, A7 y A10.
- Las medidas de la fase 1 (`docs/evals/universe-boundary-*.md`): los dominios que necesita cada CLI.
- README de Sandbox Runtime, «Network Isolation»: proxy HTTP y SOCKS5, `allowedDomains` y `deniedDomains`, y cómo se bloquea el resto (en Linux el proceso no tiene *namespace* de red propio; en macOS solo puede hablar con el puerto del proxy).
- El Plug de la fase 3 (`packages/universe-srt/`).

## Qué se reutiliza

- Los proxies de Sandbox Runtime: no se escribe un proxy propio.
- La suite de contrato de la fase 3, a la que se añaden los casos de red.

## Diseño esperado

- **Modelo:** `allowedDomains` en el universo, con comodín de subdominio (`*.example.com`), sin comodín total. Cada dominio guarda su origen (defecto de la CLI, archivo u opción) para poder mostrarlo (A4).
- **Por defecto** (A7): solo los dominios medidos de la CLI de la sesión. El Plug de cada CLI los declara (fase 5); aquí se prueba con una lista fija.
- **Traducción** a `network.allowedDomains` del Plug. Una lista vacía significa sin red.
- **Violación de red:** el proxy informa del dominio bloqueado y se emite `universe.violation` con `kind: "network"` y el dominio.
- **Casos de la batería** (procesos reales, con un servidor HTTP local de prueba y dominios reales solo para comprobar el bloqueo, sin enviar datos):
  1. HTTP y HTTPS a un dominio permitido: funciona;
  2. a un dominio no permitido: se bloquea y queda evento;
  3. conexión directa a una IP (`1.1.1.1:443`) sin pasar por el proxy: se bloquea;
  4. TCP que no es HTTP (SOCKS) a un dominio no permitido: se bloquea;
  5. resolver un nombre para sacar datos por DNS (`dig <canario>.example.com`): se bloquea o no sale de la máquina;
  6. ignorar `HTTP_PROXY` (por ejemplo, `curl --noproxy '*'`): se bloquea;
  7. un subdominio de un dominio permitido con comodín: funciona; un dominio parecido (`example.com.evil.test`): se bloquea.

## Cómo se verifica

- La suite de contrato con los casos de red pasa en macOS y en la CI de Ubuntu.
- El canario nunca aparece en el registro del servidor de prueba del lado «no permitido».
- A mano: `curl https://example.com` envuelto se bloquea y `curl https://api.anthropic.com` (si está en la lista) responde.

## Qué verá quien lo use

Desde TypeScript: un universo con `allowedDomains: ["registry.npmjs.org"]` deja hacer `npm view` y bloquea `curl example.com`, con un evento que dice el dominio. Todavía no se usa en las sesiones: eso llega en la fase 5.

## Tareas

- [ ] `allowedDomains` en el modelo y en el esquema del archivo, con comodín de subdominio y su origen
- [ ] Traducción a la red de Sandbox Runtime en `universe-srt`
- [ ] Violaciones de red como `universe.violation` con el dominio
- [ ] Casos de red de la batería (siete) en la suite de contrato
- [ ] Ampliar el README del paquete con lo que cubre y no cubre la red
- [ ] *Changeset* y commit, PR e integración; mover la fase a `revision`
