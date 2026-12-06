---
format: 1920x1080
duration: 69s
message: "pinux es un núcleo pequeño al que se enchufa todo: cuentas, sesiones y el límite de lo que el agente puede tocar"
arc: concept-explainer with process
audience: desarrolladores que usan Claude Code o Codex en su máquina, a veces con varias cuentas
mode: autonomous
music: none
---

## Video direction

- **palette system** — from `frame.md` (Broadside remixed to pinux): dark register only. Ground `ink-black` #17171D, panels `ink-black-alt` #24252C, text `cream` #F4F4F6, secondary text `cream-muted`, structure 1px `border-dark` hairlines. `fire-orange` #FF833B is the only accent: the pinux ring, the active plug, the relay arrow, the stat, the "blocked" marks. One orange moment per scene. No second hue (a failure/blocked mark is orange + strike, never red).
- **type** — display: Space Grotesk 700 lowercase (the `display`/`h1`/`h2` ramp); body/lead: Inter; chrome, paths, terminal lines and code: IBM Plex Mono uppercase-tracked labels or plain mono for terminal text. Technical names stay in English and exact: Harness, Port, Plug, Accounts, Agents, Universe, Claude Code, Codex.
- **motion grammar + reveal model** — long-tail `power3` eases, smooth over bouncy; every piece enters on its spoken cue (word times in each Scene), never front-loaded; holds are still (subtle jitter at most). One continuous stage for frames 3–5: the Harness box stays centered and grows (core → socket → modules), so the push-slide seams read as one diagram building.
- **recurring motif** — the orange ring of frame 2 (pinux around the agent). It shrinks into the Harness core in frame 3 and comes back to close the film in frame 8.
- **rhythm / held frames** — frame 3 is the breather (one box, one line, a held read); frame 8 ends on a held lockup (~2.5 s still). Frames 4–7 develop on every cue.
- **captions** — skipped: the narration's machine transcript mangles the English terms; the key words are set on screen as type instead.
- **negative list** — no purple/blue AI gradients, bokeh, glows other than one soft orange bloom, no stock icons standing in for the idea, no shadows (flat plane), no fake UI chrome or real cursors. No slideshow (front-load then freeze) and no screensaver (everything floating independently). Keep content in the top ~83 %.

## Frame 1 — Two problems

- scene: A terminal line types "usage limit reached" mid-task; below it the path ~/.ssh/id_rsa glows, reachable
- voiceover: "Tu agente trabaja en tu máquina. A mitad de tarea, se le acaba la cuenta. Y nada le impide leer tus claves SSH."
- duration: 7.683s
- transition_in: cut
- status: animated
- src: compositions/frames/01-two-problems.html
- type: hook
- persuasion: Pain validation + concretization (two real failure lines)
- beat: recognition + tension
- blueprint: typewriter-reveal (Adapt)
- focal: the terminal line "usage limit reached"
- roles: terminal panel (mono, ink-black-alt) = foreground subject · faint hairline grid = background (dim ~30%) · the path ~/.ssh/id_rsa = supporting (second focal on its cue)

Adapt: keep the caret-typing signature; instead of a brand payoff, the second typed line is the threat.
Scene 1 (0.0–2.1s): a mono terminal panel seats left-of-center (~55% of frame, asymmetric 60/40); a prompt line types "agent › refactoring src/…" behind a blinking caret as the VO says "tu agente trabaja en tu máquina".
Scene 2 (2.1–4.6s): on "se le acaba la cuenta" (≈3.4s) a new line types "usage limit reached" and its text turns fire-orange; the progress line above freezes (type-on with caret → discrete-text-sequence).
Scene 3 (4.6–7.7s): on "leer tus claves SSH" (≈5.4s) a second line types "cat ~/.ssh/id_rsa" and the path ~/.ssh/id_rsa scales up in display mono on the right rail (keyword glow → asr-keyword-glow, one orange bloom); hold still to the end.

narrativeRole: Opens the gap with the two pains every Claude Code or Codex user knows: a limit mid-task, and an agent with your permissions.
keyMessage: Lo que rodea al agente (su cuenta y lo que puede tocar) es un problema real.

## Frame 2 — Around the agent

- scene: The agent sits at the center; a ring named pinux closes around it with three labels arriving on their words: accounts, session, limit
- voiceover: "pinux se pone alrededor de tu agente. Decide con qué cuenta trabaja. Mantiene viva la sesión. Y marca lo que puede tocar."
- duration: 7.320s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/02-around-the-agent.html
- type: product_intro
- persuasion: Frame-then-fill (the ring, then its three jobs) + rule of three
- beat: clarity
- blueprint: constellation-hub (Adapt)
- focal: the orange ring labelled pinux around the agent
- roles: "agente" core node (cream, centered) = foreground subject · orange SVG ring = foreground motif · three satellite labels (cuentas · sesión · límite) = supporting · hairline grid = background

Adapt: keep the nodes-around-a-center signature; the ring self-draws instead of an orbit, three satellites instead of a cloud.
Scene 1 (0.0–2.2s): a centered node reads "agente" (display h2, cream); on "pinux se pone alrededor" (≈0.5s) an orange ring self-draws around it (SVG self-draw → svg-path-draw) and the mono label "pinux" settles on the ring's top. Centered, ring ~50% of frame height.
Scene 2 (2.2–4.0s): on "decide con qué cuenta" (≈2.2s) satellite 1 pops at 10 o'clock: "cuentas" with a small mono sub-label "accounts" (cluster→outward expansion → center-outward-expansion).
Scene 3 (4.0–5.2s): on "mantiene viva la sesión" (≈4.0s) satellite 2 at 2 o'clock: "sesión" / "relay".
Scene 4 (5.2–7.3s): on "marca lo que puede tocar" (≈5.2s) satellite 3 at the bottom of the ring (kept in the top 83 %): "límite" / "universe"; thin hairline connectors link each satellite to the ring; hold the read.

narrativeRole: Lands the thesis by beat 2: pinux is a harness around the agent with three jobs.
keyMessage: pinux no sustituye a Claude Code ni a Codex: trabaja alrededor de ellos.

## Frame 3 — A small core

- scene: Zoom into the ring's center: one small box labelled Harness, almost empty; a mono line says it only knows contracts
- voiceover: "Por dentro hay un núcleo pequeño, el Harness. Solo no hace nada: solo conoce contratos."
- duration: 5.848s
- transition_in: zoom-through
- status: animated
- src: compositions/frames/03-small-core.html
- type: feature_showcase
- persuasion: Subtractive framing (define the core by what it does not do)
- beat: curiosity
- blueprint: titlecard-reveal (Adapt)
- focal: the Harness box
- roles: one outlined box (1px cream hairline, ink-black-alt fill) = foreground subject · a 2px orange corner tick (the ring, shrunk) = supporting motif · mono line "solo conoce contratos" = supporting

Adapt: one restrained move (an inverse zoom-through into the ring's center) then a still card.
Scene 1 (0.0–1.8s): arriving through the ring (inverse zoom-through → cut-catalog), a centered box grows to ~40% of frame; on "un núcleo pequeño" (≈0.8s) it settles; the box is empty except a tiny mono kicker "@pinux/harness".
Scene 2 (1.8–3.8s): on "el Harness" (≈2.0s) the word "harness" sets inside the box in display h1 lowercase (per-word reveal → dynamic-content-sequencing); on "no hace nada" the box stays empty around the word (deliberate emptiness).
Scene 3 (3.8–5.8s): on "solo conoce contratos" (≈4.1s) a mono line types under the box: "solo conoce contratos (Ports)"; held still to the end — the breather frame.

narrativeRole: Names the core and its one property, setting up the plug metaphor.
keyMessage: El Harness es un contenedor que solo conoce contratos.

## Frame 4 — Port and Plug

- scene: The Harness box shows one socket labelled Port; a plug labelled Claude Code slides in, out, and Codex slides into the same socket
- voiceover: "Un Port es el contrato. Un Plug es lo que se enchufa: Claude Code, Codex, el disco. Cambias el Plug y el resto ni se entera."
- duration: 7.939s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/04-port-and-plug.html
- type: feature_showcase
- persuasion: Analogy (a power socket) + demonstration (swap the plug live)
- beat: aha
- blueprint: comparison-split (Adapt)
- focal: the socket (Port) and the plug that swaps
- roles: the Harness box (same look as frame 3, left 40%) with one socket on its right edge = foreground subject · plug cards "Claude Code" / "Codex" / "disco" = foreground actors · mono labels "Port = contrato", "Plug = implementación" = supporting

Adapt: keep the two-items-weighed signature, but sequential through one socket: the swap IS the move.
Scene 1 (0.0–1.6s): the Harness box sits left; on "un Port es el contrato" (≈0.2s) its right edge opens a socket outlined in orange and the label "Port · contrato" sets beside it (per-word reveal).
Scene 2 (1.6–4.4s): on "un Plug es lo que se enchufa" (≈1.8s) a plug card slides in from the right and docks into the socket: "Claude Code" (split-tilt card entering → split-tilt-cards, flattening on dock); on "Codex" (≈4.0s) and "el disco" (≈4.8s) two ghost cards "Codex" and "disco" stack faintly on the right rail.
Scene 3 (4.4–7.9s): on "cambias el Plug" (≈5.3s) Claude Code undocks right and Codex docks into the same socket (scale-swap → scale-swap-transition); on "el resto ni se entera" (≈6.1s) the Harness box stays perfectly still and a mono note "el resto no cambia" appears under it; hold.

narrativeRole: Makes Ports and Plugs concrete with a socket you can swap, the idea everything else rests on.
keyMessage: Port = contrato; Plug = implementación intercambiable.

## Frame 5 — Modules on top

- scene: On the same stage, three blocks stack on the core: Accounts, Agents, Universe; then one block is missing its plug and a red mono error line types the real message
- voiceover: "Encima van los módulos: Accounts, Agents, Universe. Antes de arrancar, el Harness lo comprueba todo. Si falta un Plug, te dice cuál."
- duration: 9.695s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/05-modules.html
- type: feature_showcase
- persuasion: Build-up (core → modules) + demonstration (the real startup error)
- beat: comprehension + confidence
- blueprint: grid-card-assemble (Adapt)
- focal: three module blocks stacking on the Harness
- roles: Harness box (centered, bottom of the stack) = foundation · module blocks "Accounts", "Agents", "Universe" = foreground subjects · terminal error line = supporting proof

Adapt: keep the staggered self-assemble signature; the cards stack on the core instead of a grid, then one shows a missing plug.
Scene 1 (0.0–1.3s): the Harness box sits centered low; on "encima van los módulos" (≈0.8s) a dashed slot outline appears above it.
Scene 2 (1.3–3.3s): blocks drop and lock in on their words: "Accounts" (≈1.3s), "Agents" (≈1.9s), "Universe" (≈2.4s), each a flat card with a 1px hairline and a small socket notch at its base (staggered cascade → dynamic-content-sequencing).
Scene 3 (3.3–6.0s): on "el Harness lo comprueba todo" (≈4.3s) a thin orange scan line sweeps up the stack and each block gets a mono "✓".
Scene 4 (6.0–8.2s): on "si falta un Plug" (≈6.0s) the "Agents" block's socket notch turns orange and empty; on "te dice cuál" (≈7.0s) a mono terminal line types beneath: Module "agents" needs a plug for port "agents.AgentRuntime". — hold.

narrativeRole: Shows modules plugging onto the core and the fail-before-run check, with the real error text.
keyMessage: Los módulos se comprueban antes de que nada arranque.

## Frame 6 — The relay

- scene: Two account cards A and B; a conversation thread runs on A, A hits "limit", the same thread slides to B and continues; a stat lands: first turn on B about 2.5x the cache of a normal turn (29 301 vs 11 763 tokens)
- voiceover: "El pool reparte el trabajo entre tus cuentas. Si una llega a su límite, la misma conversación sigue en otra. Sin login y sin repetir una herramienta. El primer turno cuesta unas dos veces y media más de caché."
- duration: 13.704s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/06-relay.html
- type: social_proof
- persuasion: Demonstration (the thread moves) + statistical proof (measured cost, honest trade-off)
- beat: momentum + conviction
- blueprint: dataviz-countup (Adapt)
- focal: the conversation thread moving from account A to account B, then the 2.5× stat
- roles: two account cards "cuenta A" / "cuenta B" (left / right thirds) = foreground · a short chat thread (3 mono bubbles) = the carrier · stat "≈2,5×" with "29 301 vs 11 763 tokens" = payoff · "pool" label = supporting

Adapt: keep the count-up landing signature on the cost; the first two thirds demonstrate the relay.
Scene 1 (0.0–2.7s): two account cards seat on the left and right thirds under a mono label "pool"; on "reparte el trabajo" (≈0.3s) a small orange dot hops between them once (round-robin hint); on "tus cuentas" the cards settle.
Scene 2 (2.7–5.0s): a thread of three short bubbles sits inside card A; on "llega a su límite" (≈3.0s) card A's border turns orange and a mono tag "limit" stamps on it.
Scene 3 (5.0–8.6s): on "la misma conversación sigue en otra" (≈4.4–5.6s) the whole thread slides from A to B along an orange arrow (the carrier crosses), card B lights; on "sin login y sin repetir una herramienta" (≈6.1–7.9s) two mono checks type under B: "sin /login", "sin repetir herramientas".
Scene 4 (8.6–12.5s): the cards dim back (~40%); on "dos veces y media" (≈10.1s) a centered stat counts up to "≈2,5×" in display stat-value orange (value-scaled counter → counting-dynamic-scale), with mono beneath "caché del primer turno · 29 301 vs 11 763 tokens · medido"; hold.

narrativeRole: Proves the session job with the relay running, and states its measured cost.
keyMessage: Una cuenta agotada no corta la conversación; el relevo tiene un coste medido.

## Frame 7 — The universe

- scene: A folder outline ~/proj (read-write) fills the frame; outside it ~/.ssh is struck out with "blocked: read"; a single network line leads only to api.anthropic.com; a mono line: if the system cannot enforce it, the agent does not start
- voiceover: "Y el universo: la carpeta donde arrancas, y la red solo hacia tu proveedor. Lo hace cumplir el sistema operativo. Si no puede, pinux no arranca tu agente."
- duration: 9.709s
- transition_in: push-slide LEFT
- status: animated
- src: compositions/frames/07-universe.html
- type: feature_showcase
- persuasion: Callback (the ~/.ssh from the hook, now blocked) + contrast (inside vs outside)
- beat: relief + resolve
- blueprint: kinetic-type-beats (Adapt)
- focal: the folder boundary ~/proj
- roles: a large rectangle labelled "~/proj · read-write" = foreground subject · "~/.ssh" outside, struck out = callback to the hook · one network line to "api.anthropic.com" = supporting · mono rule line = landing

Adapt: keep the statement-builds-across-beats signature, but the statement is a diagram: boundary, then network, then the rule.
Scene 1 (0.0–2.3s): on "el universo" (≈0.2s) a big dashed rectangle self-draws (~55% of frame, left-center) with mono label "~/proj · read-write"; on "la carpeta donde arrancas" (≈0.9s) small file rows fade in inside it.
Scene 2 (2.3–4.5s): on "la red solo hacia tu proveedor" (≈2.5–3.6s) a single line leaves the box to a right-side pill "api.anthropic.com" (svg-path-draw); a second dim line toward "example.com" stops short with an orange "×".
Scene 3 (4.5–6.6s): on "lo hace cumplir el sistema operativo" (≈4.6s) the box border hardens from dashed to a solid cream 2px line and a mono label sets on it: "Seatbelt · bubblewrap"; outside the box, "~/.ssh" appears struck through in orange with "blocked: read" (callback to frame 1).
Scene 4 (6.6–9.7s): on "si no puede, pinux no arranca tu agente" (≈6.6–8.5s) a mono line types under the diagram: "sin límite garantizado → no arranca"; hold.

narrativeRole: Resolves the hook's second pain with the universe boundary and its fail-closed rule.
keyMessage: El agente solo ve su carpeta y su proveedor, y lo garantiza el sistema operativo.

## Frame 8 — Everything plugs in

- scene: The three jobs collapse back into the core; one line resolves: un núcleo pequeño, todo lo demás se enchufa; the pinux wordmark lands
- voiceover: "Un núcleo pequeño. Todo lo demás se enchufa. Esto es pinux."
- duration: 7.000s
- transition_in: crossfade
- status: animated
- src: compositions/frames/08-everything-plugs-in.html
- type: branding
- persuasion: Distillation + callback (the ring from frame 2)
- beat: clarity + satisfaction
- blueprint: logo-assemble-lockup (Adapt)
- focal: the pinux wordmark inside the orange ring
- roles: orange ring (callback to frame 2) = motif · line "un núcleo pequeño. todo lo demás se enchufa." = foreground · "pinux" wordmark display = payoff · mono "código abierto · MIT" = supporting

Adapt: the ring from frame 2 returns and the lockup assembles inside it; no URL (the package is not published yet).
Scene 1 (0.0–1.1s): on "un núcleo pequeño" the orange ring self-draws centered (~45% of frame height) around a small box.
Scene 2 (1.1–2.4s): on "todo lo demás se enchufa" (≈1.1–1.8s) three small satellites (accounts · session · universe) dock onto the ring.
Scene 3 (2.4–6.0s): on "esto es pinux" (≈2.9s) the box morphs into the "pinux" wordmark in display (scale-swap), the line "un núcleo pequeño. todo lo demás se enchufa." sits under it in lead, mono "código abierto · MIT" below; held still ~2.5s — the final frame.

narrativeRole: Distills the whole video into one line and the name.
keyMessage: pinux = un núcleo pequeño al que se enchufa todo.
