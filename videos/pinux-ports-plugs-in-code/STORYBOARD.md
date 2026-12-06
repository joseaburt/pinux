---
format: 1920x1080
duration: 178s
message: "Un Port es la forma del enchufe, un Plug es lo que encaja, un módulo lo usa y el Harness lo comprueba"
arc: how-to-process
audience: desarrolladores TypeScript que van a usar pinux como librería por primera vez
mode: autonomous
music: none
---

## Video direction

- **palette / type** — same system as `pinux-concepts-explained` (`frame.md`): ink-black #17171D ground, cream #F4F4F6 text, cream-muted secondary, one fire-orange #FF833B accent per scene; Space Grotesk 700 lowercase for titles, Inter for body, IBM Plex Mono for code and chrome.
- **the code panel (recurring component)** — a flat ink-black-alt #24252C panel, 1px border-dark hairline, square corners, a mono file label top-left (e.g. `hello.ts`). Code in IBM Plex Mono ~30px, line-height 1.5, cream text; comments in cream-muted; the ONE token the voice is naming gets fire-orange (only one at a time). Lines enter one by one on their spoken cue (type-on or per-line reveal), never the whole block at t=0. Code is copied EXACTLY as written in each frame; never invent API.
- **concept label (recurring)** — top-left of every frame: a mono kicker with the concept name (e.g. `PORT`) and a short Spanish definition under it in h3. The same position every frame so the viewer always knows which concept is on screen.
- **layout rhythm** — analogy/diagram frames (2, 9, 16) are centered; code frames use asymmetric 60/40: code panel left 60%, a small live diagram or output on the right 40% (the socket, the plug, the console output). Never more than ~10 code lines on screen.
- **motion** — long-tail power3 eases, VO-paced reveals, still holds. No camera drift on code frames (readability first).
- **captions** — skipped (the machine transcript mangles the English terms); the terms are on screen as type.
- **negative list** — no gradients, bokeh, glows beyond one soft orange bloom, no fake IDE chrome or cursors, no invented API or numbers. Keep content in the top ~85 %.

## Frame 1 — The question

- voiceover: "Ya sabes que en pinux todo se enchufa. Ahora vamos a verlo con código: qué es un Port, qué es un Plug, y cómo se usan."
- duration: 7.499s
- transition_in: cut
- status: animated
- src: compositions/frames/01-the-question.html
- type: hook
- persuasion: Rhetorical question
- beat: curiosity
- blueprint: compose
- focal: the three words Port · Plug · ¿cómo?
Scene 1 (0.0–2.5s): centered, display lowercase "todo se enchufa" sets word by word on "en pinux todo se enchufa" (≈0.8–1.6s).
Scene 2 (2.5–4.6s): it slides up and shrinks to a kicker; on "con código" (≈3.7s) an empty code panel outline draws in the center (~60% width).
Scene 3 (4.6–7.5s): inside the panel three mono tokens type in on their words: `Port` (≈4.8s), `Plug` (≈5.5s), `→ ¿cómo se usan?` (≈5.8s, orange); hold.

## Frame 2 — The socket

- voiceover: "Piensa en la pared de tu casa. El enchufe no sabe qué vas a conectar: solo define una forma. Eso es un Port. Lo que conectas, la lámpara o el cargador, es el Plug. Y la regleta que lo revisa todo antes de dar corriente es el Harness."
- duration: 13.877s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/02-the-socket.html
- type: product_intro
- persuasion: Analogy (wall socket) + frame-then-fill
- beat: aha
- blueprint: compose
- focal: a wall socket, a plug, a power strip (flat line drawings, SVG)
Scene 1 (0.0–5.6s): a flat SVG wall socket (two-hole outline, cream hairline) draws centered-left on "el enchufe" (≈2.2s); on "solo define una forma" (≈4.1s) its outline glows orange once.
Scene 2 (5.6–9.6s): label "Port = la forma" sets under the socket on "eso es un Port" (≈5.9s); on "la lámpara o el cargador" (≈7.3s) two plug icons (lamp plug, charger plug) slide toward the socket from the right; on "es el Plug" (≈8.9s) one docks, label "Plug = lo que encaja".
Scene 3 (9.6–13.9s): on "la regleta" (≈9.9s) a power-strip outline grows underneath both, labelled "Harness = lo comprueba antes de dar corriente"; a small orange check ticks on "antes de dar corriente" (≈11.6s); hold.

## Frame 3 — A Port in code

- voiceover: "En código, un Port es solo un nombre y un tipo. Aquí, una voz que sabe decir un texto. Con outPort dices que tu módulo la necesita desde fuera. Con inPort, lo que tu módulo ofrece."
- duration: 11.083s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/03-a-port-in-code.html
- type: feature_showcase
- persuasion: Progressive disclosure (one line per cue)
- beat: comprehension
- blueprint: compose
- focal: the code panel `ports.ts`
- code (exact):
```ts
interface Voice {
  say(text: string): string;
}

const VoicePort = outPort<Voice>("hello.Voice");     // lo que el módulo necesita
const GreeterPort = inPort<Greeter>("hello.Greeter"); // lo que el módulo ofrece
```
Scene 1 (0.0–2.8s): concept label `PORT` / "la forma de un enchufe: un nombre y un tipo"; on "un nombre y un tipo" (≈1.6s) the panel appears (60/40 left).
Scene 2 (2.8–5.1s): on "una voz que sabe decir un texto" (≈3.1s) the `interface Voice` block types in; `say` highlights orange.
Scene 3 (5.1–8.4s): on "outPort" (≈5.2s) the `VoicePort` line types; `outPort` orange; right side: the socket icon with an arrow pointing IN labelled "lo necesita".
Scene 4 (8.4–11.1s): on "inPort" (≈8.4s) the `GreeterPort` line types; `inPort` orange; right side: a second socket with an arrow pointing OUT labelled "lo ofrece"; hold.

## Frame 4 — A Plug in code

- voiceover: "Un Plug cumple esa forma. Este se llama loud y su voz devuelve el texto en mayúsculas. Bind une el Port con su implementación."
- duration: 8.181s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/04-a-plug-in-code.html
- type: feature_showcase
- persuasion: Demonstration + analogy callback
- beat: aha
- blueprint: compose
- focal: the code panel `loud.ts` and the plug docking
- code (exact):
```ts
const loud = definePlug({
  name: "loud",
  provides: [bind(VoicePort, { say: (t) => t.toUpperCase() })],
});
```
Scene 1 (0.0–1.7s): concept label `PLUG` / "lo que encaja en un Port"; panel appears; `definePlug` line types on "un Plug cumple esa forma" (≈0.2s).
Scene 2 (1.7–5.3s): on "se llama loud" (≈1.9s) the `name` line types; on "en mayúsculas" (≈4.2s) the `provides` line types with `toUpperCase` orange; right side: a plug icon labelled "loud" with a speech chip "HELLO".
Scene 3 (5.3–8.2s): on "bind une el Port con su implementación" (≈5.3s) `bind` turns orange and on the right the "loud" plug docks into the VoicePort socket; hold.

## Frame 5 — A module in code

- voiceover: "Un módulo es una pieza con trabajo propio. Declara lo que necesita, una voz, y lo que ofrece, un saludo. En setup pide su Plug y construye el saludo con él. Nunca sabe qué voz le tocó."
- duration: 11.552s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/05-a-module-in-code.html
- type: feature_showcase
- persuasion: Frame-then-fill + subtractive framing
- beat: comprehension
- blueprint: compose
- focal: the code panel `hello.ts` (the module)
- code (exact):
```ts
const HelloModule = defineModule({
  name: "hello",
  requires: [one(VoicePort)],
  provides: [GreeterPort],
  setup: (ctx) => ({
    provides: [bind(GreeterPort, {
      greet: (name) => ctx.plug(VoicePort).say(`Hello, ${name}!`),
    })],
  }),
});
```
Scene 1 (0.0–2.5s): concept label `MÓDULO` / "una pieza con trabajo propio"; on "un módulo" the first two lines type.
Scene 2 (2.5–6.0s): on "lo que necesita, una voz" (≈3.3s) the `requires` line types (`requires` orange); on "lo que ofrece, un saludo" (≈4.9s) the `provides: [GreeterPort]` line types (`provides` orange); right side: a box "hello" with one socket in (Voice) and one out (Greeter).
Scene 3 (6.0–11.6s): on "en setup pide su Plug" (≈6.2s) the setup block types, `ctx.plug(VoicePort)` orange; on "nunca sabe qué voz le tocó" (≈9.2s) a mono note on the right: "no sabe qué Plug es"; the socket shows a "?" ; hold.

## Frame 6 — The harness

- voiceover: "El Harness junta módulos y Plugs. Primero lo comprueba todo y después arranca. Pides el saludo, saludas a Ada, y la voz responde en mayúsculas."
- duration: 9.163s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/06-the-harness.html
- type: feature_showcase
- persuasion: Demonstration (run it)
- beat: confidence
- blueprint: compose
- focal: the console output HELLO, ADA!
- code (exact):
```ts
const harness = await Harness.create({ modules: [HelloModule], plugs: [loud] });
harness.get(GreeterPort).greet("Ada");
```
- output (exact): `HELLO, ADA!`
Scene 1 (0.0–2.1s): concept label `HARNESS` / "junta módulos y Plugs"; on "junta módulos y Plugs" (≈0.9s) the `Harness.create` line types, `modules` and then `plugs` highlighting in turn.
Scene 2 (2.1–4.7s): on "primero lo comprueba todo" (≈2.6s) a mono check list on the right ticks: "plugs ✓ · módulos ✓ · ciclos ✓"; on "después arranca" (≈3.8s) a small "start" dot turns orange.
Scene 3 (4.7–9.2s): on "saludas a Ada" (≈5.7s) the `greet("Ada")` line types; on "responde en mayúsculas" (≈6.9s) a console strip under the panel prints `HELLO, ADA!` in display mono, orange; hold.

## Frame 7 — A missing plug

- voiceover: "Si olvidas el Plug, no arranca nada. El error te dice qué módulo, qué Port y dónde añadirlo. Falla antes de ejecutar, no a mitad."
- duration: 8.181s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/07-a-missing-plug.html
- type: feature_showcase
- persuasion: Counterexample (break it on purpose)
- beat: unease + relief
- blueprint: compose
- focal: the error message
- code (exact): `await Harness.create({ modules: [HelloModule], plugs: [] });`
- error (exact): `Module "hello" needs a plug for port "hello.Voice". Add one to Harness.create({ plugs: [...] }).`
Scene 1 (0.0–2.2s): concept label `HARNESS` / "comprueba antes de arrancar"; the create line types with `plugs: []` orange on "si olvidas el Plug" (≈0.1–0.8s).
Scene 2 (2.2–5.4s): on "el error te dice" (≈2.3s) the error types in a console strip, mono; on "qué módulo" (≈3.2s) `"hello"` underlines, on "qué Port" (≈3.8s) `"hello.Voice"` underlines, on "dónde añadirlo" (≈4.5s) `plugs: [...]` underlines (orange underline, one at a time).
Scene 3 (5.4–8.2s): on "falla antes de ejecutar" (≈5.4s) a mono tag "antes de arrancar · nada se ejecutó" sets under it; hold.

## Frame 8 — Swap the plug

- voiceover: "Ahora cambia el Plug por otro que habla en minúsculas. El módulo no cambia ni una línea. Esa es toda la idea."
- duration: 6.752s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/08-swap-the-plug.html
- type: feature_showcase
- persuasion: Before/after (swap the plug, module unchanged)
- beat: aha
- blueprint: compose
- focal: the module code staying identical while the plug changes
- code (exact):
```ts
const soft = definePlug({
  name: "soft",
  provides: [bind(VoicePort, { say: (t) => t.toLowerCase() })],
});
await Harness.create({ modules: [HelloModule], plugs: [soft] });
```
- output (exact): `hello, ada!`
Scene 1 (0.0–2.9s): split 50/50: left a dimmed mini copy of the HelloModule panel labelled "hello.ts · sin cambios"; right the new `soft` plug types on "otro que habla en minúsculas" (≈1.1–2.1s), `toLowerCase` orange.
Scene 2 (2.9–5.0s): on "el módulo no cambia ni una línea" (≈3.0s) a hairline "=" marker pulses once on the left panel.
Scene 3 (5.0–6.8s): the create line types and the console prints `hello, ada!`; on "esa es toda la idea" (≈5.0s) hold.

## Frame 9 — The same idea inside pinux

- voiceover: "pinux está hecho así por dentro. Accounts, Agents y Universe son módulos. Claude Code y Codex son Plugs que cumplen los mismos Ports."
- duration: 8.715s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/09-the-same-idea-inside-pinux.html
- type: feature_showcase
- persuasion: Generalization (the toy becomes pinux)
- beat: clarity
- blueprint: compose
- focal: the pinux harness diagram with three modules and its Plugs
- code (exact):
```ts
await Harness.create({
  modules: [accountsModule(), universeModule(), agentsModule()],
  plugs: [claudeCode(), await nodeUniverse(), universeSrt()],
});
```
Scene 1 (0.0–2.0s): centered diagram: a harness bar; on "pinux está hecho así por dentro" it labels "@pinux/harness".
Scene 2 (2.0–4.8s): three module blocks drop on it on their words: Accounts (≈2.0s), Agents (≈2.7s), Universe (≈3.2s).
Scene 3 (4.8–8.7s): on "Claude Code y Codex son Plugs" (≈4.8–5.6s) two plug cards dock under the Accounts/Agents sockets; then the code panel slides in at the bottom (the create call, `modules` and `plugs` orange in turn); hold.

## Frame 10 — An account

- voiceover: "Una Account es una de tus suscripciones: una carpeta donde la CLI ya inició sesión. La registras con un proveedor, un nombre y su carpeta. Después lees su uso, la ventana de cinco horas y la de siete días, tal como la guardó la CLI."
- duration: 14.368s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/10-an-account.html
- type: feature_showcase
- persuasion: Concretization (an account is a folder)
- beat: comprehension
- blueprint: compose
- focal: the account folder card and its usage bars
- code (exact):
```ts
const accounts = harness.get(AccountsPort);
await accounts.add({ provider: "claude-code", label: "work", configDir: "~/.claude-work" });
await accounts.usage("claude-code-work");
// { status: "ok", fiveHour: { percent: 29, … }, sevenDay: { percent: 11, … } }
```
Scene 1 (0.0–5.2s): concept label `ACCOUNT` / "una de tus suscripciones"; right 40%: a folder card `~/.claude-work` with a mono line "claude · sesión iniciada" appearing on "donde la CLI ya inició sesión" (≈3.5s).
Scene 2 (5.2–8.5s): on "la registras" (≈5.3s) the `accounts.add` line types; `provider`, `label`, `configDir` highlight orange in turn on "un proveedor, un nombre y su carpeta" (≈6.1–7.6s).
Scene 3 (8.5–14.4s): on "lees su uso" (≈8.9s) the `usage` line and its comment type; on the right two bars fill: "5 h · 29 %" (≈10.4s) and "7 d · 11 %" (≈11.4s); a mono note "tal como lo guardó la CLI · nunca estimado"; hold.

## Frame 11 — The pool

- voiceover: "El pool elige con qué cuenta trabajar. Le pides una para Claude Code y te da la que lleva más tiempo sin usarse. Si una cuenta llega a su límite, se lo dices y la aparta hasta que se recupere."
- duration: 11.595s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/11-the-pool.html
- type: feature_showcase
- persuasion: Demonstration (round-robin + set aside)
- beat: momentum
- blueprint: compose
- focal: three account chips in a queue and the pool picking one
- code (exact):
```ts
const pool = harness.get(AccountPoolPort);
const lease = await pool.acquire({ provider: "claude-code" }); // { accountId, provider, env }
await pool.reportLimit(lease.accountId, { kind: "limit", message: cliErrorText });
```
Scene 1 (0.0–2.4s): concept label `POOL` / "elige con qué cuenta trabajar"; right: three account chips in a row (work · personal · side) with "último uso" ages under them.
Scene 2 (2.4–6.7s): on "le pides una" (≈2.5s) the `acquire` line types; on "la que lleva más tiempo sin usarse" (≈4.8–5.7s) the chip with the oldest age lifts and turns orange.
Scene 3 (6.7–11.6s): on "si una cuenta llega a su límite" (≈6.7s) the `reportLimit` line types; on "la aparta" (≈9.1s) that chip slides aside, dims, with a mono tag "cooling · vuelve sola"; hold.

## Frame 12 — A session

- voiceover: "Una Session es una conversación con el agente, y un Turn es un mensaje y su respuesta. Abres la sesión con el proveedor, la carpeta y el modelo. Envías un mensaje y lees la respuesta como eventos, trozo a trozo, mientras se escribe."
- duration: 14.261s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/12-a-session.html
- type: feature_showcase
- persuasion: Frame-then-fill (session strip, then one turn) + demonstration (streaming)
- beat: comprehension
- blueprint: compose
- focal: the session strip with turns, and the streaming text
- code (exact):
```ts
const session = await harness.get(AgentsPort).open({ provider: "claude-code", cwd: process.cwd(), model: "haiku" });
for await (const event of session.send("Reply with one word: hello")) {
  if (event.type === "text.delta") process.stdout.write(event.text);
}
```
Scene 1 (0.0–5.2s): concept label `SESSION · TURN`; on "una Session es una conversación" (≈0.2s) a long horizontal strip labelled "session" draws across the top; on "un Turn es un mensaje y su respuesta" (≈2.9s) one segment of the strip brackets in orange labelled "turn" (a "tú" bubble + an "agente" bubble).
Scene 2 (5.2–8.7s): on "abres la sesión" (≈5.3s) the `open` line types, `provider`, `cwd`, `model` orange in turn (≈6.5–8.0s).
Scene 3 (8.7–14.3s): on "envías un mensaje" (≈8.8s) the `for await` block types; on "trozo a trozo" (≈11.7s) a console strip streams "h", "he", "hel", "hello" (event.text deltas); hold.

## Frame 13 — The relay

- voiceover: "Si a mitad de la conversación la cuenta se agota, recibes un evento de relevo: de qué cuenta a qué cuenta. La conversación sigue en la otra, y tu código no cambia."
- duration: 9.824s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/13-the-relay.html
- type: feature_showcase
- persuasion: Demonstration (the event) + callback
- beat: relief
- blueprint: compose
- focal: the account.relayed event line
- code (exact):
```ts
for await (const e of session.send("Keep going with the report")) {
  if (e.type === "account.relayed") console.log(`${e.from} → ${e.to}`);
}
```
- output (exact): `claude-code-work → claude-code-personal`
Scene 1 (0.0–2.5s): concept label `RELAY` / "la conversación sigue en otra cuenta"; the session strip from frame 12 sits at the top; on "la cuenta se agota" (≈2.1s) its account tag "work" turns orange with "limit".
Scene 2 (2.5–6.0s): on "recibes un evento de relevo" (≈2.5s) the code types, `account.relayed` orange; on "de qué cuenta a qué cuenta" (≈3.6s) the console prints `claude-code-work → claude-code-personal`.
Scene 3 (6.0–9.8s): on "la conversación sigue en la otra" (≈6.1s) the strip continues with a new segment tagged "personal"; on "tu código no cambia" (≈7.9s) a mono note "mismo bucle · mismo código"; hold.

## Frame 14 — The universe

- voiceover: "Y el Universe: la carpeta que tu agente puede ver y los dominios a los que puede llamar. Una Zone es otra carpeta con su nivel: oculta, solo lectura, o lectura y escritura. Y Confinement es el Port que hace que el sistema operativo lo cumpla; su Plug encierra el proceso. Al abrir la sesión, das la zona y el dominio. Lo demás queda bloqueado."
- duration: 19.659s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/14-the-universe.html
- type: feature_showcase
- persuasion: Progressive disclosure (Universe → Zone → Confinement) + demonstration
- beat: resolve
- blueprint: compose
- focal: the universe box with a zone, and the code that sets it
- code (exact):
```ts
const session = await harness.get(AgentsPort).open({
  provider: "claude-code",
  cwd: process.cwd(),
  universe: {
    zones: [{ path: "../shared", level: "read" }],
    allowDomains: ["registry.npmjs.org"],
    origin: "option",
  },
});
```
Scene 1 (0.0–4.7s): concept label `UNIVERSE`; right 45%: a box "~/proj · read-write" draws on "la carpeta que tu agente puede ver" (≈0.9s); a line to a pill "api.anthropic.com" on "los dominios" (≈2.7s).
Scene 2 (4.7–9.5s): label switches to `ZONE`; on "otra carpeta con su nivel" (≈5.5s) a second box "../shared" attaches; its level chip cycles on the spoken words: "none" (≈6.9s, "oculta"), "read" (≈7.3s), "read-write" (≈8.1s), settling on "read".
Scene 3 (9.5–14.7s): label switches to `CONFINEMENT`; on "es el Port que hace que el sistema operativo lo cumpla" (≈10.4–12.3s) a solid frame closes around everything labelled "Port: Confinement"; on "su Plug encierra el proceso" (≈13.0s) a plug chip `universeSrt()` docks into it.
Scene 4 (14.7–19.7s): on "al abrir la sesión" (≈14.8s) the code panel (left 55%) types the open call; `zones` orange on "la zona" (≈16.2s), `allowDomains` orange on "el dominio" (≈16.7s); on "lo demás queda bloqueado" (≈17.6s) a mono line "blocked: read ~/.ssh/id_rsa" appears under the diagram; hold.

## Frame 15 — Your own plug

- voiceover: "¿Quieres otro proveedor? Escribes tu propio Plug para esos mismos Ports y pasas la misma batería de pruebas que Claude Code y Codex. Si la pasa, es intercambiable."
- duration: 10.315s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/15-your-own-plug.html
- type: feature_showcase
- persuasion: Demonstration (contract suite) + generalization
- beat: confidence
- blueprint: compose
- focal: the custom plug code and the contract suite passing
- code (exact):
```ts
export const myProvider = () =>
  definePlug({
    name: "my-provider",
    provides: [bind(AccountProviderPort, myAccountProvider), bind(UsageReaderPort, myUsageReader)],
  });

accountProviderContract("my-provider", async () => ({ provider: myAccountProvider /* … */ }));
```
Scene 1 (0.0–3.9s): concept label `TU PLUG`; on "escribes tu propio Plug" (≈1.5s) the definePlug block types; `AccountProviderPort` and `UsageReaderPort` orange on "esos mismos Ports" (≈3.6s).
Scene 2 (3.9–7.6s): on "la misma batería de pruebas" (≈4.7s) the `accountProviderContract` line types; on the right a three-column mini table: "claude-code ✓ · codex ✓ · my-provider …".
Scene 3 (7.6–10.3s): on "si la pasa, es intercambiable" (≈7.9s) "my-provider" ticks ✓ in orange; hold.

## Frame 16 — Recap

- voiceover: "Resumen. Un Port es la forma. Un Plug es lo que encaja. Un módulo lo usa. El Harness lo comprueba. Y una Account es tu suscripción. Con eso, ya puedes escribir tu primer módulo."
- duration: 13.048s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/16-recap.html
- type: branding
- persuasion: Distillation (glossary recap) + call to act
- beat: satisfaction + resolve
- blueprint: compose
- focal: the five-row recap
Scene 1 (0.0–7.7s): centered list, display h2 rows reveal on their words: "Port — la forma" (≈0.8s), "Plug — lo que encaja" (≈2.0s), "módulo — lo usa" (≈3.3s), "Harness — lo comprueba" (≈4.5s), "Account — tu suscripción" (≈5.8s); each term in cream, its meaning in cream-muted, one orange "/" marker per row.
Scene 2 (7.7–13.1s): on "ya puedes escribir tu primer módulo" (≈7.9s) the list dims to 40% and a mono line types under it: "examples/00-hello-module.ts"; then the word "pinux" in display settles bottom-center; held still ~3s — final frame.

