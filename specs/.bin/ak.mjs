#!/usr/bin/env node
// ak — CLI de Agent Kanban para agentes de codigo. Generado por Agent Kanban 0.1.0.
// NO LO EDITES: la app lo reescribe cada vez que abre este repo. Solo usa `fetch` (Node >= 18), cero dependencias.
//
//   node specs/.bin/ak.mjs help
//
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHIM_VERSION = '0.1.0';
const DEFAULT_PORT = 4319;
const BASE = `http://127.0.0.1:${process.env.AGENT_KANBAN_PORT || DEFAULT_PORT}`;
const COLUMNS = ['pending', 'in-progress', 'revision', 'done'];
const SPEC_STATUSES = ['pending', 'in-planning', 'planned', 'suspended', 'canceled', 'completed'];
// Los topes de una skill propuesta (los mismos que valida la app): se comprueban aqui para dar un error claro antes de enviar.
// Los textos de los veredictos, fuera de las plantillas de cadena (dos llaves seguidas se confundirían con un marcador de la plantilla del shim).
const CRITERION_VERDICT = { better: 'mejora', worse: 'empeora', 'no-clear-change': 'sin cambio claro', inconclusive: 'no concluyente', insufficient: 'pocos casos', 'not-comparable': 'no comparable' };
const GATE_VERDICT = { regression: 'GETS WORSE', 'no-regression': 'no regression', inconclusive: 'inconclusive', 'not-comparable': 'not comparable' };
const MAX_SKILL_BYTES = 2 * 1024 * 1024;
const MAX_SKILL_FILES = 200;

const HELP = `ak ${SHIM_VERSION} — Agent Kanban

  ak specs                                      list the specs of this repo
  ak order                                      the specs in IMPLEMENTATION ORDER (the human sets it by dragging; #1 goes first)
  ak order <spec> <position>                    move a spec to that place (1 = first). Only when the human asks or approves it
  ak spec <spec>                                a spec: status, plans, docs, paths
  ak plan <spec> <plan>                         a plan: its fases by column, paths
  ak fase <spec> <plan> <fase>                  a fase: column, progress, items waiting on the human, path
  ak human                                      the fases with open "Human in the loop" items (what waits on the human)
  ak path <spec> [<plan> [<fase>]]              just the absolute path (cat "$(ak path a b c)")
  ak spec-video <spec>                          the SUMMARY VIDEO of a spec, READ ONLY: the app turns the whole spec into one video (at most 30% of its
                                                text, with more detail on the CRITICAL blocks) when the HUMAN asks for it (it takes minutes of Claude and of
                                                their machine). State, blocks (title, critical or not and why, README lines, second), the MP4, the
                                                blocks the human classified as critical even before there is a video (give them the most care), and
                                                the human's NOTES written while watching (video-notes.json: READ them when you plan or change the
                                                spec, they say what matters to the human). You cannot generate it and must not ask the human to spend on it

  ak issues                                      list project bugs
  ak issue <id>                                  read a bug and its history
  ak new issue "Title" "Description"              report a bug (does not investigate)
  ak issue-comment <id> "Text"                    add a comment

  ak report-bug "Title" --steps "…" --expected "…" --actual "…" [--body "…"] [--priority low|medium|high|critical]
                                                report a failure of THIS TOOL (ak, the API, the board, the templates, the app) to the
                                                Agent Kanban repo's tracker, from any repo. Only tool failures, NOT bugs in the code
                                                of this repo: those are \`ak new issue\`. Search first with \`ak report-bug-issues\`
  ak report-bug-issues                          the open and closed issues of the Agent Kanban repo (look for a duplicate first)
  ak report-bug-comment <id> "Text"             comment on an existing tool issue instead of reporting it twice
  ak restart-app --reason "…"                   restart Agent Kanban to load a change to ITS OWN code (src/main): the agents, you included, keep
                                                working in the agent host and nobody is paused; it waits until the app is back. Only for this repo

  ak browser                                    how to drive the browser the human opens next to your chat (the \`mcp__browser__*\` tools): they can have SEVERAL
                                                tabs open at once; \`tabs\` lists them and every tool takes \`tab\`. Only explains: there is no API for it

  ak demos                                      the guided demos of this repo (the e2e screenshots in order, with a phrase and a mark per frame that
                                                "Prueba manual" plays): id, title, frames, the e2e they come from and the absolute path of the script.
                                                Link one to a step of QA.md with \`**Demo:** <id>\` only if it shows that step's flow; never invent ids
  ak video-tools                                the tools the reels need (explainroo, yt-dlp, FFmpeg, Chrome) and the video studio engine (HyperFrames):
                                                installed, missing or outdated, with their versions. The human installs them from the Marketing tab; you only read
  ak studio                                     the pieces of the video studio (Marketing > Piezas de vídeo): stage, status, spent, folder
  ak studio piece [<piece>]                     one piece: stage and the absolute paths of its files (BRIEF.md, plan.json, composition...). READ them yourself
  ak studio estimate [--kind video|fija|presentacion|retoque] [--format <f>] [--seconds <n>] [--mode persona|jurado]
                                                what each STAGE of a piece will cost BEFORE you launch it: the boss' range per stage (measured for video, a starting
                                                range for the rest, marked) and, in jurado mode, what the jury adds in each stage it judges. Read-only
  ak studio jury                                can the jurado mode be chosen now (the jury calibrated, the render isolated)? and if not, why. Read-only
  ak studio check [<piece>] [--only marca,tipografias,contraste,video-gate,composicion,archivos,contrato,audio,analisis,pantallas,afirmaciones,formatos,legibilidad,graficos,lectura,zona-segura,tapado,editable] [--file <path>]
                [--expect <file>:<W>x<H>[@<seconds>]]... [--expect-duration <s>]
                                                the deterministic checks of a piece (the same the app runs before each approval stop): exit 0 = pass,
                                                1 = findings to fix, 2 = COULD NOT CHECK (never a pass). Inside the studio session the piece is implicit
  ak studio render [--dir film] [--quality draft|delivery] [--out renders/x.mp4] [--workers 1-8]
  ak studio snapshot [--dir film] --at 1,5,12 [--out snapshots]
                                                render a composition of the piece to MP4 / grab PNG frames of it (open them with Read). The APP does it, ISOLATED
                                                (no internet, no reading anything outside the piece): never run hyperframes or ffmpeg on a composition yourself.
                                                Only inside the studio session of a piece
  ak studio app                                 can the studio start the repo's app to show REAL screens? (state: concedido | pregunta | cambio | negado | sin-comando), the command and
                                                whether it is running now. Only the human grants the permission, from the piece page; you never start the app yourself
  ak studio capture <route> [--name tablero] [--accion "click:Nuevo" --accion "type:Buscar=hola"]... [--viewport 1440x900]
                                                a REAL screenshot of the repo's app (it starts without a window if the human allowed it, and stops by itself): opens the page of the
                                                route, does the actions like a person (click:<text or CSS>, type:<field>=<text>, press:<key>, wait:<ms>, scroll:<px>, goto:<route>) and
                                                saves capturas/<name>.png. It passes the disclosure gate BEFORE you can use it: if it shows something the policy does not let tell, it is
                                                NOT delivered and you get the reason. Use ONLY these screens for the product: never draw one
  ak studio record <route> [--name recorrido] [--accion ...]... [--seconds 25]
                                                the same, as a short MP4 walkthrough (capturas/<name>.mp4, 3 to 45 s); its frames pass the gate
  ak estilo referencias                         the images the person saved as their TASTE (global + this repo): id, layer, favorite (★), «no» (an anti-reference you must not follow), tags, why,
                                                the ficha (what is seen, resources, type, color, composition) and the ABSOLUTE path of each image: open them with Read. Read-only: only the person adds or marks them
  ak estilo direcciones                         the art directions the person saved (and the 20 of the catalog): key, name, logic, default for this repo, whether the roulette may draw it, palette and fonts. Read-only
  ak estilo senales                             what the person and the world said about each piece (corrections, choices, first-time acceptances, references, votes, results) and the bank examples («gusta»/«no-gusta»). Read-only: only the app writes signals
  ak estilo videos                              the video references the person saved (Pinterest, Instagram, TikTok, YouTube): id, ★ / «no» marks, tags, why, rhythm and the ABSOLUTE path of each ficha (read it with Read: it has a «Movimiento y recursos de interfaz» section). Read-only
  ak editable <piece> [report|review]           the EDITABLE document of a delivered fixed piece (the person turned it into layers): the layers by step (native / approximate / cut-out / code), the SSIM against the HTML, its absolute path and the gates (overlaps, outside the sheet, tiny letters)
  ak editable <piece> apply '<json>'            change it with steps «all or none»: {"update":"id","set":{"x":12}}, {"add":{…},"above":"id"}, {"remove":"id"}, {"reorder":"id","to":"front"}. What the person touched by hand or locked is NOT changed: put a layer above it
  ak editable <piece> snapshot [--slide lamina-1]   a PNG of the saved document: open it with Read and look before the next step
  ak estilo gusto                               what the app has learned of the person's taste: the profile THEY approved, their votes, how well the critic agrees with them and the last looks used in this repo. Read-only
  ak studio imagen --tipo foto|ilustracion|3d|recorte|textura|surreal|collage --prompt "<what to draw>" [--fondo transparente|opaco] [--ref recursos/x.png]... [--nombre n] [--formato 4:5|1:1|9:16] [--calidad low|medium|high]
                                                the APP generates the image (the image key never reaches you), saves it in recursos/ of the piece and in the brand gallery, and adds its estimated
                                                cost to the stage spend. recorte/3d/ilustracion/collage come with a TRANSPARENT background by default; --ref repeats (style references from this piece).
                                                Up to 12 per piece: reuse what is there. Only inside the studio session
  ak studio recursos [<piece>]                  what the piece already generated (kind, size, transparency, cost, prompt) with absolute paths. READ the images yourself
  ak studio captures                            what is in capturas/ and where each file comes from (route, actions, gate), with absolute paths. READ the images yourself
  ak studio voz                                 the voice of the video: the APP reads film/voz.json ({"version":1,"language":"es","scenes":[{"id":"<scene>","text":"..."}]}),
                                                narrates each scene with the voice the person chose (free by default) into film/voz/<scene>.wav and writes film/transcript.json
                                                (every word with its time in the video). Unchanged scenes are reused. Never call a voice provider yourself. Only inside the studio session
  ak studio pdf --files entrega/a/01.png,entrega/a/02.png --out entrega/a/carrusel.pdf
                                                a PDF with one page per image (same size for all): the carousel of LinkedIn or a deck. The APP builds it. Only inside the studio session
  ak studio helper <role> "<task>" [--writes film/escena-3.html,sonido/]
                                                (the boss, in production) ask the APP for a background helper with a role (copy, direccion-de-arte, movimiento,
                                                sonido, comprobacion) and its task: it works on this piece in parallel, writes ONLY in ayudantes/<id>/ or in what
                                                --writes names (a folder ends in /), and the app wakes you with its report when it ends, fails or hangs. 409 = no slot,
                                                no budget or a zone another helper has: do it yourself. A helper cannot launch helpers
  ak studio helpers                             how your helpers are doing (status, role, zone, spent)
  ak campaign                                   the marketing campaigns (Marketing > Campañas): status, approval of the brief, pieces, spent of the cap
  ak campaign <campaign>                        one campaign: status and the absolute paths of CAMPANA.md (the brief: YOU write it, with a «## Ficha» json block),
                                                campana.json (the app's) and PIEZAS.json (the pieces you propose once the person approved the brief)
  ak campaign board <campaign>                  the state and cost of every piece of the campaign and of the campaign itself (stage, status, who is next, spent)
                                                You never approve a brief or a piece: the person does it in the app
  ak startup                                    the startup profile of this repo (startup/): the state of each section of the
                                                marketing plan, key claims by certainty, Company, problems, absolute paths. READ
                                                the files; only the human creates the profile (from the repo's information page)
  ak gallery [search "<words>"] [--tag t]       the brand gallery of this repo (startup/marca/galeria/): each image with the path to put in a post's
                                                \`image\`, its tags and its description. Search by words (tags, description, name) and/or one
                                                exact --tag; best matches first. Look here BEFORE generating an image: reuse one that fits
  ak startup check                              read-only check of the brand files: every colour pair of each tokens.json with its
                                                computed WCAG 2.2 contrast and whether it reaches the minimum, and the problems of the
                                                brand files. Exits with an error if a pair fails or a file has a problem (the advisor
                                                runs it before it calls a brand proposal done)
  ak marketing                                  the Instagram posts of this repo (startup/marketing/posts/): id, format, variants, absolute paths.
                                                You write each post's post.json yourself; the human creates the post from the Marketing tab
  ak marketing new "Title" [--format post|carrusel] [--aspect 4:5|1:1]
                                                create an Instagram post (an empty post.json) and print its id and path; then you write its post.json
  ak marketing editor <post> get [--slide n]
                                                see the design the human has open in the editor of that post (per slide: background and elements
                                                with id, position, colours, text). Needs the editor open (the human opens "Editar" on a variant)
  ak marketing editor <post> snapshot [--slide n]
                                                render the slide the editor shows RIGHT NOW to a PNG (1080 px) and print its path: open it with
                                                Read to SEE the result (does the text cover a face? is there contrast?) after every change you make
  ak marketing editor <post> apply '<json>'     change that design live: {"slide":1,"steps":[{"update":"headline","set":{"color":"#FFF"}},...]}.
                                                All steps or none; the answer says what failed. Use "-" to read the JSON from stdin
  ak marketing reels                            the reels of this repo (startup/marketing/reels/): id, title, scenes, absolute paths of reel.json,
                                                script.md, scenes.js, video.json and the folder of the scene images (an explainroo reel) or the
                                                montaje.json (an [editable] reel). An explainroo reel is an explainroo project
  ak marketing reel new                         does NOT create reels any more: a new video is made by the STUDIO (the person asks for it in Marketing > Crear > Vídeo; \`ak studio\` lists the
                                                pieces). Here you only read and retouch the reels that already exist
  ak marketing reel montaje <reel> get [--clip id] [--scene id] [--at s]
                                                an EDITABLE reel's montaje: tracks in paint order (the first is on top), scenes, clips with ids, times
                                                and properties, keyframes, and problems if the file does not read. --clip: one clip in full; --scene: a scene and
                                                its clips; --at: what is on screen at that second. Never edit montaje.json by hand: use apply
  ak marketing reel montaje <reel> apply '<json>'
                                                change it: {"steps":[{"move":"titulo","start":2},{"keyframe":"titulo","prop":"y","t":0,"value":20}]}. All steps or
                                                none; an error names the step and says what exists. It respects what the human locked. Use "-" to read the JSON
                                                from stdin (a big JSON does not fit a command line). Steps: add, update, remove, duplicate, move, trim, split,
                                                keyframe, unkeyframe, track, scene, marker, background, voice, transition, animate, mask, color, speed, textAnim, parent, three, light, expression, camera, depthSort, reverse, freeze, audio, captions, merge, anchor (docs/DATA.md > "Los reels editables").
                                                TRANSITION at a CUT (one clip ends where the next of its track starts) or between two adjacent scenes, centered on the cut:
                                                {"transition":{"clip":"dos","preset":"fundido","duration":0.4}}, {"transition":{"scene":"cierre","preset":"empujar-arriba"}}, "preset":null removes.
                                                fundido negro blanco empujar-{izquierda,derecha,arriba,abajo} deslizar-* barrido-* iris zoom desenfoque giro destello
                                                ANIMATE a visual clip with a ready-made animation that ADDS to its keyframes: {"animate":"titulo","in":{"preset":"subir","duration":0.7},
                                                "out":{"preset":"desaparecer"},"loop":{"preset":"respirar","period":2}}; null removes one. In: aparecer subir bajar izquierda derecha
                                                zoom rebote caer desenfoque girar escribir palabras. Out: desaparecer arriba abajo izquierda derecha zoom encoger caer desenfoque
                                                girar. Loop: respirar flotar balanceo latido parpadeo giro
                                                MASK a visual clip (element or video), like CapCut: {"mask":"foto","set":{"shape":"circulo","w":60,"h":60,"feather":10,"invert":false}}; set null removes it.
                                                Shapes: lineal espejo circulo rectangulo corazon estrella. x y w h are % of the CLIP box (centre x y), rotation in degrees, radius (rectangulo), feather 0-100.
                                                Animate it with keyframes of mask.x mask.y mask.w mask.h mask.rotation mask.radius mask.feather (an iris that opens: mask.w from 0 to 100)
                                                COLOR a visual clip (or the WHOLE reel with "all"): {"color":"foto","blend":"overlay","adjust":{"contrast":30,"temperature":20},"filter":{"preset":"calido","intensity":80}};
                                                null removes each. Blend: normal multiply screen overlay darken lighten color-dodge color-burn hard-light soft-light difference exclusion hue saturation color luminosity.
                                                Adjust (-100..100, 0 = none): brightness contrast saturation exposure temperature tint vignette sharpen. Filters: natural calido frio vivo suave cine retro bn contraste noche marca.
                                                Animate with keyframes of adjust.<field> or filter.intensity (one clip; the colour of the whole reel is static)
                                                SPEED of a video or audio clip: {"speed":"clip","rate":0.5} (0.1 to 10), {"speed":"clip","curve":"montaje"} (montaje heroe bala cortes entrar salir),
                                                {"speed":"clip","points":[{"x":0,"y":1},{"x":1,"y":3}]} (x 0..1 of the clip, y the speed), {"speed":"clip","off":true}; "keepPitch":false changes the
                                                pitch too. The clip duration is recomputed so it keeps using the same part of the file (0.5x lasts twice as long). Voice phrases do not change speed.
                                                REVERSE: {"reverse":"clip"} (or "on":false)
                                                3D LAYER of an element or video clip: {"three":"logo","rotY":30,"rotX":0,"z":10,"anchorZ":0,"backface":"visible"} (degrees; z in % of the width, POSITIVE = FARTHER like After Effects;
                                                the Z rotation is the clip's "rotation"); {"three":"logo","off":true} removes it. Animate with keyframes three.rotX|rotY|z|anchorZ. Layers are painted in TRACK order (so filters and blends
                                                keep working); {"depthSort":true} orders the 3D layers far to near instead. CAMERA of the reel (it only moves the 3D layers): {"camera":{"set":{"zoom":1500,"x":0,"y":0,"z":0,
                                                "poiX":0,"poiY":0,"poiZ":0,"roll":0}}} (zoom = focal distance in px; x y = position and z = how much it comes CLOSER, in % of the width; poi = the point it looks at; roll in degrees),
                                                {"camera":{"preset":"acercarse","at":10,"duration":3}} (presets acercarse orbitar recorrido temblor), {"camera":{"keyframe":{"prop":"z","t":12,"value":20}}} (ABSOLUTE
                                                reel time), {"camera":{"unkeyframe":{"prop":"z","t":12}}} and {"camera":null}. The camera never touches a layer that is not 3D
                                                SIMULATED LIGHTS (up to 8; they only light 3D layers, and it is a simulation: per-channel brightness, a soft highlight and a simple drop shadow, not real ray tracing):
                                                {"light":{"add":{"id":"sol","type":"direccional","color":"acento","intensity":1,"dirX":-0.5,"dirY":-0.5,"dirZ":-1}}} (types ambiente, puntual with x y z in % of the width
                                                and "falloff", direccional with dirX dirY dirZ = where the light GOES; "castShadows", "shadowDarkness", "shadowSoftness"), {"light":{"update":{"id":"sol","set":{"intensity":1.4}}}},
                                                {"light":{"remove":"sol"}}, {"light":{"keyframe":{"id":"sol","prop":"intensity","t":3,"value":1.4}}} (ABSOLUTE reel time; props intensity x y z dirX dirY dirZ falloff) and
                                                {"light":{"unkeyframe":{"id":"sol","prop":"intensity","t":3}}}. Material of a 3D layer: {"three":"logo","accepts":true,"casts":true,"shininess":0.5}
                                                EXPRESSIONS (like After Effects; a numeric property of an element, video or null clip gets a JavaScript snippet evaluated in an isolated sandbox AFTER its keyframes): {"expression":"icono",
                                                "prop":"x","code":"wiggle(2, 5)"} (prop is written like the keyframe paths: "x" on the root element or "<element>/<field>"), {"expression":"icono","prop":"x","code":null} removes it and
                                                {"expression":"icono","prop":"x","enabled":false} turns it off without deleting it. The value of the code is its LAST statement and must be a number. You get time (reel seconds), value (with
                                                keyframes) and index, and: wiggle(freq, amp, octaves?, seed?), loopOut("cycle"|"pingpong"|"offset"|"continue", n?) and loopIn(...) over the property's keyframes, valueAtTime(t), linear/ease(t, tMin, tMax, v1, v2),
                                                clamp(v, min, max), random(seed), clip("name or id").prop("x") (another layer, in the same instant) and thisClip.prop("x"). There is no window, network, files, Date or Math.random (use random(seed));
                                                the same instant always gives the same value. An expression that fails or takes more than 5 ms leaves the property at its keyframed value and the review warns about it. Max 4000 characters, 20 per clip
                                                PARENT (like After Effects): {"parent":"icono","to":"nulo","at":2} links a visual clip to another clip or to a NULL OBJECT (a clip of type "null" with a box and nothing to paint:
                                                {"add":{"type":"null","id":"nulo","track":"<visual track>","start":0,"duration":20,"x":45,"y":45,"w":10,"h":10}}); it inherits the parent's position, scale and rotation
                                                (not opacity or effects). The parent's transform is the one that takes its STORED box to its animated one (centre = anchor), so animate the null (keyframes rotation, x, y, w) and
                                                the children move with it. keep (default true) makes the child NOT jump: its stored values are recomputed to stay where it looks at "at" (the playhead; default the clip start).
                                                "to":null unlinks. No cycles, at most 6 levels. A removed parent leaves its children free
                                                TEXT ANIMATORS (like After Effects) on a clip with text: {"textAnim":"titulo","preset":"subir-palabras","duration":1,"delay":0} (presets: maquina letra subir-palabras
                                                cascada ola nitido resaltar espaciado rebote) or your own: {"textAnim":"titulo","set":[{"id":"a","by":"palabra","range":{"start":0,"end":40,"offset":-40,"shape":"rampa",
                                                "order":"normal","seed":1},"props":{"opacity":0,"y":0.6}}]}; "set":null removes them. by: letra palabra linea. shapes: cuadrado rampa triangulo suave.
                                                order: normal centro aleatorio. props: opacity x y (em) scale rotate blur (em) color (brand name) tracking (em). The range picks the parts [start+offset,
                                                end+offset] % of the text and each part gets the props in proportion to its influence. Animate with keyframes of textAnim.<id>.offset|start|end|<prop>
                                                DUCKING (the music goes down under the voice): {"audio":{"ducking":{"enabled":true,"amount":-12,"attack":0.15,"release":0.4}}}
                                                CAPTIONS from the bought voice (word highlighted as it sounds): {"captions":{"generate":{"preset":"clasico","mode":"bloques"}}} (presets clasico, pastilla,
                                                karaoke, grande, marca; modes palabra, bloques, frase), {"captions":{"style":{"y":60,"highlight":"acento"}}}; "merge" joins a subtitle with the next one
                                                ANCHOR a clip (or a keyframe) to a word of the voice or to a marker so it follows when the voice changes:
                                                {"anchor":"titulo","to":{"word":{"phrase":"voz-1","word":3,"edge":"start"},"offset":0.1}}, {"anchor":"titulo","to":{"marker":"golpe"}},
                                                {"anchor":"titulo","prop":"opacity","t":0,"to":…} for a keyframe, "to":null to release it. Moving an anchored clip by hand releases it
  ak marketing reel montaje <reel> undo         take back your OWN last step (not what the human changed after it)
  ak marketing reel montaje <reel> media        the files the person UPLOADED to this reel (images, videos, audio): kind, path (use it as the "path" of an image element, of a video clip's
                                                "media.path" or of an audio clip's "audio.path" with "source":"subido"), duration, size, original name, if it is missing from disk and the clips that use it
  ak marketing reel plantillas [--kind texto|animacion|subtitulos|escena]
                                                the BRAND TEMPLATES of this repo (startup/marca/plantillas/): id, kind, name and, for a scene, its slots (the text and
                                                image holes). They do not need approval: they are for use. They are the human's own library: apply them, do not invent them
  ak marketing reel plantilla <reel> guardar --kind <k> --name "…" (--clip <id> | --scene <id>)
                                                save a text style / animation (--clip), the captions style (no clip) or a whole scene (--scene) of this reel as a template.
                                                A scene keeps its element clips with relative times and COPIES its images next to the brand
  ak marketing reel plantilla <reel> aplicar <id> [--clip <id>] [--at <s>] [--fill '{"slot":"text or image path"}']
                                                apply it: a text style or animation to --clip, the captions style to the whole reel, or a scene at --at (default 0; if that
                                                lands on another scene it goes right after it) filling its slots. ONE history step
  ak marketing reel montaje <reel> freeze <clip> --at <s> [--duration 3]
                                                FREEZE the frame a video clip shows at that second: the clip is split, a still image of --duration seconds is inserted
                                                and what follows on that track moves later (one history step). Only video clips
  ak marketing reel montaje <reel> snapshot --at <s> [--size 540]
                                                paint that second EXACTLY as the editor and the export show it and print the PNG path (open it with Read)
  ak marketing reel montaje <reel> revisar [--json]
                                                the automatic REVIEW: warnings with their second, clip and scene (text outside the Instagram safe zone or the canvas,
                                                overlaps, too little time to read, stretches of 2 s with no change, empty gaps, missing media, low contrast) and
                                                what to do about each. Run it and fix what it says BEFORE calling a reel finished
  ak marketing reel montaje <reel> sheet [--scene id | --from s --to s] [--every 0.5]
                                                ONE image with up to 24 small frames of a scene or a stretch (left to right, top to bottom; the seconds of
                                                each cell are printed): the rhythm of a scene at a glance. Open it with Read
  ak marketing reel montaje <reel> tira --from s --to s [--fps 8]
                                                a DENSE strip (up to 48 frames, at most a 10 s stretch) with the second WRITTEN on every cell: watch a whole animation
                                                (an entrance, a transition) frame by frame. Open it with Read
  ak marketing reel montaje <reel> estela --from s --to s [--fps 15]
                                                ONE image with every frame of the stretch superimposed: you SEE the path of whatever moves and the SPACING of its positions
                                                (far apart and then close = easing; evenly spaced = linear). Open it with Read
  ak marketing reel montaje <reel> ritmo [--json]
                                                the RHYTHM of the whole reel as a table (one row per 0.5 s: visual change 0-100, words on screen WITHOUT the subtitles, subtitle,
                                                voice, sound effect, music level after ducking) and a summary (mean time between visual changes, still stretches over 1.5 s,
                                                cuts per 10 s, words on screen, seconds of voice with nothing to see, what reads WITHOUT sound in the first 3 s). Thresholds are provisional
  ak marketing reel montaje <reel> oir [--json]
                                                HEAR the audio of the reel with MEASURES (it does not listen to emotion): per voice phrase its level, brightness, words per second and the pause
                                                to the next; loudness (LUFS) and what the export does to reach -14; voice minus music while the voice speaks and the REAL ducking depth;
                                                warnings with their second ("starts louder than the rest", "flat voice", "music covers the voice", "pauses too short", "speech too fast or slow")
                                                and an image of the energy (voice above, music below). Thresholds are provisional
  ak marketing reel montaje <reel> oficio [--json]
                                                is it COMPOSED, not just readable? visual weight per zone (does the lower half stay EMPTY?), size hierarchy (is there a clear focus or one single
                                                letter size?), the real palette per shot (how many different palettes), subtitles that REPEAT the big text, and words on screen at once.
                                                Prints the numbers and the SUGGESTIONS (vacio, jerarquia, paleta, duplicado, densidad; never blockers). revisar also shows the three
                                                that need no pixels (jerarquia, duplicado, densidad). Thresholds are provisional
  ak marketing reel montaje <reel> juzgar [--cancel]
                                                start the JURY: five independent reviewers (viewer, art, editing, strategy, sound) with a CLEAN context that see ONLY the result and the brief, and
                                                score every criterion 0-10 with proof (second and clip). It takes minutes and returns at once: then run veredicto --wait. You can not skip it or
                                                edit its verdict. Before delivering a reel run it; if it does not pass, REFINE (if the notes go up) or PIVOT (if they do not). At most 6 judgments per reel
  ak marketing reel montaje <reel> veredicto [--wait] [--json]
                                                the last verdict of the jury: pass or not, a note per reviewer and criterion, and the worst defects with their second and the fix. It says
                                                STALE if the montaje changed after it was judged. --wait waits (up to 8 minutes) for a running judgment; if it times out, run it again
  ak marketing reel montaje <reel> comparar --a s --b s
                                                two instants side by side and, next to them, their DIFFERENCE (what changed is bright, what did not is black). Open it with Read
  ak marketing reel voz <reel> voices           the ElevenLabs voices the key can use (a restricted key lists only the premade ones)
  ak marketing reel voz <reel> comprar [--clip id] [--json]
                                                BUY the voice of the phrases still pending (a phrase you added or whose text you changed with the "voice" steps):
                                                waits for it and prints the characters spent. Only what is pending is bought; the same text with the same voice
                                                is never paid twice. Without the ElevenLabs key in the app it says so. Phrases are added and changed with
                                                montaje apply: {"voice":{"add":{"text":"…","after":"voz-1"}}}, {"voice":{"text":"voz-1","to":"…"}},
                                                {"voice":{"setVoice":{"id":"…","name":"…","why":"…"}}} (changing the voice re-buys EVERYTHING: say the cost first)
  ak marketing reel musica <reel> --gratis --estilo warm|upbeat|calm|tech [--seconds 40] [--start s]
                                                FREE music (synthesized on this machine, no cost) in the music track, trimmed to the reel with a 1.5 s fade out;
                                                replaces the music there was. ASK the human first which one they want (free or AI) before generating any
  ak marketing reel musica <reel> --ia --prompt "<describe the music>" [--seconds 40] [--start s]
                                                music made with AI to measure (ElevenLabs Eleven Music: spends the human's CREDITS, about 40 per second;
                                                say the cost first). A key without the music permission says so: offer the free one
  ak marketing reel imagen <reel> --prompt "<what to picture>" [--name <slug>] [--replace <clip>]
                                                GENERATE a 9:16 image with AI into the reel's medios/imagenes/ (and the brand gallery); prints its path. With --replace
                                                the image of that clip changes to the new one (one undo step). Spends the human's image API: only when asked
  ak marketing reel stock <reel> search "<words>" [--video] [--provider pixabay|pexels] [--page n]
                                                FREE stock photos (or --video clips) from Pixabay (or Pexels, only if the human already has a key), vertical ones first.
                                                Prints provider:id, size, author and page. Searches are cached for 24 h: do not repeat them in bulk. Without the key it
                                                says where the human saves it (Settings > Stock)
  ak marketing reel stock <reel> usar <provider>:<id> [--video] [--at <s>]
                                                download that result into the reel (medios/imagenes or medios/video) and put it at that second (a 4 s photo or a 5 s
                                                muted clip); its author is kept in reel-uso.json
  ak marketing reel sonido <reel> <name> --at <s>
                                                a sound effect (free: pop, click, whoosh, swipe, tick, type, ding, chime, thud, scribble, chalk, rise, sparkle,
                                                blip, error) at that second; if another effect is playing it goes to another track
  ak marketing reel sonidos                     the sound effects there are
  ak marketing reel run <reel> <command> [--no-wait] [-- <explainroo flags>]
                                                run an explainroo command on the reel IN THE APP'S QUEUE (one job at a time per repo, with the
                                                ElevenLabs key the app holds; you never see it): voice, check, still, sheet, render, verify, words,
                                                set, docs, sizes, icons, themes. Waits, prints the progress and the output, and exits with the job's
                                                code. Flags go after "--": ak marketing reel run my-reel render -- --draft --quality fast
  ak marketing reel image <reel> --scene <id> --prompt "…"
                                                generate the image of a scene (vertical, up to a minute) into assets/escenas/<id>.png; the previous
                                                one is kept; it also lands in the brand gallery
  ak marketing reel voices <reel>               the ElevenLabs voices of the account (id, name, labels) to choose from for the reel
  ak marketing reel export <reel>               whether the reel was exported (the human does it from the app: you never export) and the absolute paths of
                                                the MP4, the cover, the .srt and the post text, with the review warnings and whether it is out of date
  ak marketing reel <id>                        one reel: the absolute paths you read and write (never the text: read script.md)
  ak marketing referencias                      the reference reels the human added to the library of this repo (startup/marketing/referencias/): state, account,
                                                duration, metrics and the absolute paths of ficha.md, transcripcion.json, planos.json and the frames.
                                                The human adds links from the Marketing tab; you only READ them to get inspired (never copy a reel plane by plane)
  ak marketing referencia <id>                  one reference; READ its ficha.md first, then the transcript, the shots and the frames you need
  ak marketing image <post> --prompt "…" [--name a-1]
                                                generate an image for that post with the image model (takes up to a minute) and save it as
                                                <name>.png in the post's folder (plus a copy in the brand gallery, to reuse);
                                                prints the path to put in the slide's "image"
  ak linkedin [list]                            the LinkedIn posts of this repo (startup/marketing/linkedin/): id, format (texto, imagenes or pdf),
                                                page size, text length, pages, PUBLISHED/SCHEDULED, absolute paths. A LinkedIn post is NOT an
                                                Instagram post: its own folder and its own post.json, which you write yourself
  ak linkedin new "Title" [--format texto|imagenes|pdf] [--aspect 4:5|1:1] [--brief "…"]
                                                create a LinkedIn post (default: texto, 4:5) and print the post.json to write: {"text", "documentTitle",
                                                "pages":[{"id":"p1","layout","kicker","headline","body","image","icon","alt"}]}. Limits: text 3007
                                                characters, imagenes 1-20 pages (each with its "alt"), pdf 1-300 pages and a documentTitle (200)
  ak linkedin show <post>                       one LinkedIn post: paths of post.json and diseno.json, format, text length, page ids, limits,
                                                whether it is published or scheduled (then it is locked: you never publish or schedule it)
  ak linkedin image <post> --prompt "…" [--name p1]
                                                generate an image for that LinkedIn post (takes up to a minute), save it as <name>.png in its folder
                                                (plus a copy in the brand gallery) and print the path to put in the page's "image"
  ak linkedin editor <post> get [--page p2]     see the design of the pages the human has open in the page editor (per page: id, background and
                                                elements with id, position, colours, text). Needs the editor open (the human presses "Abrir el editor")
  ak linkedin editor <post> snapshot [--page p2]
                                                render the page the editor shows RIGHT NOW to a PNG (1080 px) and print its path: open it with Read
                                                to SEE the result after every change you make
  ak linkedin editor <post> apply '<json>'      change that design live: {"page":"p2","steps":[{"update":"headline","set":{"color":"#FFF"}},...]}.
                                                All steps or none; the answer says what failed. Use "-" to read the JSON from stdin
  ak pitch editor get [--slide n]               see the design the human has open in the slide editor of the pitch (per slide: background and
                                                elements with id, position, colours, text). Needs the editor open ("Editar diapositivas")
  ak pitch editor snapshot [--slide n]          render the slide the editor shows RIGHT NOW to a PNG (1280 px) and print its path: open it with
                                                Read to SEE the result after every change you make
  ak pitch editor apply '<json>'                change that design live: {"slide":1,"steps":[{"update":"<id>","set":{"color":"#FFF"}},...]}.
                                                All steps or none; the answer says what failed. Use "-" to read the JSON from stdin
  ak icons search "<words>" [--category c] [--k 8]
                                                the best k icons of the lucide library (1857) for those words, in English
                                                ("trending up", "money", "calendar"): name, categories and tags. Use the NAME
                                                as {"type":"icon","name":"<name>"} in an editor ("add" step). Do not guess names
  ak icons categories                           the icon categories (id, title, how many): to narrow a search with --category
  ak requirements                               the ideas noted in this repo (the human converts them into specs)
  ak requirement <id>                           an idea: status, paths (the description is its README.md)
  ak new requirement "Title" ["description"]    note an idea that came up while you work (title is enough)

  ak finance                                    the accounting of this repo: currency, budget, types, totals and EVERY movement (date, kind, amount,
                                                concept, type, vendor, card, id). Read it BEFORE adding, to not register the same charge twice
  ak finance add <file|->                       register SEVERAL movements at once (a JSON array; "-" reads stdin): all or none. Use it for a bank
                                                statement or a screenshot of one. Each: {"kind":"expense","date":"2026-11-21","amount":10.2,"concept":"Cloudflare",
                                                "vendor":"Cloudflare","purchaseType":"Infraestructura","card":"1234","notes":""} or
                                                {"kind":"income","date":"2026-11-21","amount":500,"incomeType":"Inversión","concept":"","notes":""}.
                                                A type that does not exist yet is created. They are marked "IA" so the human reviews them
  ak new expense "Concept" --amount 10.20 [--date 2026-11-21] [--vendor v] [--type t] [--card 1234] [--notes n]
                                                register ONE expense (date defaults to today; --type is the purchase type)
  ak new income --amount 500 --type "Inversión" [--date 2026-11-21] [--concept c] [--notes n]
                                                register ONE income (--type is the income type)
  ak finance type "Name" [--income]             create a purchase type (or, with --income, an income type). Renaming or deleting types, editing or
                                                deleting movements and the budget are the human's call (in the app)

  ak databases                                  the databases in this repo's "Bases de datos" view (name, engine, host/db or file). Never their URL
  ak databases add <url|-> [--name "Production"]   add a database to the view so the human can browse its tables and rows (read-only, nothing is ever
                                                written to it). <url> is postgres://user:pass@host:5432/db, mysql://user:pass@host/db or
                                                sqlite:///absolute/path/file.db ("-" reads it from stdin). The app tests the connection first and keeps the URL
                                                encrypted; saying it twice does not duplicate it. Run it once per database
  ak databases add --env DATABASE_URL [--file .env]   the same, taking the URL from an environment variable of the repo (.env, .env.local,
                                                .env.development or the shell) so the password is never typed, printed or pasted. Use it when the human
                                                says "add the database" and the repo already has its URL there

  ak skills                                     the skills of this repo (.claude/skills/): name, description, paths
  ak skill <name>                               a skill: description, files, path of its SKILL.md
  ak new skill <folder> --reason "why" [--target <name>] [--spec s --plan p --fase f]
                                                propose the skill in <folder> (a SKILL.md + optional files). It does NOT
                                                install it: it waits PENDING in a review stack until the human approves it
  ak skill-proposals [<id>]                     your proposals: pending, approved or rejected (and why)

  ak memory [--tags a,b] [--group g]            the developer's own guidelines (global, any repo): paths of the guides that match
                                                the tags, split in avoids / developer-preferences. READ the files; it never prints their text
  ak new memory <file> --reason "why" --context "where it applies" [--target group/file.md] [--group g]
              [--spec s --plan p --fase f]      propose a guideline for the developer's memory: <file> is the WHOLE guide (a .md with
                                                frontmatter kind, summary, applies, tags). It does NOT enter the memory: it waits
                                                PENDING until the human approves it
  ak memory-proposals [<id>]                    your memory proposals: pending, approved or rejected (and why)

  ak new spec "Title" [--status <status>]       create a spec
  ak new plan <spec> "Title"                    create a plan
  ak new fase <spec> <plan> "Title" [--status <column>]
  ak status <spec> <status>                     change a spec status
  ak move <spec> <plan> <fase> <column> [index] move a fase (index = position in the column, 0 = first)
  ak task <spec> <plan> <fase> <index> <true|false>   tick or untick a task (a "- [ ]" of the fase file)
  ak say <spec> <user|agent> "text"             log a line of the spec conversation
  ak events [--limit N] [--since ISO]           recent events (who did what)

  ak ai agents [--since 7d]                     the agents of the app (the catalog of Agent Kanban): id, name, family, harness (hermetico|heredado), current version (↓ if it got worse than the previous one, n/30 while it has too few turns to compare), runs, success rate, cost eq. and p50 in the range
  ak ai agent-versions <id>                     the versions seen of one agent (v1, v2…): date, commit and which components changed against the previous one
  ak ai agent-learned <id> [--days 30]          the lessons and memories that went into the runs of one agent: id, what it is, since when, until when and in how many runs (they never change its version), plus the effect of the runs with it against the rest (guidance only, never a verdict)
  ak ai agents-diff [--base <ref>] [--fase <spec>/<plan>/<fase> | --plan <spec>/<plan>]   which agents change what the model sees (prompt, reminders, MCP tools, CLI args, output contract) between a base and your working tree, from the golden files of the deterministic contract; no model runs. Base: --base, or the commit that was HEAD when the fase went to in-progress, or (in a worktree of a run) the merge-base with ak/<plan>/integracion, or HEAD (only what is not committed). The only ai subcommand that runs git (git show of the base). With --fase or --plan it also tells ak which agents that fase or plan changed (what the board shows)
  ak ai agent-check <id> [--fase <spec>/<plan>/<fase> | --plan <spec>/<plan>] [--strict] [--launched-by user]   CHECK a critical agent against its baseline: prints the estimate, runs its suite (the command of .ak/ai/gates/agente--<id>.json, in the root of your working tree), waits up to 30 min and prints the verdict on one line, which the fase (or every fase of the plan that changed it) then shows. Never blocks: exit 0 (1 with --strict on a worse verdict). An expensive suite (onDemandOnly) is only run by the human (--launched-by user, from its Evals tab); an agent that is not critical has no suite
  ak ai agent-check <id> --route candidate [--strict]   check the model candidate of the agent's route with its suite (same as ak ai route check <id>)
  ak ai agent-check <id> --prompt <name>@<version> [--prompt …] | --label candidate [--fase …] [--strict]   measure a CANDIDATE prompt version with the suite of each critical agent that uses it, one after another; prints the estimate and each verdict. You NEVER move production, send traffic or roll back: only the person does, from the app
  ak ai agent <id>                              one agent: its card (purpose, family, harness, tools, default model, limits), the ABSOLUTE path of its agents/<id>.agent.ts and the last comparison of its current version with the previous one (once, at 30 turns; the guardrail of failures if it fires) and, for each context block with a budget, its median size over 7 days (OVER, cut), and over 30 days how its context grows in a session, how often it compacts and how much it reads from the cache
  ak ai traces [--name n] [--user u] [--session s] [--level ERROR] [--agent id] [--block id] [--env e] [--ak] [--since 1h] [--limit N] [--cursor c]
                                                the AI traces of this repo's app (what its SDK sent to ak), newest first:
                                                time, id, name, duration, steps, cost, user and session, with the start of
                                                the question. --since takes 30m, 1h, 2d or an ISO date
  ak ai metrics [--view observations|traces|scores] [--by model,task] [--measure cost:sum,latency:p95] [--since 24h] [--until ISO] [--granularity auto|minute|hour|day|week] [--env a,b] [--ak] [--order sum_cost:desc] [--limit N] [--query '<json>']
                                                the numbers of this repo's AI: one row per group, one column per measure
                                                (default measure count:count, default range the last 24 h; --ak includes the
                                                ak-* environments; --query takes a whole MetricsQuery as JSON; names of
                                                views, dimensions and measures: the error lists them when one is wrong)
  ak ai alerts                                  the cost, latency and quality alerts of this repo's app: each rule with its threshold, and the state of every instance
                                                (firing, ok, no data and why), when it was evaluated and the latest firings. Read only: the person edits them in IA › Resumen
  ak ai session <sessionId>                     one conversation of the app: its traces in order, each with its time, name, task, duration, cost,
                                                the start of the question and the ABSOLUTE path of its input and output (read it for the bodies)
  ak ai evaluator-templates                     the catalog of ready-made evaluators (key, method, calls, cost per run): no prompt text
  ak ai evaluators                              the evaluators of this repo: id, type, version in production, latest version
  ak ai evaluator <id>                          one evaluator: its versions with the ABSOLUTE path of each v<N>.json (read it for the definition)
  ak ai new evaluator --template <key> [--name <name>]   create an evaluator from a catalog template (v1, in production); a new version never goes to production by itself
  ak ai evaluator-test <id> <traceId> [--step <spanId>]   try an evaluator on one trace (one run, nothing is scored, counts in today's cap; 429 when the cap is reached)
  ak ai agreement --config <criterionId> [--judge <evaluatorId>[@<v>|@production|@all]] [--with person|agent[:<name>]]   how much a judge and the person (or an agent) agree on a criterion: kappa (yes/no, categories), weighted kappa (a scale) or Spearman rho (a number) with its 95 % interval and a word, the agreement, and the five worst disagreements with their ak ai trace. With fewer than 10 pairs it gives no number
  ak ai calibration <evaluatorId> [--reference person|<agentName>]   the calibration of a judge: its frozen set (a dataset: ak ai dataset calibracion-<id>), the annotations not frozen yet and how many expire within 7 days, the calibration queue and how much the judge in use agrees with the reference right now
  ak ai calibrate <evaluatorId> measure | compare <vA> <vB> | improve [--yes]   measure a judge against the frozen set (3 repetitions, as an experiment), compare two versions or build a candidate version with the person's corrections as examples. Without --yes it only prints the estimate and the cap; a candidate is never put in use. Optimizing is only for the person
  ak ai prompts                                 the prompts of this repo (the registry the app reads at run time): name, type, labels, latest version
  ak ai prompt <name>                           one prompt: its versions with the ABSOLUTE path of each v<N>.json and of its resolved text (read them with Read; ak never prints a prompt)
  ak ai new prompt <name> --file <draft.json> [--production]   create a prompt (v1) from a draft { type: text|chat, prompt, config } or a v<N>.json (its computed fields are ignored); --production only for v1 of a new prompt
  ak ai prompt-version <name> --file <draft.json> --message "text" [--label candidate]   a new version (never in production by itself: moving production is only for the person, in the app). The file may be a v<N>.json of another branch: it is re-created as the next version
  ak ai prompt-label <name> <label> <version>   move a label (candidate, staging...) to a version; production is refused (403): only the person moves it
  ak ai product-skills                          the skills of the agents of YOUR PRODUCT (not the .claude/skills of the agents that program this repo): name, latest version, labels
  ak ai product-skill <name>                    one product skill: its versions with the ABSOLUTE path of each v<N>/ folder (read the files with Read; ak never prints them)
  ak ai new product-skill <name> <folder> [--production]   create a product skill (v1) from a folder with SKILL.md (+ text files); binaries and more than 200 files / 1 MB are refused before sending
  ak ai product-skill-version <name> <folder> --message "text" [--label candidate]   a new version from a folder (never in production by itself)
  ak ai product-skill-label <name> <label> <version>   move a label; production is refused (403): only the person moves it
  ak ai prompt-metrics <name> [--since 7d]      one row per version of a prompt: generations, median latency, tokens and cost, how it was served (ak, last answer of ak, repo copy) and the mean of each score (steps of experiments excluded, ak-* environments hidden)
  ak ai product-skill-usage <name> [--since 7d]   per version of a product skill: generations that OFFERED it vs steps that LOADED it, and the loads per file
  ak ai agent-experiment <id> [--dataset suite-<id>|capacidad-<id>|<other>] [--items a,b] [--repetitions 3] [--evaluators a,b] [--budget 3] [--estimate] [--no-wait]   run an Agent Kanban agent over the cases of a dataset (only in the repo of Agent Kanban; the agents that act on the app go through the e2e harness): it prints the estimate in eq. $ and the cap first (3 $ eq. per run), then launches, waits and ends with one line with the run id and its summary. It forwards AK_EXPERIMENT_CONTEXT (a gate). --estimate only prints the estimate
  ak ai prompt-experiment <name> --versions 1,2 --dataset <id> --evaluators a,b [--models openai/gpt-5.4-mini] [--var hechos=file:docs/hechos.md] [--repetitions N] [--estimate]   try versions of a prompt on a dataset: one run per version x model (up to 4), the estimate and the cap first (0.50 US$ at most for an agent; --estimate only prints it). --var name=file:<repo path> | text:<text> | input:<path in item.input> | metadata:<path>; a variable with no --var is read from item.input.<name>. Then: ak ai compare <run> <run>
  ak ai routes                                  the model of each task of the product's AI: production, candidate and traffic per task; tasks the app asks for without a policy; tasks that are only traced. Absolute path of each policy file
  ak ai route <task>                            one task: its policy file (read it with Read), what the app declared, the gate and the 7-day calls and cost per model
  ak ai route adopt <task>                      create the policy with the model the app ALREADY uses (nothing changes for the app); the app must have asked ak for the task (ak.routing.route in its code)
  ak ai route propose <task> --provider <openai|anthropic|claude|codex> --model <m> [--effort low] [--max-output-tokens N] [--max-turns N] [--max-budget-usd N] [--timeout-min N] [--note "why"]   propose a candidate at 0 % traffic (it prices the model first: 422 without a price). You NEVER send traffic, promote or roll back: only the person does, from the app
  ak ai route withdraw <task>                   withdraw a candidate that has no traffic (403 if it has)
  ak ai route gate <task> --dataset <id> --command "<command of the repo>" [--baseline <id>] [--repetitions 3]   set the gate: the dataset and the command that measure a candidate against production (the person decides if it passes)
  ak ai route check <task> [--strict]           LAUNCHES the command of the task's gate (the only route subcommand that runs a process): checks the candidate against the dataset, with the real code of the app and the model of each variant; runs production too if there is no comparable baseline; waits for the judges and prints the verdict on one line (exit 0; with --strict, 1 on a regression). It spends tokens within the cap of each run
  ak ai route live <task>                       the live comparison of the candidate with real traffic: units per variant against the planned size, quality per criterion with its interval (INDICATIVE until the single analysis at the planned size), cost per turn, latency and failures. Provisional means: do not decide on quality yet (the gate with the dataset and the failure guardrail are what you can trust early)
  ak ai runtime-copy [--regenerate]             the state of the copy for production (.ak/ai/runtime.json) per section and, with --regenerate, rewrite it from the definitions (after a git merge: keep either side of the conflict and regenerate)
  ak ai notes [--all]                           the notes the person left for the agents (open ones; --all adds the resolved): id, target, author, age and the start of the text. Look at them before changing a prompt, a judge or a mode of the app
  ak ai note <id>                               one note: its whole text, the frozen start of the input and output, and the ak ai trace command if the trace still exists
  ak ai note-add <traceId>[:<spanId>] "text"    leave a note on a trace or a step (the person sees it in AI › Revisión › Notas)
  ak ai note-resolve <id> "what was done"       mark a note resolved, saying what you did (never delete it)
  ak ai score <traceId>[:<spanId>] --config <criterionId> --value <v> [--comment "why"]   score as an agent (source "agent", your AGENT_KANBAN_AGENT name; the criterion is required; scoring the same again replaces it). --session <id> instead of a trace scores a session
  ak ai queues                                  the review queues of this repo (the person's inbox of what to look at): name, pending and completed, criteria
  ak ai queue <id> [--status pending|completed] [--limit N]   one queue: its criteria, how it fills itself and one line per item (kind, object, where it came from, status, and the ak ai trace command to see it); an agent adds, only the person completes
  ak ai queue-add <id> <traceId>[:<spanId>]... [--root]   add traces or steps to a queue (no duplicates; --root turns a trace into its app root step)
  ak ai scores [--name n] [--source eval|sdk|annotation|agent] [--evaluator id] [--trace id] [--below N] [--above N] [--since ISO] [--limit N]   the scores of this repo, newest first (comment cut to 200 chars)
  ak ai executions [--evaluator <id>] [--status ERROR] [--limit N]   the executions of the evaluators, newest first: status, evaluator@version, origin, trace, cost and error
  ak ai rules                                   the evaluation rules of this repo (they are born OFF: only the person turns one on, seeing its cost): sampling, delay, evaluators
  ak ai datasets                                the datasets of this repo (test cases, versioned in git): id, system, version, active items, schema
  ak ai dataset <id>                            one dataset: its versions (who, what changed) and the ABSOLUTE path of the latest version's items (a JSONL: read it for the cases; ak never prints one)
  ak ai new dataset "Name" [--system rag|prompt|agent|workflow]   create an empty dataset
  ak ai dataset-add <id> <items.jsonl> [--message "text"]   a new version from a JSONL INSIDE the repo ({ id?, input, expectedOutput?, metadata? } per line; no id = one derived from the input, so adding it twice updates it)
  ak ai dataset-from-traces <id> <traceId>... [--mask all|none]   add the app step of these traces as items (the person's corrected output is the expected one); personal data found (emails, phones, DNI, IBAN, cards, IPs) is counted by kind and masked unless --mask none; names and addresses are NOT detected
  ak ai dataset-from-traces suite-<agent> <traceId> --as-case [--fixture <name>]   turn a REAL turn of an agent of ak (an ak-agents trace, e.g. one the person marked 👎) into a regression case of its suite (or capacidad-<agent>): input { message, route, fixture }, expected output { correction } from the person's corrected output, metadata source traza:<traceId>; the fixture is the most similar folder of .ak/ai/fixtures/<agent>/ unless --fixture; adding the same trace again updates its case. A case from a real trace needs no approval; never invent one
  ak ai experiments [--name <n>] [--dataset <id>] [--status s] [--limit N]   the experiment runs of this repo (what the app launched with the SDK), newest first: run, status, items, errors, spend
  ak ai experiment <runId>                      one run: status, counts, spend vs the cap, and the ABSOLUTE path of its items.jsonl (read it for each item)
  ak ai compare <baselineRunId|approved:<id>> <candidateRunId> [--decide-by mean|passAll|passAny]   compare two runs ITEM BY ITEM with the accepted rule (paired differences, 95 % interval, practical threshold): one line per criterion and the overall verdict; a criterion with repetitions also prints pass^k (cases that pass all k times) and pass@k (any of them) under its line; --decide-by passAll|passAny makes them decide the verdict instead of the mean; the per-item rows are in the file it prints
  ak ai gate <spec> <plan>                      the quality gate of AI of a plan (dataset + approved baseline + the command that launches its experiment) and its last verdicts; it only WARNS, it never blocks a fase
  ak ai gate set <spec> <plan> --dataset <id> --baseline <id> --command "<one line>" [--repetitions 3]   declare or change the gate of a plan (it is a file in git)
  ak ai gate run <spec> <plan> [--fase <fase>] [--strict]   RUNS the gate's command in the root of the working tree you are in (the worktree of a run tests THAT code; the only subcommand that launches a process), waits for the judges and prints the verdict on one line; exit 0 (with --strict, 1 on a regression)
  ak ai synthetic <datasetId> --from "<glob>" [--size 20]   GENERATE test cases for a RAG dataset from the Markdown of the repo (a glob, e.g. "docs/**/*.md"): fragments cut by headings, a question and a reference answer per case, a faithfulness critic, duplicates marked. It spends tokens INSIDE the cap (it prints the estimate and refuses if it does not fit); the cases wait as candidates (the ABSOLUTE path is printed) until the PERSON reviews and approves them in the app — a case never enters a dataset by itself
  ak ai baselines                               the approved baselines of this repo (.ak/ai/baselines/, approved only by the person in the app)
  ak ai projects                                the AI projects of this repo, one per app. Every ak ai command takes
                                                --project <key> for another one; without it, the first (the repo itself)
  ak ai models                                  the model providers connected in the app (OpenAI, Anthropic) and the models
                                                each key can use, with their price. Never a key
  ak ai trace <traceId>                         one trace as a tree: each step with its type, duration, tokens in→out, cost,
                                                level and the ABSOLUTE path of its full input and output (a JSONL: the line with
                                                its spanId). Read that file for the content: ak never prints a body
  ak register                                   register this repo in the app (if it is not yet)
  ak health                                     is the app up, which version

Memory: the developer keeps preferences ("preference") and things to avoid ("avoid") in guides outside any repo. Ask with the
technologies or topics of your task as tags (ak memory --tags nestjs,configs); no tags lists every group. The search tolerates plurals,
prefixes and the words of each summary. No match is not an error: the lists come back empty, with the tags that exist so you can retry. Each query is logged (when, tags, paths, agent) in ~/.agent-kanban/developer-memory-usage.jsonl.

Memory proposals: before proposing, run ak memory and read what matches: if a guideline already says it, improve THAT one with
--target group/file.md (send the whole file already modified) instead of proposing a copy. Only what is reusable beyond this one
task, with --reason (why it is worth remembering) and --context (where it applies). One proposal per fase; one that looks like an
existing guideline or proposal is rejected on the spot. Approving, editing and rejecting are the human's call, never yours.

Skills: <folder> must be named after the skill (name in SKILL.md frontmatter, a-z0-9-). Pass --target <name> to improve an
existing skill. Only one proposal per fase (--spec/--plan/--fase say which), and one that looks like an existing skill or
proposal is rejected on the spot. Approving, editing, rejecting and installing are the human's call, never yours.

Columns:        ${COLUMNS.join(', ')}
Spec statuses:  ${SPEC_STATUSES.join(', ')}

Prints absolute paths by default; --json prints the raw API response.
Port: AGENT_KANBAN_PORT (default ${DEFAULT_PORT}). Exit codes: 0 ok, 1 API/connection error, 2 usage error.
`;

class UsageError extends Error {}
class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function usage(message) {
  throw new UsageError(message);
}

// --- que repo es este: sube directorios hasta `specs/meta.json`, empezando por donde vive el shim ---

function findRepo() {
  // Primero donde vive ESTE shim (`<repo>/specs/.bin/ak.mjs`): es de ese repo, ande donde ande el cwd. Si lo copiaron
  // fuera de un repo, se sube desde el cwd.
  const starts = [resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), process.cwd()];
  for (const start of starts) {
    for (let dir = resolve(start); ; dir = dirname(dir)) {
      const meta = join(dir, 'specs', 'meta.json');
      if (existsSync(meta)) {
        let repoId;
        try {
          repoId = JSON.parse(readFileSync(meta, 'utf8')).repoId;
        } catch {
          throw new ApiError(0, `${meta} is not valid JSON. Do not repair it: tell the human.`);
        }
        if (typeof repoId !== 'string' || !repoId) throw new ApiError(0, `${meta} has no repoId. Open the repo in Agent Kanban so it can write it.`);
        return { root: dir, repoId };
      }
      if (dirname(dir) === dir) break;
    }
  }
  throw new ApiError(0, 'No specs/meta.json found in this directory or above. Is this a repo registered in Agent Kanban? (open it in the app, or run `ak register` from the repo root)');
}

// --- HTTP ---

// Mientras la app se reinicia (para cargar un cambio, spec del walkie), `ak` espera hasta 2 minutos antes de dar el error de siempre.
const RESTART_WAIT_MS = Number(process.env.AK_RESTART_WAIT_MS ?? 120000);
const UNREACHABLE = new Set(['ECONNREFUSED', 'ECONNRESET', 'UND_ERR_SOCKET']);
let toldWaiting = false;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The value of an environment variable of the repo: the shell first, then its .env files (or the one `--file` names). Never printed. */
function envValue(root, name, file) {
  if (!file && process.env[name]) return process.env[name];
  for (const candidate of file ? [file] : ['.env', '.env.local', '.env.development']) {
    let text;
    try {
      text = readFileSync(resolve(root, candidate), 'utf8');
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
      if (match?.[1] !== name) continue;
      const value = match[2];
      // Entre comillas: hasta la de cierre (lo que venga despues, un comentario, no es del valor). Sin comillas: hasta un « #».
      const quoted = /^(["'])(.*?)\1/.exec(value);
      return quoted ? quoted[2] : value.replace(/\s+#.*$/, '');
    }
  }
  return undefined;
}

/** Los dorados del contrato determinista de los agentes (plan «Evaluar y escuchar», fase 5): lo que lee `ak ai agents-diff`. */
const GOLDEN_DIR = 'src/main/core/agent-catalog/__golden__';
const DIFF_LABEL = { prompt: 'prompt', reminders: 'recordatorios', tools: 'herramientas', args: 'argumentos', output: 'salida' };

/** La raiz del arbol de trabajo desde el que se llama: sube hasta el directorio con `.git` (como `ak ai gate run`). */
function workTreeRoot() {
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return dir;
    if (dirname(dir) === dir) return process.cwd();
  }
}

const git = (root, args, input) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...(input === undefined ? {} : { input }), stdio: ['pipe', 'pipe', 'pipe'] });

/**
 * La base de `agents-diff` (T6): `--base`; con `--fase`, el commit que era HEAD cuando la fase paso a `in-progress` (la hora sale de los eventos del tablero);
 * en un worktree de una corrida (rama `ak/<plan>/<agente>`), el punto donde salio de `ak/<plan>/integracion`; sin nada, HEAD (solo lo que no esta en un commit).
 */
async function diffBase(root, repo, flags) {
  if (flags.base) return { ref: flags.base, why: `--base ${flags.base}` };
  if (flags.fase) {
    const [specId, planId, faseId] = String(flags.fase).split('/');
    if (!specId || !planId || !faseId) usage('usage: ak ai agents-diff --fase <spec>/<plan>/<fase>');
    // Los ultimos 1000 eventos (el tope de la API): una fase en curso empezo hace poco.
    const events = await api('GET', `${repo}/events?limit=1000`);
    const started = events
      .filter((e) => e.type === 'fase.moved' && e.to === 'in-progress' && e.specId === specId && e.planId === planId && e.faseId === faseId)
      .map((e) => e.at)
      .sort()
      .at(-1);
    if (!started) usage(`the fase ${flags.fase} never went to in-progress: pass --base <ref>`);
    const ref = git(root, ['rev-list', '-1', `--before=${started}`, 'HEAD']).trim();
    if (!ref) usage(`no commit before ${started}: pass --base <ref>`);
    return { ref, why: `HEAD when ${flags.fase} went to in-progress (${started})` };
  }
  const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  const run = /^ak\/([^/]+)\//.exec(branch);
  if (run && run[1] !== undefined) {
    const integration = `ak/${run[1]}/integracion`;
    try {
      return { ref: git(root, ['merge-base', 'HEAD', integration]).trim(), why: `merge-base with ${integration}` };
    } catch {
      // Sin rama de integracion: como fuera de una corrida.
    }
  }
  return { ref: 'HEAD', why: 'HEAD (only what is not committed)' };
}

/** Los dorados de un commit, por ruta relativa a `__golden__/`, en UN proceso de git (`cat-file --batch`, lo mismo que `git show <base>:<ruta>` archivo a archivo). */
function goldenAt(root, ref) {
  let names;
  try {
    names = git(root, ['ls-tree', '-r', '--name-only', ref, '--', GOLDEN_DIR]).split('\n').filter(Boolean);
  } catch (error) {
    usage(`git does not know ${ref}: ${String(error.stderr ?? error.message).trim()}`);
  }
  if (names.length === 0) return {};
  const raw = execFileSync('git', ['cat-file', '--batch'], { cwd: root, input: names.map((name) => `${ref}:${name}`).join('\n') + '\n', maxBuffer: 256 * 1024 * 1024 });
  const files = {};
  let at = 0;
  for (const name of names) {
    const header = raw.indexOf(10, at);
    const size = Number(raw.subarray(at, header).toString('utf8').split(' ')[2]);
    files[name.slice(GOLDEN_DIR.length + 1)] = raw.subarray(header + 1, header + 1 + size).toString('utf8');
    at = header + 1 + size + 1;
  }
  return files;
}

/** Los dorados del arbol de trabajo (el disco), por ruta relativa a `__golden__/`. */
function goldenOnDisk(root) {
  const files = {};
  const walk = (dir, prefix) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name), `${prefix}${entry.name}/`);
      else files[`${prefix}${entry.name}`] = readFileSync(join(dir, entry.name), 'utf8');
    }
  };
  walk(join(root, GOLDEN_DIR), '');
  return files;
}

/** Lo que cambió una fase o un plan, para ak (plan «Evaluar y escuchar», fase 8): `POST …/agents-catalog/changes`. Un repo que no es el de ak responde 404 y no se guarda nada. */
async function reportChanges(repo, where, base, result) {
  const changed = result.changes.filter((change) => change.status !== 'removed').map((change) => ({ agentId: change.agent, components: change.components.map((c) => c.component) }));
  return api('POST', `${repo}/agents-catalog/changes`, { ...where, base, changed });
}

async function agentsDiff(repo, flags, out) {
  const root = workTreeRoot();
  let where = null;
  if (flags.plan) {
    const [specId, planId] = String(flags.plan).split('/');
    if (!specId || !planId) usage('usage: ak ai agents-diff --plan <spec>/<plan> [--base <ref>]');
    where = { plan: { specId, planId } };
  } else if (flags.fase) {
    const [specId, planId, faseId] = String(flags.fase).split('/');
    if (specId && planId && faseId) where = { fase: { specId, planId, faseId } };
  }
  const base = await diffBase(root, repo, flags);
  const result = await api('POST', `${repo}/agents-catalog/diff`, { base: goldenAt(root, base.ref), head: goldenOnDisk(root) });
  // Con --fase o --plan, ak se entera de qué agentes cambió (lo que enseña el tablero); fuera del repo de ak, nada.
  const recorded = where
    ? await reportChanges(repo, where, base.ref, result).then(
        () => true,
        () => false,
      )
    : false;
  return out({ ...result, base, recorded }, () => {
    console.log(`Base: ${base.why}`);
    if (result.baseWithoutIndex) console.log('(la base no tiene dorados: es anterior al contrato determinista, así que cada agente sale como nuevo)');
    if (result.changes.length === 0) return console.log('Ningún agente cambia lo que ve el modelo.');
    const short = (file) => file.replace(/^salidas\//, '').replace(/\.(md|json|txt)$/, '');
    for (const change of result.changes) {
      const what = change.components.map((c) => `${DIFF_LABEL[c.component] ?? c.component} (${c.files.map(short).join(', ')})`).join(', ');
      console.log(`${change.agent}${change.critical ? ' (crítico)' : ''}${change.status === 'added' ? ' [nuevo]' : change.status === 'removed' ? ' [ya no está]' : ''}: ${what}`);
    }
    const critical = result.changes.filter((change) => change.critical && change.status !== 'removed').map((change) => change.agent);
    console.log(`${result.changes.length} agente(s) cambian, ${result.unchanged} sin cambios.`);
    const scope = flags.plan ? ` --plan ${flags.plan}` : flags.fase ? ` --fase ${flags.fase}` : ' --fase …';
    if (critical.length > 0) console.log(`${critical.length} agente(s) crítico(s) cambian: ${critical.join(', ')}. Comprueba su suite con \`ak ai agent-check <id>${scope}\` (solo avisa).`);
  });
}

/** El coste equivalente de una estimación, con milésimas por debajo de 0,1. */
const eqUsd = (value) => `${(value ?? 0) === 0 ? '0' : (value ?? 0) < 0.1 ? value.toFixed(3) : String(Math.round(value * 100) / 100)}`.replace('.', ',') + ' $ eq.';

/**
 * La pista de `ak move … revision` para los agentes críticos (plan «Evaluar y escuchar», fase 8, R8): qué agentes cambió la fase (agents-diff, con git aquí), se lo dice a ak y,
 * si un crítico no tiene veredicto, una línea. Cualquier error, un repo sin dorados o un repo que no es el de ak: `null` (nada). Nunca cambia lo que hace `move`.
 */
async function agentMoveHint(repo, specId, planId, faseId) {
  try {
    const root = workTreeRoot();
    if (!existsSync(join(root, GOLDEN_DIR))) return null;
    const fase = `${specId}/${planId}/${faseId}`;
    const base = await diffBase(root, repo, { fase });
    const result = await api('POST', `${repo}/agents-catalog/diff`, { base: goldenAt(root, base.ref), head: goldenOnDisk(root) });
    await reportChanges(repo, { fase: { specId, planId, faseId } }, base.ref, result);
    const checks = await api('GET', `${repo}/agents-catalog/checks?spec=${encodeURIComponent(specId)}&plan=${encodeURIComponent(planId)}`);
    const missing = (checks.fases?.[faseId]?.rows ?? []).filter((row) => row.critical && row.hasSuite && !row.verdict);
    if (missing.length === 0) return null;
    const cheap = missing.filter((row) => !row.onDemandOnly).map((row) => row.agentId);
    const names = missing.map((row) => (row.onDemandOnly ? `${row.agentId} (expensive: the human runs it from its Evals tab)` : row.agentId));
    return `This fase changes critical agents without a verdict: ${names.join(', ')}.${cheap.length ? ` Run: ${cheap.map((id) => `ak ai agent-check ${id} --fase ${fase}`).join(' · ')}` : ''}  (it only warns)`;
  } catch {
    return null;
  }
}

/** `ak ai agent-check <id>` (plan «Evaluar y escuchar», fase 8, T7): la suite del agente contra su línea base, con el veredicto en una línea. Solo avisa (D5). */
async function agentCheck(repo, id, flags, out, json) {
  if (!id) usage('usage: ak ai agent-check <id> [--fase <spec>/<plan>/<fase> | --plan <spec>/<plan>] [--strict] [--launched-by user]');
  let fase = null;
  let plan = null;
  if (flags.fase) {
    const [specId, planId, faseId] = String(flags.fase).split('/');
    if (!specId || !planId || !faseId) usage('--fase takes <spec>/<plan>/<fase>');
    fase = { specId, planId, faseId };
  } else if (flags.plan) {
    const [specId, planId] = String(flags.plan).split('/');
    if (!specId || !planId) usage('--plan takes <spec>/<plan>');
    plan = { specId, planId };
  }
  const launchedBy = flags['launched-by'] === 'user' ? 'user' : 'agent';
  if (flags.prompts || flags.label) return promptCheck(repo, id, flags, fase, launchedBy, out, json);
  if (flags.route) {
    // El candidato de la ruta del agente se comprueba con `ak ai route check <id>` (el mismo protocolo y el mismo veredicto): esto es su otro nombre.
    if (flags.route !== 'candidate') usage('usage: ak ai agent-check <id> --route candidate');
    process.exitCode = await new Promise((resolveExit) => {
      const args = [process.argv[1], 'ai', 'route', 'check', id, '--launched-by', launchedBy, ...(flags.strict ? ['--strict'] : []), ...(json ? ['--json'] : [])];
      const child = spawn(process.execPath, args, { stdio: 'inherit' });
      child.on('error', () => resolveExit(1));
      child.on('exit', (code) => resolveExit(code ?? 1));
    });
    return;
  }
  const prepared = await api('POST', `${repo}/agents-catalog/${encodeURIComponent(id)}/check`);
  const estimate = prepared.estimate ? `≈ ${eqUsd(prepared.estimate.usd)} · unos ${prepared.estimate.minutes} min` : null;
  if (prepared.reason) return out({ ...prepared, launched: false }, () => console.log(prepared.message));
  if (prepared.onDemandOnly && launchedBy !== 'user') return out({ ...prepared, launched: false }, () => console.log(`Comprobación cara (${estimate ?? 'sin estimar'}): la lanza la persona desde la pestaña Evals de ${prepared.agent.name}. No se lanzó nada`));
  const gate = prepared.gate;
  const gateId = `agente--${prepared.agent.id}`;
  if (!json)
    console.log(`${prepared.agent.name}: ${estimate} · ${prepared.dataset.items} caso(s) × ${prepared.repetitions} · contra ${gate.baselineInfo.kind === 'approved' ? `la línea base ${gate.baselineInfo.id}` : `el run ${gate.baselineInfo.runId} (sin aprobar)`}\n  ${gate.command}`);
  const cwd = workTreeRoot();
  const context = { gate: gateId, fase, plan, launchedBy, cwd };
  const startedAt = Date.now();
  const exitCode = await new Promise((resolveExit) => {
    const child = spawn(gate.command, { shell: true, stdio: json ? ['ignore', 'ignore', 'inherit'] : 'inherit', cwd, env: { ...process.env, AK_EXPERIMENT_CONTEXT: JSON.stringify(context) } });
    child.on('error', () => resolveExit(1));
    child.on('exit', (code) => resolveExit(code ?? 1));
  });
  // Espera a los runs de esta puerta creados tras el arranque y a su veredicto (los jueces pueden acabar después del comando): hasta 30 min.
  const deadline = Date.now() + (Number(process.env.AK_GATE_WAIT_MS) || 30 * 60_000);
  let mine = [];
  for (;;) {
    const runs = await api('GET', `${repo}/ai/experiments?limit=50`);
    mine = runs.filter((run) => run.gate?.gateId === gateId && Date.parse(run.createdAt) >= startedAt - 1000);
    const open = mine.some((run) => ['running', 'evaluating'].includes(run.status) || (run.status === 'completed' && !run.gate.verdict && (run.gate.baselineId || run.gate.baselineRunId)));
    if (mine.length > 0 && !open) break;
    if (mine.length === 0 && Date.now() - startedAt > 3000) break;
    if (Date.now() > deadline) break;
    if (mine.length > 0 && !json) process.stderr.write(`  comprobando ${prepared.agent.name}… ${mine.map((run) => `${run.status} ${run.counts.reported}/${run.counts.expected}`).join(', ')}\r`);
    await new Promise((r) => setTimeout(r, Number(process.env.AK_GATE_POLL_MS) || 1000));
  }
  const last =
    mine
      .filter((run) => run.gate?.verdict)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .at(-1) ?? null;
  const verdict = last?.gate.verdict ?? null;
  const result = { exitCode, runs: mine.map((run) => run.id), verdict, estimate: prepared.estimate };
  return out(result, () => {
    if (mine.length === 0) console.log(`El comando terminó${exitCode ? ` con código ${exitCode}` : ''} sin lanzar un run de la puerta ${gateId}: ¿pasa AK_EXPERIMENT_CONTEXT a su run (experimentContextFromEnv en el arnés e2e, ak ai agent-experiment en proceso)?`);
    else if (!verdict) console.log(`La suite de ${prepared.agent.name} terminó sin veredicto (${mine.map((run) => `${run.status}${run.stopReason ? ` (${run.stopReason})` : ''}`).join(', ')}): sin comprobar.`);
    else if (verdict.outcome === 'worse') console.log(`${verdict.headline.replace(': empeora · ', ': EMPEORA — ').replace(': empeora', ': EMPEORA')}. ${fase || plan ? 'La fase llevará un aviso; no' : 'No'} se bloquea nada`);
    else console.log(verdict.headline);
    if (flags.strict && verdict?.outcome === 'worse') process.exitCode = 1;
  });
}

/**
 * `ak ai agent-check <id> --prompt <name>@<version> | --label candidate` (plan «Prompts y modelos editables», fase 8, T8): measures a CANDIDATE prompt version with the suite of
 * each affected agent, ONE AFTER ANOTHER (never more than two real agents at once). It never moves production: that is the person's button in the app.
 */
async function promptCheck(repo, id, flags, fase, launchedBy, out, json) {
  const plan = await api('POST', `${repo}/agents-catalog/prompt-checks`, { agent: id, ...(flags.prompts ? { prompts: flags.prompts } : { label: String(flags.label) }), fase, launchedBy });
  if (!json) {
    console.log(`${plan.prompts.join(', ')}: ${plan.line}`);
    for (const agent of plan.agents) if (agent.message) console.log(agent.message);
  }
  const cwd = workTreeRoot();
  const checks = [];
  for (const agent of plan.agents.filter((entry) => entry.status === 'measure')) {
    if (!agent.command) {
      if (!json) console.log(`${agent.name}: su suite no tiene comando. Sin comprobar.`);
      continue;
    }
    const run = (context) =>
      new Promise((resolveExit) => {
        const child = spawn(agent.command, { shell: true, stdio: json ? ['ignore', 'ignore', 'inherit'] : 'inherit', cwd, env: { ...process.env, AK_EXPERIMENT_CONTEXT: JSON.stringify(context) } });
        child.on('error', () => resolveExit(1));
        child.on('exit', (code) => resolveExit(code ?? 1));
      });
    const base = { gate: `agente--${agent.agentId}`, fase, plan: null, launchedBy, cwd };
    // Without an approved baseline nor a production run there is nothing to compare with: production runs first.
    if (agent.needsProduction) await run(base);
    const exitCode = await run({ ...base, overrides: { ...plan.overrides, ...(agent.e2e ? { resolved: plan.resolved } : {}) }, agentCheck: { checkId: agent.checkId } });
    const ended = Date.now();
    const deadline = ended + (Number(process.env.AK_GATE_WAIT_MS) || 30 * 60_000);
    let check;
    for (;;) {
      check = await api('GET', `${repo}/agents-catalog/prompt-checks/${agent.checkId}`);
      // A command that ended without launching a run will never give a verdict: do not wait for it.
      if (check.status !== 'running' || Date.now() > deadline || (!check.runId && Date.now() - ended > 3000)) break;
      await new Promise((r) => setTimeout(r, Number(process.env.AK_GATE_POLL_MS) || 1000));
    }
    checks.push(check);
    if (!json) {
      if (check.status === 'done') console.log(check.headline ?? `${agent.name}: ${check.verdict}`);
      else console.log(`${agent.name}: sin comprobar (${check.error ?? (check.runId ? 'el run sigue sin veredicto' : `el comando terminó${exitCode ? ` con código ${exitCode}` : ''} sin lanzar un run`)})`);
    }
    if (flags.strict && check.verdict === 'worse') process.exitCode = 1;
  }
  return out({ prompts: plan.prompts, agents: plan.agents, checks }, () => console.log('Usar una versión en producción es de la persona, desde la app.'));
}

async function api(method, path, body) {
  const deadline = Date.now() + RESTART_WAIT_MS;
  let response;
  for (;;) {
    try {
      // `AGENT_KANBAN_AGENT` (lo pone el orquestador a sus agentes) hace que el log diga QUE agente hizo cada cambio.
      const headers = { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(process.env.AGENT_KANBAN_AGENT ? { 'X-Agent-Name': process.env.AGENT_KANBAN_AGENT } : {}), ...(process.env.TRACEPARENT ? { traceparent: process.env.TRACEPARENT } : {}) };
      response = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
      if (response.status !== 503 || Date.now() >= deadline) break;
    } catch (error) {
      if (!UNREACHABLE.has(error?.cause?.code) || Date.now() >= deadline) {
        if (path !== '/health') throw error;
        throw new ApiError(0, `Agent Kanban is not running on ${BASE}. Open the app (or set AGENT_KANBAN_PORT to its port) and try again.`);
      }
    }
    if (!toldWaiting) {
      toldWaiting = true;
      console.error('Agent Kanban se está reiniciando (o cargando); reintento…');
    }
    await pause(1000);
  }
  const text = await response.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!response.ok) throw new ApiError(response.status, data?.error ?? response.statusText);
  return data;
}

let warned = false;
async function checkApp() {
  const health = await api('GET', '/health');
  if (health.version !== SHIM_VERSION && !warned) {
    warned = true;
    console.error(`warning: this shim was generated by Agent Kanban ${SHIM_VERSION} but the app running is ${health.version}. Reopen the repo in the app to refresh it.`);
  }
  return health;
}

// --- formato ---

const FASE_TOTAL = (progress) => (progress.total === 0 ? 'no tasks' : `${progress.done}/${progress.total} tasks`);

/** Una duración de IA: «850 ms», «2.3 s». */
function aiDuration(ms) {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** La edad de algo en una palabra corta: «45 s», «3 min», «2 h», «5 d». */
function aiAge(iso) {
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return seconds < 90 ? `${seconds} s` : seconds < 5400 ? `${Math.round(seconds / 60)} min` : seconds < 129600 ? `${Math.round(seconds / 3600)} h` : `${Math.round(seconds / 86400)} d`;
}

/** El coste de una traza: «0.0021 US$», o «no price» (con lo que sí lo tiene) si algún paso no tiene precio. */
function aiCost(trace) {
  if (trace.unpricedModels && trace.unpricedModels.length > 0) return `no price for ${trace.unpricedModels.join(', ')}${trace.cost ? ` (${trace.cost} US$ priced)` : ''}`;
  return typeof trace.cost === 'number' ? `${trace.cost} US$` : '— US$';
}

/** Una puntuación en una línea: «feedback-cliente: No · app · hace 5 s», con su comentario si lo tiene. */
function aiScore(score) {
  const seconds = Math.max(0, Math.round((Date.now() - Date.parse(score.updatedAt)) / 1000));
  const ago = seconds < 60 ? `${seconds} s` : seconds < 3600 ? `${Math.round(seconds / 60)} min` : seconds < 86400 ? `${Math.round(seconds / 3600)} h` : `${Math.round(seconds / 86400)} d`;
  if (score.dataType === 'CORRECTION') return `salida corregida: ${(score.longStringValue ?? '').length} caracteres · persona · hace ${ago}`;
  const value = score.stringValue ?? score.value;
  const source = score.source === 'sdk' ? 'app' : score.source === 'annotation' ? 'persona' : score.source === 'app' ? 'persona (desde la app)' : score.source === 'agent' ? `agente${score.author?.name ? ` ${score.author.name}` : ''}` : score.source;
  return `${score.name}: ${value} · ${source} · hace ${ago}${score.comment ? ` · «${score.comment}»` : ''}`;
}

function printSpec(spec) {
  console.log(`${spec.position ? `#${spec.position}  ` : ''}${spec.id}  [${spec.status}]  ${spec.title}`);
  console.log(`  path:         ${spec.path}`);
  console.log(`  readme:       ${spec.readmePath}`);
  console.log(`  conversation: ${spec.conversationPath}`);
  console.log(`  plans:        ${spec.plans.length ? spec.plans.join(', ') : '(none)'}`);
  for (const doc of spec.docs ?? []) console.log(`  doc:          ${doc}`);
}

function printEntry(entry, currency) {
  const money = `${entry.kind === 'income' ? '+' : '-'}${entry.amount.toFixed(2)} ${currency}`.trim();
  const type = entry.kind === 'income' ? entry.incomeType : entry.purchaseType;
  const extra = entry.kind === 'expense' ? [entry.vendor, entry.card ? `****${entry.card}` : ''] : [];
  const parts = [entry.date, entry.kind.padEnd(7), money.padStart(14), entry.concept || '(no concept)', type && `[${type}]`, ...extra, entry.origin === 'agent' ? '(IA)' : '', entry.id.slice(0, 8)].filter(Boolean);
  console.log(parts.join('  '));
}

function printLedger(ledger) {
  const income = ledger.entries.filter((e) => e.kind === 'income').reduce((sum, e) => sum + e.amount, 0);
  const expenses = ledger.entries.filter((e) => e.kind === 'expense').reduce((sum, e) => sum + e.amount, 0);
  const { budget } = ledger;
  console.log(`currency: ${ledger.currency}`);
  console.log(`income ${income.toFixed(2)}  expenses ${expenses.toFixed(2)}  balance ${(income - expenses).toFixed(2)}`);
  console.log(
    budget.total === null
      ? 'budget: none'
      : `budget: ${budget.total.toFixed(2)}${budget.from || budget.to ? ` (${budget.from ?? '…'} → ${budget.to ?? '…'})` : ''}${budget.categories.length ? `, limits: ${budget.categories.map((c) => `${c.purchaseType} ${c.amount}`).join(', ')}` : ''}`,
  );
  console.log(`purchase types: ${ledger.types.purchase.join(', ') || '(none)'}`);
  console.log(`income types:   ${ledger.types.income.join(', ') || '(none)'}`);
  console.log(ledger.entries.length ? `movements (${ledger.entries.length}, newest first):` : '(no movements yet)');
  for (const entry of ledger.entries) printEntry(entry, ledger.currency);
}

function printRequirement(item) {
  console.log(`${item.id}  [${item.status}]  ${item.title}${item.convertedTo ? `  -> spec ${item.convertedTo}` : ''}`);
  console.log(`  path:   ${item.path}`);
  console.log(`  readme: ${item.readmePath}`);
}

function printStartup(item) {
  if (!item.exists) return console.log(`(no startup profile yet — the human creates it from the repo's information page)\n  would live in: ${item.dir}`);
  const counts = (claims) => `${claims.supuesto} assumed, ${claims.enValidacion} being validated, ${claims.validado} validated`;
  console.log(`startup profile  ${item.progress.complete}/${item.progress.total} sections complete  — key claims: ${counts(item.claims)}`);
  console.log(`  dir: ${item.dir}`);
  for (const section of item.sections) {
    console.log(`  ${section.number} ${section.title}  [${section.status}]  ${section.answered}/${section.blocks} blocks answered  — claims: ${counts(section.claims)}${section.problems ? `  — ${section.problems} problem(s)` : ''}`);
    console.log(`      ${section.path}${section.exists ? '' : '  (missing)'}`);
  }
  const company = item.company;
  console.log(
    `  company:   ${company.path}  ${company.exists ? `[approved ${company.approvedOn ?? '?'}]${company.stale ? `  STALE: the plan sections ${company.outdated.join(', ')} changed since the human approved it — do not rely on it for those topics` : ''}` : '(not approved yet)'}`,
  );
  console.log(`  proposal:  ${item.proposal.path}  ${item.proposal.exists ? '(waiting for the human)' : '(none)'}`);
  console.log(`  evidence:  ${item.evidence.dir}  (${item.evidence.count})`);
  console.log(`  brand:     ${item.gallery.dir}  (${item.gallery.images.length} image(s))`);
  for (const problem of item.problems) console.log(`  problem:   ${problem.path}${problem.line ? `:${problem.line}` : ''}  ${problem.message}`);
  printProductKnowledge(item.productKnowledge);
}

/** What the team knows about the product (dossier, policy, strategy): only paths and states, never the text. READ the files before you claim anything about the product. */
function printProductKnowledge(knowledge) {
  if (!knowledge) return;
  const dossier = knowledge.dossier;
  console.log(`  product dossier:  ${dossier.exists ? `prepared ${dossier.preparedAt}${dossier.stale ? '  (STALE: some facts cite files that changed)' : ''}` : '(not prepared yet — the human does it from Marketing > Ajustes)'}`);
  for (const [name, path] of Object.entries(dossier.paths)) console.log(`      ${name}: ${path}`);
  if (dossier.exists) console.log(`      states (set by the app, they rule): ${dossier.states}  — only what is validated may be claimed; a "supuesto" or "en validación" fact is NOT a fact`);
  console.log(
    `  disclosure policy: ${knowledge.policy.approved ? `approved ${knowledge.policy.approvedAt}` : knowledge.policy.status === 'alterada' ? 'ALTERED: the approved copy changed, it does NOT count as approved' : '(not approved yet — nothing may be published)'}  ${knowledge.policy.path}`,
  );
  console.log(
    `  strategy:          ${knowledge.strategy.approved ? `approved v${knowledge.strategy.version} (${knowledge.strategy.approvedAt})  ${knowledge.strategy.path}` : `(no approved strategy yet${knowledge.strategy.versions ? `; ${knowledge.strategy.versions} draft version(s)` : ''})`}`,
  );
}

function printStartupCheck(item) {
  if (!item.tokens.length) console.log('(no tokens.json yet: startup/propuestas/tokens.json or startup/marca/tokens.json)');
  for (const file of item.tokens) {
    console.log(`${file.kind === 'propuesta' ? 'proposal' : 'approved'} tokens  ${file.path}`);
    if (!file.pairs.length) console.log('  (no contrast pairs: the file is missing a colour or has the wrong shape, see the problems below)');
    for (const pair of file.pairs) console.log(`  ${pair.passes ? 'ok  ' : 'FAIL'}  ${pair.mode.padEnd(6)} ${pair.foreground} ${pair.foregroundColor} on ${pair.background} ${pair.backgroundColor}  ${pair.ratio}:1  (minimum ${pair.min}:1)`);
  }
  for (const problem of item.problems) console.log(`problem: ${problem.path}${problem.line ? `:${problem.line}` : ''}  ${problem.message}`);
  console.log(item.ok ? 'OK: every pair reaches its minimum and the brand files have no problems.' : `NOT OK: ${item.failing} pair(s) below the minimum, ${item.problems.length} problem(s).`);
}

function printSkill(skill) {
  console.log(`${skill.dir}  ${skill.description || '(no description)'}${skill.problems.length ? `  — ${skill.problems.length} problem(s)` : ''}`);
  console.log(`  path:     ${skill.path}`);
  console.log(`  SKILL.md: ${skill.skillMdPath}`);
  for (const problem of skill.problems) console.log(`  problem:  ${problem}`);
}

function printProposal(item) {
  const origin = item.origin;
  const where = [origin.spec, origin.plan, origin.fase].filter(Boolean).join('/');
  console.log(`${item.id}  [${item.status}]  ${item.kind === 'update' ? `improves ${item.target}` : 'new skill'} ${item.name}${item.autoRejected ? '  (rejected on arrival)' : ''}`);
  if (item.rejectReason) console.log(`  why not: ${item.rejectReason}`);
  console.log(`  by:      ${origin.agentName ?? origin.actor}${where ? `  (${where})` : ''}  — ${origin.reason}`);
  console.log(`  path:    ${item.path}`);
  console.log(`  SKILL.md: ${item.skillMdPath}`);
}

function printMemoryProposal(item) {
  const origin = item.origin;
  const where = [origin.spec, origin.plan, origin.fase].filter(Boolean).join('/');
  console.log(`${item.id}  [${item.status}]  ${item.kind === 'update' ? `improves ${item.target}` : 'new guideline'}${item.autoRejected ? '  (rejected on arrival)' : ''}`);
  if (item.rejectReason) console.log(`  why not: ${item.rejectReason}`);
  console.log(`  by:      ${origin.agentName ?? origin.actor}${where ? `  (${where})` : ''}  — ${origin.reason}`);
  console.log(`  context: ${origin.context}`);
  if (item.summary) console.log(`  summary: ${item.summary}`);
}

// Lee la carpeta de una skill: sin .git ni enlaces simbolicos; si pasa de los topes, falla con el motivo (no recorta en silencio).
function readSkillFolder(folder) {
  const root = resolve(folder);
  let rootStat;
  try {
    rootStat = lstatSync(root);
  } catch {
    usage(`${folder} does not exist`);
  }
  if (!rootStat.isDirectory()) usage(`${folder} is not a folder: pass the folder of the skill (the one with SKILL.md)`);
  if (!existsSync(join(root, 'SKILL.md'))) usage(`${folder} has no SKILL.md at its root`);
  const files = [];
  const skipped = [];
  let bytes = 0;
  const walk = (dir, prefix) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.name === '.git') continue;
      if (entry.isSymbolicLink()) {
        skipped.push(rel);
        continue;
      }
      if (entry.isDirectory()) walk(join(dir, entry.name), rel);
      else if (entry.isFile()) {
        const data = readFileSync(join(dir, entry.name));
        bytes += data.length;
        if (bytes > MAX_SKILL_BYTES) throw new UsageError(`${folder} is too big: a skill weighs at most ${MAX_SKILL_BYTES / 1024 / 1024} MB (stopped at ${rel}). Remove or shrink the large files and try again.`);
        if (files.length >= MAX_SKILL_FILES) throw new UsageError(`${folder} has more than ${MAX_SKILL_FILES} files: a skill has at most ${MAX_SKILL_FILES}.`);
        // Texto si es UTF-8 valido y sin NUL (y se reconstruye igual); si no, base64.
        let text = null;
        if (!data.includes(0)) {
          try {
            const decoded = new TextDecoder('utf-8', { fatal: true }).decode(data);
            if (Buffer.from(decoded, 'utf8').equals(data)) text = decoded;
          } catch {}
        }
        files.push(text === null ? { path: rel, content: data.toString('base64'), encoding: 'base64' } : { path: rel, content: text, encoding: 'utf8' });
      }
    }
  };
  walk(root, '');
  return { name: basename(root), files, skipped };
}

const HUMAN = (human) => (human && human.total > 0 ? `  — human: ${human.total - human.done} of ${human.total} open` : '');

function printFase(fase) {
  const stale = fase.fileMissing ? '  (file is MISSING)' : '';
  console.log(`${fase.id}  [${fase.status}]  ${fase.title}  — ${FASE_TOTAL(fase.progress)}${HUMAN(fase.human)}${stale}`);
  console.log(`  path: ${fase.path}`);
}

function printPlan(plan, fases) {
  console.log(`${plan.id}  ${plan.title}   (spec ${plan.specId})`);
  console.log(`  path:     ${plan.path}`);
  console.log(`  readme:   ${plan.readmePath}`);
  console.log(`  bitacora: ${plan.bitacoraPath}`);
  console.log(`  fases:    ${plan.fasesPath}`);
  for (const column of COLUMNS) {
    const inColumn = fases.filter((fase) => fase.status === column);
    if (inColumn.length === 0) continue;
    console.log(`\n  ${column}`);
    for (const fase of inColumn) console.log(`    ${fase.id}  ${fase.title}  — ${FASE_TOTAL(fase.progress)}${HUMAN(fase.human)}\n      ${fase.path}`);
  }
  const unknown = fases.filter((fase) => !COLUMNS.includes(fase.status));
  for (const fase of unknown) console.log(`\n  ?? ${fase.id}  has status "${fase.status}", which is not a column`);
  if (fases.length === 0) console.log('\n  (no fases yet)');
}

const NO_TARGET = 'Agent Kanban no tiene repo configurado: Ajustes > Herramienta';

// El destino de un reporte de la herramienta lo fija la persona en Ajustes; no es el repo donde corre el agente.
async function toolTarget() {
  const target = await api('GET', '/tool-reports/target');
  if (!target.configured) throw new ApiError(0, target.reason === 'repo-missing' ? `${NO_TARGET} (el repo elegido ya no esta registrado)` : NO_TARGET);
  return target;
}

// Repo donde corre el agente (su id lo valida el servidor contra el registro); fuera de un repo registrado, sin origen.
function originRepoId() {
  try {
    return findRepo().repoId;
  } catch {
    return undefined;
  }
}

function printSpecVideo(item) {
  const time = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  console.log(`${item.title}  [${item.state}${item.step ? `: ${item.step}` : ''}]${item.state === 'outdated' ? '  (the spec changed after this video; the human regenerates it)' : ''}`);
  if (item.error) console.log(`  failed: ${item.error}`);
  for (const missing of item.missing) console.log(`  missing: ${missing} (the human fixes it in the app)`);
  if (item.video) console.log(`  video: ${item.video} (${time(item.duration)}, ${item.words.narration} words of ${item.words.spec}, made ${item.generatedAt})`);
  const blocks = item.blocks.length > 0 ? item.blocks : item.classified;
  for (const block of blocks) {
    if (!block.critical && item.blocks.length === 0) continue;
    console.log(`  ${block.start === undefined ? '      ' : time(block.start).padStart(6)}  ${block.title}${block.critical ? '  [CRITICAL]' : ''}  (README lines ${block.lines[0]}-${block.lines[1]})${block.critical && block.reason ? `: ${block.reason}` : ''}`);
  }
  if (!item.video && item.classified.length === 0) console.log('  (the human has not classified the blocks yet)');
  console.log(`  notes of the human: ${item.notes.count}${item.notes.count ? ` — read them: ${item.notes.path}` : ` (${item.notes.path} when there are)`}`);
}

// --- comandos ---

// Los archivos de una carpeta de skill para mandarlos a ak: texto UTF-8 sin NUL, sin `.git`, con los límites del registro (200 archivos, 1 MB) comprobados antes de enviar.
function readProductSkillFolder(dir) {
  const root = resolve(dir);
  if (!existsSync(root) || !lstatSync(root).isDirectory()) usage(`${dir} is not a folder`);
  const files = [];
  let total = 0;
  const walk = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name === '.git' || entry.name === '.DS_Store') continue;
      const full = join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) {
        const bytes = readFileSync(full);
        const rel = full
          .slice(root.length + 1)
          .split('\\')
          .join('/');
        if (bytes.includes(0)) usage(`${rel} is a binary file: product skills only carry text`);
        let content;
        try {
          content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch {
          usage(`${rel} is not UTF-8 text: product skills only carry text`);
        }
        total += bytes.length;
        files.push({ path: rel, content });
      }
    }
  };
  walk(root);
  if (files.length > 200) usage(`${files.length} files: a skill has at most 200`);
  if (total > 1_000_000) usage(`${total} bytes: a skill has at most 1 000 000`);
  return files;
}

async function main(rawArgv) {
  // Lo que va tras `--` es para otro programa (`ak marketing reel run <reel> render -- --draft`): no lo interpreta ak.
  const dash = rawArgv.indexOf('--');
  const argv = dash >= 0 ? rawArgv.slice(0, dash) : rawArgv;
  const passthrough = dash >= 0 ? rawArgv.slice(dash + 1) : [];
  const json = argv.includes('--json');
  const flags = {};
  const args = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') continue;
    if (arg === '--no-wait') {
      flags['no-wait'] = true;
      continue;
    }
    if (arg === '--accion') {
      // Repetible: `ak studio capture /board --accion "click:Nuevo" --accion "type:Buscar=hola"`.
      if (argv[i + 1] === undefined) usage('--accion needs a value');
      (flags.accion ||= []).push(argv[++i]);
      continue;
    }
    if (arg === '--prompt' && argv.includes('agent-check')) {
      // Repetible solo aqui (`ak ai agent-check <id> --prompt a@2 --prompt b@3`): en los demas comandos `--prompt` es un texto.
      if (argv[i + 1] === undefined) usage('--prompt needs a value');
      (flags.prompts ||= []).push(argv[++i]);
      continue;
    }
    if (arg === '--ref') {
      // Repetible: `ak studio imagen --tipo ilustracion --prompt "..." --ref recursos/a.png --ref recursos/b.png`.
      if (argv[i + 1] === undefined) usage('--ref needs a value');
      (flags.ref ||= []).push(argv[++i]);
      continue;
    }
    if (arg === '--expect') {
      // Repetible: `ak studio check --expect a.png:1080x1350 --expect film.mp4:1920x1080@30`.
      if (argv[i + 1] === undefined) usage('--expect needs a value');
      (flags.expect ||= []).push(argv[++i]);
      continue;
    }
    if (arg === '--strict') {
      flags.strict = true;
      continue;
    }
    if (arg === '--var') {
      if (argv[i + 1] === undefined) usage('--var needs a value (name=file:<path> | text:<text> | input:<path> | metadata:<path>)');
      (flags.vars ??= []).push(argv[++i]);
      continue;
    }
    if (
      arg === '--editable' ||
      arg === '--gratis' ||
      arg === '--ia' ||
      arg === '--video' ||
      arg === '--wait' ||
      arg === '--cancel' ||
      arg === '--income' ||
      arg === '--root' ||
      arg === '--all' ||
      arg === '--yes' ||
      arg === '--production' ||
      arg === '--regenerate' ||
      arg === '--estimate' ||
      arg === '--as-case' ||
      arg === '--ak'
    ) {
      flags[arg.slice(2)] = true;
      continue;
    }
    if (
      [
        '--limit',
        '--since',
        '--tags',
        '--group',
        '--status',
        '--reason',
        '--context',
        '--target',
        '--spec',
        '--plan',
        '--fase',
        '--steps',
        '--expected',
        '--actual',
        '--body',
        '--priority',
        '--prompt',
        '--name',
        '--template',
        '--system',
        '--message',
        '--mask',
        '--step',
        '--source',
        '--above',
        '--below',
        '--trace',
        '--evaluator',
        '--project',
        '--format',
        '--aspect',
        '--slide',
        '--seconds',
        '--scene',
        '--clip',
        '--at',
        '--brief',
        '--category',
        '--tag',
        '--k',
        '--offset',
        '--estilo',
        '--start',
        '--provider',
        '--page',
        '--replace',
        '--kind',
        '--mode',
        '--fill',
        '--duration',
        '--from',
        '--to',
        '--every',
        '--size',
        '--fps',
        '--a',
        '--b',
        '--user',
        '--session',
        '--level',
        '--cursor',
        '--amount',
        '--date',
        '--vendor',
        '--type',
        '--card',
        '--notes',
        '--concept',
        '--only',
        '--env',
        '--file',
        '--expect-duration',
        '--dir',
        '--quality',
        '--out',
        '--workers',
        '--writes',
        '--viewport',
        '--tipo',
        '--fondo',
        '--nombre',
        '--formato',
        '--tamano',
        '--calidad',
        '--files',
        '--dataset',
        '--decide-by',
        '--baseline',
        '--command',
        '--model',
        '--effort',
        '--max-output-tokens',
        '--max-turns',
        '--max-budget-usd',
        '--timeout-min',
        '--route',
        '--note',
        '--repetitions',
        '--launched-by',
        '--config',
        '--reference',
        '--judge',
        '--with',
        '--value',
        '--comment',
        '--label',
        '--versions',
        '--models',
        '--evaluators',
        '--view',
        '--by',
        '--measure',
        '--until',
        '--granularity',
        '--query',
        '--order',
        '--items',
        '--budget',
        '--agent',
        '--block',
        '--days',
        '--base',
        '--fixture',
      ].includes(arg)
    ) {
      if (argv[i + 1] === undefined) usage(`${arg} needs a value`);
      flags[arg.slice(2)] = argv[++i];
    } else if (arg.startsWith('--')) usage(`unknown option ${arg}`);
    else args.push(arg);
  }
  const [command, ...rest] = args;
  const out = (value, text) => (json ? console.log(JSON.stringify(value, null, 2)) : text());

  if (!command || command === 'help') return void console.log(HELP);
  if (command === 'health') {
    const health = await checkApp();
    return out(health, () => console.log(`ok — Agent Kanban ${health.version} on ${BASE} (shim ${SHIM_VERSION})`));
  }

  if (command === 'browser') {
    // Solo explica: el navegador de la persona no se alcanza por la API (lleva su sesion iniciada); las herramientas llegan al agente de un chat por MCP.
    const text = [
      'The browser of a chat',
      '',
      'When the human opens the browser next to your conversation (the globe in the tab row) and you run with Claude, you have the tools mcp__browser__*:',
      'tabs, navigate, snapshot, click, type, press_key, screenshot, console, network, evaluate, wait_for, back, forward, reload.',
      'It is the same browser the human sees, with their session. If you do not have those tools, the human has not opened a browser in this conversation (or you are not in a chat): there is nothing to drive.',
      '',
      'SEVERAL tabs: the human can open as many browsers as they want in one conversation (every touch of the globe adds one; up to 8).',
      '  - `tabs` lists them: number, address, title, and which one the human is looking at.',
      '  - Every other tool takes an optional `tab` (that number). Without it you act on the one the human is looking at.',
      '  - With more than one open, every answer starts with `[tab N]`.',
      '  - Need two pages at once (the app and its admin, a form and its result)? Ask the human to open another browser instead of going back and forth in one.',
      '  - The human can switch your access off per tab (the robot button in its toolbar): the tool tells you; say so and carry on without it.',
    ].join('\n');
    return out({ tools: ['tabs'], text }, () => console.log(text));
  }

  if (command === 'icons') {
    // Global (la libreria no es de un repo): busca en el indice de lucide y devuelve solo los k mejores, nunca la lista entera.
    const shape = 'usage: ak icons search "<words in English>" [--category <id>] [--k 8]  |  ak icons categories';
    if (rest[0] !== 'search' && rest[0] !== 'categories') usage(shape);
    await checkApp();
    if (rest[0] === 'categories') {
      const categories = await api('GET', '/icons/categories');
      return out(categories, () => categories.forEach((category) => console.log(`${category.id}  (${category.count})  ${category.title}`)));
    }
    const words = rest.slice(1).join(' ').trim();
    if (!words && !flags.category) usage(shape);
    const query = new URLSearchParams({ q: words });
    if (flags.category) query.set('category', flags.category);
    if (flags.k) query.set('k', flags.k);
    if (flags.offset) query.set('offset', flags.offset);
    const result = await api('GET', `/icons/search?${query}`);
    return out(result, () => {
      if (result.icons.length === 0) return console.log(`(no icon matches "${words}": try other words, a synonym or a broader term)`);
      for (const icon of result.icons) console.log(`${icon.name}  [${icon.categories.join(', ')}]  ${icon.tags.slice(0, 8).join(', ')}`);
      if (result.total > result.icons.length) console.log(`(${result.icons.length} of ${result.total}: refine the words, add --category, or --offset ${result.icons.length} for the next ones)`);
    });
  }

  if (command === 'memory') {
    // Global: funciona en cualquier carpeta, no necesita un repo registrado.
    await checkApp();
    const query = new URLSearchParams();
    if (flags.tags) query.set('tags', flags.tags);
    if (flags.group) query.set('group', flags.group);
    const result = await api('GET', `/developer-memory${query.size ? `?${query}` : ''}`);
    return out(result, () => {
      if (result.groups.length === 0) {
        console.log('(no guidelines match' + (result.tags.length ? ` the tags: ${result.tags.join(', ')}` : '') + ')');
        if (result.vocabulary?.length) console.log(`Tags that exist (retry with one of them if it is close to your task): ${result.vocabulary.join(', ')}`);
        return;
      }
      for (const group of result.groups) {
        console.log(`${group.name}${group.description ? ` — ${group.description}` : ''}`);
        for (const path of group.avoids) console.log(`  avoid:       ${path}`);
        for (const path of group['developer-preferences']) console.log(`  preference:  ${path}`);
      }
    });
  }
  if (command === 'memory-proposals') {
    await checkApp();
    if (rest[0]) {
      const item = await api('GET', `/developer-memory/proposals/${encodeURIComponent(rest[0])}`);
      return out(item, () => {
        printMemoryProposal(item);
        for (const problem of item.problems) console.log(`  problem: ${problem}`);
      });
    }
    const items = await api('GET', '/developer-memory/proposals');
    return out(items, () => (items.length ? items.forEach(printMemoryProposal) : console.log('(no memory proposals yet)')));
  }
  if (command === 'new' && rest[0] === 'memory') {
    // Global como `ak memory`: funciona en cualquier carpeta; si estas en un repo registrado, queda anotado como origen.
    const file = rest[1];
    if (!file || !flags.reason || !flags.context) usage('usage: ak new memory <file> --reason "why it is worth remembering" --context "where it applies" [--target group/file.md] [--group g] [--spec s --plan p --fase f]');
    let content;
    try {
      content = readFileSync(resolve(file), 'utf8');
    } catch {
      usage(`cannot read ${file}`);
    }
    await checkApp();
    let repoName;
    try {
      repoName = basename(findRepo().root);
    } catch {
      repoName = undefined;
    }
    const agentName = process.env.AGENT_KANBAN_AGENT;
    const proposal = await api('POST', '/developer-memory/proposals', {
      content,
      reason: flags.reason,
      context: flags.context,
      ...(flags.target && { target: flags.target }),
      ...(flags.group && { group: flags.group }),
      file: basename(file).replace(/\.md$/i, ''),
      ...(flags.spec && { spec: flags.spec }),
      ...(flags.plan && { plan: flags.plan }),
      ...(flags.fase && { fase: flags.fase }),
      ...(agentName && { agentName }),
      ...(repoName && { repo: repoName }),
    });
    return out(proposal, () => {
      printMemoryProposal(proposal);
      console.log('PENDING: the human reviews it in the app; it is not in the memory and you cannot approve it. Check later with: ak memory-proposals ' + proposal.id);
      if (proposal.hint) console.log('NOTE: ' + proposal.hint);
    });
  }
  if (command === 'report-bug' || command === 'report-bug-issues' || command === 'report-bug-comment') {
    // Globales como `ak memory`: el destino sale de GET /tool-reports/target, no del repo actual.
    if (command === 'report-bug') {
      const shape = 'report-bug "Title" --steps "…" --expected "…" --actual "…" [--body "…"] [--priority low|medium|high|critical]';
      if (!rest[0] || !flags.steps || !flags.expected || !flags.actual) usage(`usage: ak ${shape}`);
      if (flags.priority && !['low', 'medium', 'high', 'critical'].includes(flags.priority)) usage('--priority must be low, medium, high or critical');
      await checkApp();
      await toolTarget();
      const origin = originRepoId();
      try {
        const item = await api('POST', '/tool-reports', {
          title: rest[0],
          steps: flags.steps,
          expected: flags.expected,
          observed: flags.actual,
          ...(flags.body && { description: flags.body }),
          ...(flags.priority && { priority: flags.priority }),
          ...(origin && { originRepoId: origin }),
        });
        return out(item, () => {
          console.log(`${item.id}  [${item.status}]  ${item.title}`);
          console.log(`path: ${item.path}`);
        });
      } catch (error) {
        const similar = error instanceof ApiError && error.status === 409 && /similar open issue already exists: (\S+)/.exec(error.message);
        if (!similar) throw error;
        console.error(`error: a similar issue already exists: ${similar[1]}. Comment there with \`ak report-bug-comment ${similar[1]} "text"\` instead of reporting it twice.`);
        process.exit(1);
      }
    }
    if (command === 'report-bug-comment' && rest.length < 2) usage('usage: ak report-bug-comment <id> "Text"');
    await checkApp();
    await toolTarget();
    if (command === 'report-bug-issues') {
      const items = await api('GET', '/tool-reports/issues');
      return out(items, () => (items.length ? items.forEach((item) => console.log(`${item.id}  [${item.status}]  ${item.title}`)) : console.log('(no issues yet)')));
    }
    const item = await api('POST', `/tool-reports/issues/${encodeURIComponent(rest[0])}/comments`, { text: rest.slice(1).join(' ') });
    return out(item, () => console.log(`comment saved on ${item.id}`));
  }
  if (command === 'restart-app') {
    // Reiniciar la app para cargar un cambio de su propio codigo: los agentes siguen en el anfitrion y nadie se pausa. Espera a que vuelva.
    if (!flags.reason) usage('usage: ak restart-app --reason "why, in one short sentence"');
    await checkApp();
    const answer = await api('POST', '/state/restart', { reason: flags.reason });
    if (!answer.restarting) {
      console.error(`error: the app cannot restart by itself: ${answer.reason}`);
      process.exit(1);
    }
    if (answer.waitingFor?.length) console.error(`Esperando a ${answer.waitingFor.join(' y ')} antes de reiniciar…`);
    const started = Date.now();
    const up = () =>
      fetch(`${BASE}/health`, { signal: AbortSignal.timeout(1000) }).then(
        (r) => r.ok,
        () => false,
      );
    // Primero se va (puede esperar hasta 5 min a lo que la app tiene a medias) y luego vuelve.
    for (const deadline = Date.now() + 6 * 60_000; (await up()) && Date.now() < deadline;) await pause(500);
    for (const deadline = Date.now() + 3 * 60_000; !(await up()) && Date.now() < deadline;) await pause(500);
    if (!(await up())) {
      console.error('error: the app did not come back in 3 minutes. Tell the human to open it.');
      process.exit(1);
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    return out({ restarted: true, seconds }, () => console.log(`La app se reinició (${seconds} s).`));
  }
  const { root, repoId } = findRepo();
  await checkApp();
  // `--project <clave>` (solo `ak ai …`): otro proyecto de IA del repo, con sus trazas, prompts y datos (`ak ai projects`).
  if (flags.project !== undefined && command !== 'ai') usage('--project only works with `ak ai …`');
  const repo = `/repos/${encodeURIComponent(flags.project === undefined ? repoId : `${repoId}~${flags.project}`)}`;
  const enc = encodeURIComponent;
  const need = (count, shape) => rest.length < count && usage(`usage: ak ${shape}`);

  switch (command) {
    case 'register': {
      const registered = await api('POST', '/repos', { path: root });
      return out(registered, () => console.log(`registered ${registered.repoId}  ${registered.path}  [${registered.status}]`));
    }
    case 'specs': {
      const specs = await api('GET', `${repo}/specs`);
      return out(specs, () => (specs.length ? specs.forEach(printSpec) : console.log('(no specs yet — ak new spec "Title")')));
    }
    case 'issues': {
      const items = await api('GET', `${repo}/issues`);
      return out(items, () => items.forEach((item) => console.log(`${item.id}  [${item.status}]  ${item.title}`)));
    }
    case 'issue': {
      need(1, 'issue <id>');
      const item = await api('GET', `${repo}/issues/${enc(rest[0])}`);
      return out(item, () => console.log(JSON.stringify(item, null, 2)));
    }
    case 'issue-comment': {
      need(2, 'issue-comment <id> "Text"');
      const item = await api('POST', `${repo}/issues/${enc(rest[0])}/comments`, { text: rest.slice(1).join(' ') });
      return out(item, () => console.log(`comment saved: ${item.id}`));
    }
    case 'demos': {
      const items = await api('GET', `${repo}/demos`);
      return out(items, () => {
        if (!items.length) return console.log('(no demos yet — an e2e makes one with startDemo from e2e/harness/demo.ts)');
        for (const item of items) console.log(`${item.id}  [${item.frames} frames]  ${item.title}\n  e2e: ${item.e2e}\n  script: ${item.path}`);
      });
    }
    case 'video-tools': {
      const state = await api('GET', '/video-tools');
      return out(state, () => {
        for (const tool of state.tools) console.log(`${tool.id.padEnd(10)}  [${tool.status}]  ${tool.version ?? '-'}${tool.message ? `  — ${tool.message}` : ''}`);
        console.log(state.ready ? 'everything the reels need is installed' : 'something is missing: the human installs it from the Marketing tab of the repo information page');
        console.log(state.studioReady ? 'the video studio engine (HyperFrames + FFmpeg) is ready' : 'the video studio engine is NOT ready (HyperFrames or FFmpeg missing): the human installs it from the Marketing tab; do not try to render a piece without it');
        console.log(state.chartsReady ? 'charts and diagrams (ECharts + D2) are ready' : 'charts and diagrams are NOT ready (ECharts or D2 missing): the human installs them from the piece page; do not draw a chart by hand without them');
      });
    }
    case 'editable': {
      const piece = rest[0];
      if (!piece) usage('usage: ak editable <piece> [report|review|apply|snapshot]');
      const base = `${repo}/design-import/${enc(piece)}`;
      const action = rest[1] ?? 'report';
      if (action === 'apply') {
        if (!rest[2]) usage("usage: ak editable <piece> apply '<json steps>'");
        const result = await api('POST', `${base}/apply`, { steps: JSON.parse(rest[2]) });
        return out(result, () => {
          console.log(`changed: ${result.changed.join(', ')}`);
          for (const warning of result.review.warnings) console.log(`gate ${warning.code} ${warning.slide}/${warning.id}: ${warning.message}`);
        });
      }
      if (action === 'snapshot') {
        const slide = flags.slide ?? 'lamina-1';
        const result = await api('POST', `${base}/snapshot`, { slide });
        return out(result, () => console.log(`photo: ${result.absolute}  (open it with Read)`));
      }
      if (action === 'review') {
        const review = await api('GET', `${base}/review`);
        return out(review, () => {
          console.log(`${review.editablePercent} % editable`);
          for (const warning of review.warnings) console.log(`${warning.code} ${warning.slide}/${warning.id}: ${warning.message}`);
        });
      }
      const report = await api('GET', base);
      return out(report, () => {
        if (!report) return console.log('(not imported: the person does it from the piece, «Pasar a capas editables»)');
        console.log(`document: ${report.document}`);
        for (const slide of report.slides)
          console.log(
            `${slide.slide} (${slide.file}): ${slide.report.asImage ? 'delivered as an image' : `${slide.report.editablePercent} % editable, ${slide.report.nativePercent} % native`}, SSIM ${slide.report.ssim}; ${slide.layers.map((layer) => `${layer.id}[${layer.kind}]`).join(' ')}`,
          );
      });
    }
    case 'estilo': {
      if (rest[0] === 'senales') {
        const info = await api('GET', `${repo}/studio-signals`);
        return out(info, () => {
          for (const signal of info.signals.slice(0, 40)) console.log(`${signal.at.slice(0, 16)} ${signal.kind}${signal.pieceId ? ` ${signal.pieceId}` : ''}${signal.direction ? ` [${signal.direction}]` : ''}: ${signal.detail}`);
          for (const example of info.bankExamples.slice(0, 20)) console.log(`bank ${example.verdict}: «${example.title}» ${example.why}`);
          if (!info.signals.length) console.log('(no signals yet)');
        });
      }
      if (rest[0] === 'videos') {
        const info = await api('GET', `${repo}/style-videos`);
        return out(info, () => {
          if (info.problem) console.log(`PROBLEM: ${info.problem}`);
          if (!info.items.length) return console.log('(no video references yet: the person adds them in Marketing > Estilo)');
          for (const item of info.items) console.log(`${item.id}  ${item.favorite ? '★ ' : ''}${item.no ? '[NO: do not follow it] ' : ''}${item.state}${item.tags.length ? ` #${item.tags.join(' #')}` : ''}${item.why ? ` «${item.why}»` : ''}\n  ${item.sheetPath}`);
        });
      }
      if (rest[0] === 'gusto') {
        const taste = await api('GET', `${repo}/style-taste`);
        return out(taste, () => {
          console.log(taste.profile ? `PROFILE (approved by the person):\n${taste.profile}` : '(no approved taste profile yet)');
          console.log(`votes: ${taste.votes.total} (${taste.votes.decided} with a winner)`);
          if (taste.calibration) console.log(`critic agrees with the person: ${taste.calibration.withFavorites.agree}/${taste.calibration.withFavorites.asked} with favorites, ${taste.calibration.withoutFavorites.agree}/${taste.calibration.withoutFavorites.asked} without`);
          for (const look of taste.looks.slice(0, 6)) console.log(`look: «${look.title}» ${look.options.find((option) => option.id === look.used)?.title ?? ''}`);
        });
      }
      if (rest[0] === 'direcciones') {
        const dirs = await api('GET', `${repo}/style-directions`);
        return out(dirs, () => {
          for (const problem of dirs.problems) console.log(`PROBLEM: ${problem}`);
          for (const item of dirs.items.filter((entry) => entry.layer !== 'catalogo'))
            console.log(
              `${item.key}  ${item.isDefault ? '[DEFAULT] ' : ''}${item.roulette ? '' : '[not in the roulette] '}${item.name}: ${item.logic}${
                item.design
                  ? `\n  colors ${Object.entries(item.design.colores)
                      .map(([role, hex]) => `${role} ${hex}`)
                      .join(', ')} | fonts ${item.design.tipografias.titulares} / ${item.design.tipografias.texto}`
                  : ''
              }`,
            );
          console.log(`(+ ${dirs.items.filter((entry) => entry.layer === 'catalogo').length} of the catalog; the person manages them in Marketing > Estilo > Direcciones)`);
        });
      }
      if (rest[0] !== 'referencias') usage('usage: ak estilo referencias | ak estilo direcciones | ak estilo gusto | ak estilo senales | ak estilo videos');
      const info = await api('GET', `${repo}/style/references`);
      return out(info, () => {
        for (const problem of info.problems) console.log(`PROBLEM: ${problem}`);
        if (!info.items.length) return console.log('(no style references yet: the person adds them in Marketing > Estilo)');
        const rank = (item) => (item.no ? 2 : item.favorite ? 0 : 1);
        for (const item of [...info.items].sort((a, b) => rank(a) - rank(b)))
          console.log(
            `${item.layer}:${item.id}  ${item.favorite ? '★ ' : ''}${item.no ? '[NO: do not follow it] ' : ''}${item.tags.length ? `#${item.tags.join(' #')} ` : ''}${item.why ? `«${item.why}» ` : ''}\n  ${item.absolute}${item.ficha ? `\n  ficha: ${item.ficha.vemos} | capa a tomar: ${item.ficha.capa}` : ''}`,
          );
      });
    }
    case 'studio': {
      const shape = 'usage: ak studio  |  ak studio piece <piece>  |  ak studio check [<piece>] [--only marca,video-gate,...] [--file film/index.html] [--expect file:WxH[@seconds]]... [--expect-duration s]';
      if (!rest[0]) {
        const items = await api('GET', `${repo}/design-studio/pieces`);
        return out(items, () => {
          if (!items.length) return console.log('(no pieces yet: the human creates them from the Marketing tab, «Piezas de vídeo»)');
          for (const item of items)
            console.log(
              `${item.id}  [${item.stage} · ${item.status}${item.mode === 'jurado' ? ' · jurado mode' : ''}${item.waitingFor ? ` · waiting for approval of ${item.waitingFor}` : ''}]  ${item.title}  — spent ${item.spentUsd.toFixed(2)} of ${item.capUsd} USD\n  dir: ${item.dir}`,
            );
        });
      }
      if (rest[0] === 'estimate') {
        const query = new URLSearchParams();
        for (const name of ['kind', 'format', 'seconds', 'mode']) if (flags[name]) query.set(name, String(flags[name]));
        const info = await api('GET', `${repo}/design-studio/estimates?${query.toString()}`);
        return out(info, () => {
          const fixed = (value) => value.toFixed(2);
          console.log(
            `${info.kind}${info.format ? ` ${info.format}` : ''}${info.seconds ? ` ${info.seconds} s` : ''} — mode ${info.mode} — ${info.measured ? 'measured' : 'STARTING range, not measured'}: ${fixed(info.total.lowUsd)} to ${fixed(info.total.highUsd)} USD in all (model-equivalent dollars: your quota, not a charge)`,
          );
          for (const stage of info.stages) console.log(`  ${stage.label.padEnd(20)} boss ${fixed(stage.lowUsd)} to ${fixed(stage.highUsd)}${info.mode === 'jurado' ? `  + jury ${fixed(stage.juryLowUsd)} to ${fixed(stage.juryHighUsd)}` : ''}`);
          if (info.mode === 'jurado') console.log(`  The jury adds ${fixed(info.jury.lowUsd)} to ${fixed(info.jury.highUsd)} USD (the high end counts one round of «rehacer» in every stage). At the cap the piece is delivered with warnings, not paused.`);
        });
      }
      if (rest[0] === 'jury') {
        const info = await api('GET', `${repo}/design-studio/jury`);
        return out(info, () => {
          console.log(info.ready ? `jurado mode CAN be chosen${info.forced ? ' (conditions FORCED for tests)' : ''}` : `jurado mode CANNOT be chosen yet: ${info.reason}`);
          for (const condition of info.conditions) console.log(`  ${condition.ok ? 'ok     ' : 'MISSING'} ${condition.label}${condition.reason ? ` — ${condition.reason}` : ''}`);
        });
      }
      if (rest[0] === 'piece') {
        const id = rest[1] || process.env.AK_STUDIO_PIECE;
        if (!id) usage(shape);
        const item = await api('GET', `${repo}/design-studio/pieces/${enc(id)}`);
        return out(item, () => {
          console.log(`${item.id}  [${item.stage} · ${item.status}]  ${item.title}`);
          for (const [name, path] of Object.entries(item.files)) console.log(`  ${name.padEnd(12)} ${path}`);
        });
      }
      if (rest[0] === 'capture' || rest[0] === 'record') {
        const piece = process.env.AK_STUDIO_PIECE;
        if (!piece) usage('inside the studio session only (AK_STUDIO_PIECE is not set): ' + shape);
        if (!rest[1]) usage(`usage: ak studio ${rest[0]} <route> [--name n] [--accion "click:Nuevo"]... [--viewport 1440x900]${rest[0] === 'record' ? ' [--seconds 25]' : ''}`);
        const body = {
          route: rest[1],
          ...(flags.name && { name: flags.name }),
          ...(flags.accion && { actions: flags.accion }),
          ...(flags.viewport && { viewport: flags.viewport }),
          ...(flags.seconds && { seconds: Number(flags.seconds) }),
        };
        const result = await api('POST', `${repo}/design-studio/pieces/${enc(piece)}/${rest[0] === 'record' ? 'recordings' : 'screens'}`, body);
        if (!result.ok) process.exitCode = 1;
        return out(result, () => {
          if (result.ok)
            console.log(
              `${rest[0] === 'record' ? 'recorded' : 'captured'}: ${result.absolute}  (${result.title || result.finalUrl}${result.width ? `, ${result.width}x${result.height}` : ''}${result.seconds ? `, ${result.seconds} s` : ''}) — open it with Read; list it in plan.json > scenes[].screens as ${result.file}`,
            );
          else if (result.blocked) {
            console.log(`NOT DELIVERED: the disclosure gate gave ${result.blocked.salida} (${result.blocked.salida === 1 ? 'it shows something the policy does not let tell' : 'it could not be checked'}): ${result.blocked.motivo}`);
            for (const item of result.blocked.hallazgos) console.log(`  · ${item.texto} — ${item.porque}`);
            console.log('Pick another screen, another route or other actions that avoid it. Never draw the screen yourself.');
          } else console.log(`FAILED: ${result.error}${result.title ? ` (the page showed «${result.title}» at ${result.finalUrl})` : ''}`);
        });
      }
      if (rest[0] === 'imagen') {
        const piece = process.env.AK_STUDIO_PIECE;
        if (!piece) usage('inside the studio session only (AK_STUDIO_PIECE is not set): ' + shape);
        if (!flags.tipo || !flags.prompt)
          usage('usage: ak studio imagen --tipo foto|ilustracion|3d|recorte|textura|surreal|collage --prompt "<what to draw>" [--fondo transparente|opaco] [--ref recursos/x.png]... [--nombre n] [--formato 4:5|1:1|9:16] [--calidad low|medium|high]');
        const fondo = { transparente: 'transparent', opaco: 'opaque' };
        if (flags.fondo && !fondo[flags.fondo]) usage('--fondo is transparente or opaco');
        const body = {
          kind: flags.tipo,
          prompt: flags.prompt,
          ...(flags.fondo && { background: fondo[flags.fondo] }),
          ...(flags.ref && { references: flags.ref }),
          ...((flags.nombre || flags.name) && { name: flags.nombre || flags.name }),
          ...(flags.formato && { format: flags.formato }),
          ...(flags.tamano && { size: flags.tamano }),
          ...(flags.calidad && { quality: flags.calidad }),
        };
        const result = await api('POST', `${repo}/design-studio/pieces/${enc(piece)}/images`, body);
        return out(result, () =>
          console.log(
            `made: ${result.absolute}  (${result.kind}, ${result.size}${result.transparent ? ', transparent background' : ''}, ~${result.costUsd} USD; ${result.made} of ${result.max} for this piece) — open it with Read and use it from your composition (copy it to film/assets/ if the render needs it)`,
          ),
        );
      }
      if (rest[0] === 'recursos') {
        const piece = rest[1] || process.env.AK_STUDIO_PIECE;
        if (!piece) usage('usage: ak studio recursos [<piece>]');
        const info = await api('GET', `${repo}/design-studio/pieces/${enc(piece)}/images`);
        return out(info, () => {
          if (info.problem) console.log(`PROBLEM: ${info.problem}`);
          if (!info.items.length) return console.log('(no generated images yet: make one with `ak studio imagen --tipo ... --prompt ...`)');
          console.log(`${info.items.length} of ${info.max} images`);
          for (const item of info.items) console.log(`${item.file}  [${item.kind} · ${item.size}${item.transparent ? ' · transparent' : ''} · ~${item.costUsd} USD]  ${item.prompt.slice(0, 100)}\n  ${item.absolute}`);
        });
      }
      if (rest[0] === 'captures') {
        const piece = rest[1] || process.env.AK_STUDIO_PIECE;
        if (!piece) usage('usage: ak studio captures [<piece>]');
        const info = await api('GET', `${repo}/design-studio/pieces/${enc(piece)}/screens`);
        return out(info, () => {
          if (info.problem) console.log(`PROBLEM: ${info.problem}`);
          if (!info.items.length) return console.log('(no screens yet: take them with `ak studio capture <route>`)');
          for (const item of info.items)
            console.log(`${item.file}  [${item.source}${item.source === 'agente' ? ' — NO ORIGIN: it does not count as a real screen' : ''}]${item.route ? `  ${item.route}` : ''}${item.actions.length ? `  after ${item.actions.join(' → ')}` : ''}\n  ${item.absolute}`);
        });
      }
      if (rest[0] === 'app') {
        const info = await api('GET', `${repo}/design-studio/app`);
        return out(info, () => {
          const { access, session } = info;
          console.log(`app of the repo: ${access.state}${access.launch ? ` — \`${access.launch.command}\` (${access.launch.kind})` : ''}${session.state !== 'stopped' ? `  [running: ${session.state}]` : ''}`);
          if (access.state === 'concedido') console.log('You can take real screens: `ak studio capture <route>` (the app starts and stops by itself).');
          else if (access.state === 'sin-comando') console.log('No command to start the app is known: the human gives it in the piece page. Go on WITHOUT real screens of the product; never draw them.');
          else console.log('The human has not allowed the app yet (the piece page asks her). Go on WITHOUT real screens of the product; never draw them, and say so in your brief.');
        });
      }
      if (rest[0] === 'helper' || rest[0] === 'helpers') {
        const piece = process.env.AK_STUDIO_PIECE;
        if (!piece) usage('inside the studio session only (AK_STUDIO_PIECE is not set): ' + shape);
        if (rest[0] === 'helpers') {
          const items = await api('GET', `${repo}/design-studio/pieces/${enc(piece)}/helpers`);
          return out(items, () => {
            if (!items.length) return console.log('(no helpers yet)');
            for (const item of items) console.log(`${item.id}  [${item.status}]  ${item.role}  — ${item.costUsd.toFixed(2)} USD  zone: ${item.zone.join(', ')}${item.doing ? `\n  now: ${item.doing}` : ''}`);
          });
        }
        if (!rest[1] || !rest[2]) usage('usage: ak studio helper <role> "<task>" [--writes film/escena-3.html,sonido/]');
        const body = {
          role: rest[1],
          task: rest.slice(2).join(' '),
          ...(flags.writes && {
            writes: String(flags.writes)
              .split(',')
              .map((item) => item.trim())
              .filter(Boolean),
          }),
          ...(process.env.AK_STUDIO_HELPER && { fromHelper: process.env.AK_STUDIO_HELPER }),
        };
        const helper = await api('POST', `${repo}/design-studio/pieces/${enc(piece)}/helpers`, body);
        return out(helper, () => console.log(`helper ${helper.id} started (${helper.role}); zone: ${helper.zone.join(', ')}. Do your own part and end your turn: the app wakes you with its report`));
      }
      if (rest[0] === 'render' || rest[0] === 'snapshot') {
        // El render lo hace la app AISLADO (sin internet ni lectura de lo ajeno): el agente no ejecuta hyperframes ni FFmpeg sobre una composicion.
        const piece = process.env.AK_STUDIO_PIECE;
        if (!piece) usage('inside the studio session only (AK_STUDIO_PIECE is not set): ' + shape);
        const body =
          rest[0] === 'render'
            ? { ...(flags.dir && { dir: flags.dir }), ...(flags.quality && { quality: flags.quality }), ...(flags.out && { out: flags.out }), ...(flags.workers && { workers: Number(flags.workers) }) }
            : {
                ...(flags.dir && { dir: flags.dir }),
                at: String(flags.at || '')
                  .split(',')
                  .map(Number),
                ...(flags.out && { out: flags.out }),
              };
        if (rest[0] === 'snapshot' && !flags.at) usage('usage: ak studio snapshot [--dir film] --at 1,5,12 [--out snapshots]');
        const result = await api('POST', `${repo}/design-studio/pieces/${enc(piece)}/${rest[0]}`, body);
        if (!result.ok) process.exitCode = 1;
        return out(result, () => {
          console.log(result.ok ? (rest[0] === 'render' ? `rendered: ${result.output} (${Math.round(result.ms / 1000)} s)` : `snapshots: ${result.files.join(', ')} (open them with Read)`) : 'FAILED:');
          for (const line of result.tail || []) console.log(`  ${line}`);
          for (const line of result.warnings || []) console.log(`  FONT WARNING: ${line}`);
        });
      }
      if (rest[0] === 'voz') {
        // La voz del video: la APP narra film/voz.json (gratis con Kokoro, o la voz de pago que la persona aprobo) y escribe film/voz/<escena>.wav y film/transcript.json. El agente nunca llama a un proveedor de voz.
        const piece = process.env.AK_STUDIO_PIECE || rest[1];
        if (!piece) usage('usage: ak studio voz [<piece>]  (inside the studio session the piece is implicit)');
        const result = await api('POST', `${repo}/design-studio/pieces/${enc(piece)}/voice`, {});
        return out(result, () => {
          if (!result.transcript) return console.log(`${result.voice.engine === 'ninguna' ? 'the person chose no voice for this video: do not add one' : 'no voice'}`);
          for (const scene of result.scenes) {
            const fits = scene.sceneSeconds === null ? '' : scene.seconds > scene.sceneSeconds + 0.1 ? `  DOES NOT FIT: the scene lasts ${scene.sceneSeconds.toFixed(1)} s` : `  (scene ${scene.sceneSeconds.toFixed(1)} s)`;
            console.log(`  ${scene.id}: ${scene.seconds.toFixed(2)} s${scene.reused ? ' (unchanged, reused)' : ''}${fits}  -> film/voz/${scene.id}.wav`);
          }
          console.log(`words with their time in the video: ${result.transcript} (the HyperFrames transcript shape: build the captions from it)`);
        });
      }
      if (rest[0] === 'pdf') {
        const piece = process.env.AK_STUDIO_PIECE;
        if (!piece) usage('inside the studio session only (AK_STUDIO_PIECE is not set): ' + shape);
        if (!flags.files || !flags.out) usage('usage: ak studio pdf --files entrega/a/01.png,entrega/a/02.png --out entrega/a/carrusel.pdf');
        const files = String(flags.files)
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean);
        const result = await api('POST', `${repo}/design-studio/pieces/${enc(piece)}/pdf`, { files, out: flags.out });
        return out(result, () => console.log(`pdf: ${result.out} (${result.pages} pages of ${result.width}x${result.height}, ${Math.round(result.bytes / 1024)} KB)`));
      }
      if (rest[0] !== 'check') usage(shape);
      // La pieza va en AK_STUDIO_PIECE dentro de la sesion del jefe: `ak studio check --only marca --file film/index.html` basta.
      const id = rest[1] || process.env.AK_STUDIO_PIECE;
      if (!id) usage(shape);
      const body = {
        ...(flags.only && {
          only: String(flags.only)
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean),
        }),
        ...(flags.file && { file: flags.file }),
        ...(flags.expect && { expect: flags.expect }),
        ...(flags['expect-duration'] && { expectDuration: Number(flags['expect-duration']) }),
      };
      const report = await api('POST', `${repo}/design-studio/pieces/${enc(id)}/check`, body);
      if (!report.ok) process.exitCode = report.results.some((result) => result.code === 1) ? 1 : 2;
      return out(report, () => {
        for (const result of report.results) {
          console.log(`${result.code === 0 ? 'PASS' : result.code === 1 ? 'FAIL' : 'COULD NOT CHECK'}  [${result.id}] ${result.summary}`);
          for (const finding of result.findings) console.log(`    ${finding.severity === 'error' ? 'error  ' : 'warning'} ${finding.file ?? ''}${finding.line ? `:${finding.line}` : ''}  [${finding.rule}] ${finding.message}`);
        }
        console.log(report.ok ? 'every check passed (exit 0)' : 'NOT passed: fix the FAIL ones; a check that COULD NOT CHECK (exit 2) is not a pass: say so, do not ignore it');
      });
    }
    case 'campaign': {
      const shape = 'usage: ak campaign  |  ak campaign <campaign>  |  ak campaign board <campaign>';
      if (!rest[0]) {
        const items = await api('GET', `${repo}/campaigns`);
        return out(items, () => {
          if (!items.length) return console.log('(no campaigns yet: the human creates them from the Marketing tab, «Campañas»)');
          for (const item of items)
            console.log(`${item.id}  [${item.status} · brief ${item.approval}${item.mode === 'jurado' ? ' · jurado mode' : ''}]  ${item.title}  — ${item.pieces} pieces, ${item.forYou} waiting for the person, spent ${item.spentUsd.toFixed(2)} of ${item.capUsd ?? '-'} USD`);
        });
      }
      if (rest[0] === 'board') {
        if (!rest[1]) usage(shape);
        const board = await api('GET', `${repo}/campaigns/${enc(rest[1])}/board`);
        return out(board, () => {
          console.log(`${board.campaignId}  [${board.status}]  ${board.title}  — spent ${board.spentUsd.toFixed(2)} of ${board.capUsd ?? '-'} USD, ${board.forYou} waiting for the person`);
          for (const column of board.columns) {
            console.log(`  ${column.label}: ${column.cards.length}`);
            for (const card of column.cards)
              console.log(
                `    ${card.pieceId}  [${card.status}${card.forYou ? ' · waits for the person' : ''}${card.mode === 'jurado' ? ' · jurado mode' : ''}${card.warnings.length ? ' · with warnings' : ''}]  ${card.title}  — ${card.spentUsd.toFixed(2)} of ${card.capUsd} USD${card.juryUsd ? ` (jury ${card.juryUsd.toFixed(2)})` : ''}`,
              );
          }
          if (board.notCreated) console.log(`  (${board.notCreated} accepted pieces are not created yet)`);
        });
      }
      const item = await api('GET', `${repo}/campaigns/${enc(rest[0])}`);
      return out(item, () => {
        console.log(`${item.id}  [${item.status} · brief ${item.approval}]  ${item.title}`);
        if (item.problem) console.log(`  PROBLEM in CAMPANA.md: ${item.problem}`);
        for (const [name, path] of Object.entries(item.paths)) console.log(`  ${name.padEnd(9)} ${path}`);
      });
    }
    case 'startup': {
      if (rest[0] === 'check') {
        const item = await api('GET', `${repo}/startup/check`);
        if (!item.ok) process.exitCode = 1;
        return out(item, () => printStartupCheck(item));
      }
      const item = await api('GET', `${repo}/startup`);
      item.productKnowledge = await api('GET', `${repo}/product-knowledge`).catch(() => null);
      return out(item, () => printStartup(item));
    }
    case 'gallery': {
      const query = new URLSearchParams();
      const words = rest[0] === 'search' ? rest.slice(1).join(' ').trim() : rest.join(' ').trim();
      if (words) query.set('q', words);
      if (flags.tag) query.set('tag', flags.tag);
      const result = await api('GET', `${repo}/startup/gallery${query.size ? `?${query}` : ''}`);
      return out(result, () => {
        if (result.images.length === 0)
          return console.log(result.total === 0 ? '(the brand gallery is empty)' : `(no image matches${words ? ` "${words}"` : ''}${flags.tag ? ` with the tag "${flags.tag}"` : ''}: try other words, a synonym or fewer words; ${result.total} images in the gallery)`);
        for (const image of result.images) {
          console.log(`${image.path}${image.tags.length ? `  [${image.tags.join(', ')}]` : ''}`);
          if (image.description) console.log(`  ${image.description}`);
        }
        console.log(`(${result.images.length} of ${result.total} images; the path goes in \`image\`, the absolute one is in --json)`);
      });
    }
    case 'pitch': {
      // Solo el editor de diapositivas abierto: el asesor ve y cambia el diseno que la persona tiene delante (ver `ak marketing editor`, que es lo mismo para un post).
      const shape = `usage: ak pitch editor get [--slide n]  |  snapshot [--slide n]  |  apply '<json>'`;
      if (rest[0] !== 'editor' || !['get', 'apply', 'snapshot'].includes(rest[1])) usage(shape);
      if (rest[1] === 'snapshot') {
        const item = await api('POST', `${repo}/pitch/editor/snapshot`, flags.slide ? { slide: Number(flags.slide) } : {});
        return out(item, () => {
          console.log(`snapshot of slide ${item.slide} (${item.size.width}x${item.size.height}): ${item.absolute}`);
          console.log('open it with the Read tool to see it');
        });
      }
      let payload = { action: rest[1] };
      if (rest[1] === 'get' && flags.slide) payload.slide = Number(flags.slide);
      if (rest[1] === 'apply') {
        if (!rest[2]) usage(shape);
        const text = rest[2] === '-' ? readFileSync(0, 'utf8') : rest[2];
        try {
          payload = { ...JSON.parse(text), action: 'apply' };
        } catch {
          usage('the JSON of apply is not valid JSON');
        }
      }
      const item = await api('POST', `${repo}/pitch/editor`, payload);
      return console.log(JSON.stringify(item, null, 2));
    }
    case 'marketing': {
      if (rest[0] === 'new') {
        if (!rest[1]) usage('usage: ak marketing new "Title" [--format post|carrusel] [--aspect 4:5|1:1]');
        const item = await api('POST', `${repo}/marketing/posts`, { title: rest[1], ...(flags.format && { format: flags.format }), ...(flags.aspect && { aspect: flags.aspect }) });
        return out(item, () => {
          console.log(`post created: ${item.id}`);
          console.log(`write its content in: ${item.file}`);
          console.log(`images go in: ${item.dir}`);
        });
      }
      if (rest[0] === 'editor') {
        const shape = `usage: ak marketing editor <post> get [--slide n]  |  snapshot [--slide n]  |  apply '<json>'`;
        if (!rest[1] || !['get', 'apply', 'snapshot'].includes(rest[2])) usage(shape);
        if (rest[2] === 'snapshot') {
          const item = await api('POST', `${repo}/marketing/posts/${enc(rest[1])}/editor/snapshot`, flags.slide ? { slide: Number(flags.slide) } : {});
          return out(item, () => {
            console.log(`snapshot of slide ${item.slide} of variant ${item.variant} (${item.size.width}x${item.size.height}): ${item.absolute}`);
            console.log('open it with the Read tool to see it');
          });
        }
        let payload = { action: rest[2] };
        if (rest[2] === 'get' && flags.slide) payload.slide = Number(flags.slide);
        if (rest[2] === 'apply') {
          if (!rest[3]) usage(shape);
          const text = rest[3] === '-' ? readFileSync(0, 'utf8') : rest[3];
          try {
            payload = { ...JSON.parse(text), action: 'apply' };
          } catch {
            usage('the JSON of apply is not valid JSON');
          }
        }
        const item = await api('POST', `${repo}/marketing/posts/${enc(rest[1])}/editor`, payload);
        return console.log(JSON.stringify(item, null, 2));
      }
      if (rest[0] === 'referencias' || rest[0] === 'referencia') {
        const printReference = (item) => {
          const m = item.metrics;
          console.log(
            `${item.id}  [${item.state ?? '?'}]  ${item.account ?? item.source ?? '?'}  ${item.duration ? `${item.duration}s` : ''}${m ? `  ${m.shots} shots (avg ${m.averageShot}s), ${m.wordsPerSecond} words/s, voice from ${m.voiceStart === null ? 'never (no voice)' : `${m.voiceStart}s`}` : ''}`,
          );
          console.log(`  url: ${item.url}`);
          if (item.error) console.log(`  failed at ${item.error.step}: ${item.error.message}`);
          if (item.state === 'ready') console.log(`  ficha:       ${item.sheet}\n  transcript:  ${item.transcript}\n  shots:       ${item.shots}\n  frames:      ${item.framesDir}`);
          for (const problem of item.problems) console.log(`  problem: ${problem}`);
        };
        if (rest[0] === 'referencia') {
          if (!rest[1]) usage('usage: ak marketing referencia <id>');
          const item = await api('GET', `${repo}/marketing/referencias/${enc(rest[1])}`);
          return out(item, () => printReference(item));
        }
        const items = await api('GET', `${repo}/marketing/referencias`);
        return out(items, () => (items.length ? items.forEach(printReference) : console.log('(the library is empty — the human adds reel links from the Marketing tab)')));
      }
      if (rest[0] === 'reels' || rest[0] === 'reel') {
        const printReel = (item) => {
          const editable = item.kind === 'editable';
          console.log(
            `${item.id}  ${editable ? '[editable]  ' : ''}${item.title ?? '(reel.json unreadable)'}  ${item.targetSeconds ? `${item.targetSeconds}s` : ''}  scenes: ${item.scenes.map((scene) => `${scene.id}${scene.image ? '+img' : ''}`).join(' ') || 'none'}${item.chosenHook ? `  hook: ${item.chosenHook}` : ''}${item.voice ? `  voice: ${item.voice}` : ''}`,
          );
          if (editable) console.log(`  reel.json:   ${item.file}\n  montaje.json: ${item.montajeFile}  (the app writes it: read it, never edit it by hand)`);
          else console.log(`  reel.json:  ${item.file}\n  script.md:  ${item.scriptFile}\n  scenes.js:  ${item.scenesFile}\n  video.json: ${item.videoFile}\n  images:     ${item.imagesDir}  (one PNG per scene, named like the scene)`);
          for (const problem of item.problems) console.log(`  problem: ${problem}`);
        };
        if (rest[0] === 'reel' && rest[1] === 'imagen') {
          const shape = 'usage: ak marketing reel imagen <reel> --prompt "<what to picture>" [--name <slug>] [--replace <clip>]';
          if (!rest[2] || !flags.prompt) usage(shape);
          const made = await api('POST', `${repo}/marketing/reels/${enc(rest[2])}/montaje/imagen`, { prompt: flags.prompt, ...(flags.name && { name: flags.name }), ...(flags.replace && { replace: flags.replace }) });
          return out(made, () => console.log(`image ${made.name}: ${made.path}${made.replaced ? `  (replaced the image of ${made.replaced.clip}; the old one is still ${made.replaced.previous})` : '  (add it to the reel with apply: an image element with this path)'}`));
        }
        if (rest[0] === 'reel' && rest[1] === 'stock') {
          const shape = 'usage: ak marketing reel stock <reel> search "<words>" [--video] [--provider pixabay|pexels] [--page n]  |  usar <provider>:<id> [--video] [--at s]';
          if (!rest[2] || !['search', 'usar'].includes(rest[3])) usage(shape);
          const kind = flags.video ? 'video' : 'foto';
          if (rest[3] === 'search') {
            const words = rest.slice(4).join(' ').trim();
            if (!words) usage(shape);
            const query = new URLSearchParams({ q: words, kind, ...(flags.provider && { provider: flags.provider }), ...(flags.page && { page: flags.page }) });
            const page = await api('GET', `${repo}/stock/search?${query}`);
            return out(page, () => {
              console.log(`${page.results.length} of ${page.total} ${kind === 'video' ? 'videos' : 'photos'} from ${page.provider}${page.cached ? ' (cached search)' : ''} for "${page.query}":`);
              for (const r of page.results) console.log(`  ${r.provider}:${r.id}  ${r.width}x${r.height}${r.duration ? `  ${r.duration}s` : ''}  by ${r.author}  ${r.pageUrl}`);
            });
          }
          const [provider, id] = String(rest[4] ?? '').split(':');
          if (!provider || !id) usage(shape);
          const used = await api('POST', `${repo}/stock/use`, { reel: rest[2], provider, id, kind, ...(flags.at !== undefined && { at: Number(flags.at) }) });
          return out(used, () => console.log(`${used.kind} ${used.clipId} (${used.width}x${used.height}${used.duration ? `, ${used.duration}s` : ''}) by ${used.author}: ${used.path}`));
        }
        if (rest[0] === 'reel' && rest[1] === 'sonidos') {
          const list = await api('GET', `${repo}/marketing/reels/_/montaje/sonidos`);
          return out(list, () => console.log(list.sounds.join('  ')));
        }
        if (rest[0] === 'reel' && rest[1] === 'musica') {
          const shape = 'usage: ak marketing reel musica <reel> --gratis --estilo warm|upbeat|calm|tech [--seconds 40] [--start s]  |  --ia --prompt "<describe the music>" [--seconds 40]';
          if (!rest[2] || (flags.gratis ? 1 : 0) + (flags.ia ? 1 : 0) !== 1) usage(shape);
          const body = { source: flags.gratis ? 'gratis' : 'ia', ...(flags.estilo && { style: flags.estilo }), ...(flags.prompt && { prompt: flags.prompt }), ...(flags.seconds && { seconds: Number(flags.seconds) }), ...(flags.start && { start: Number(flags.start) }) };
          const made = await api('POST', `${repo}/marketing/reels/${enc(rest[2])}/montaje/musica`, body);
          return out(made, () => console.log(`music ${made.clipId} (${made.seconds}s${made.trimmed ? ', trimmed to the reel with a fade out' : ''}): ${made.path}${made.credits !== null ? `  ·  ${made.credits} credits spent` : '  ·  free'}`));
        }
        if (rest[0] === 'reel' && rest[1] === 'sonido') {
          const shape = 'usage: ak marketing reel sonido <reel> <name> --at <s>   (the names: ak marketing reel sonidos)';
          if (!rest[2] || !rest[3] || flags.at === undefined) usage(shape);
          const added = await api('POST', `${repo}/marketing/reels/${enc(rest[2])}/montaje/sonido`, { name: rest[3], at: Number(flags.at) });
          return out(added, () => console.log(`effect ${added.clipId} at ${flags.at}s: ${added.path}`));
        }
        if (rest[0] === 'reel' && rest[1] === 'voz') {
          const shape = 'usage: ak marketing reel voz <reel> voices  |  comprar [--clip id] [--json]';
          if (!rest[2] || !['voices', 'comprar'].includes(rest[3])) usage(shape);
          const base = `${repo}/marketing/reels/${enc(rest[2])}/montaje/voz`;
          if (rest[3] === 'voices') {
            const list = await api('GET', `${base}/voces`);
            return out(list, () => {
              if (list.restricted) console.log('(the key is restricted: it cannot list voices, these are the premade ones that work)');
              for (const voice of list.voices)
                console.log(
                  `${voice.id}  ${voice.name}${voice.language ? `  [${voice.language}]` : ''}${
                    Object.keys(voice.labels ?? {}).length
                      ? `  ${Object.entries(voice.labels)
                          .map(([k, v]) => `${k}=${v}`)
                          .join(' ')}`
                      : ''
                  }`,
                );
            });
          }
          const before = await api('GET', base);
          const done = await api('POST', `${base}/comprar`, { wait: true, ...(flags.clip !== undefined && { clips: [flags.clip] }) });
          return out(done, () => {
            if (done.state === 'awaiting-approval') return console.log(`${done.error}\nNothing was bought: the person approves it in the reel page. End your turn and say so; continue when it is bought.`);
            if (done.state === 'failed') usage(`the voice was not bought: ${done.error}`);
            const left = done.total - done.done;
            console.log(
              done.total === 0
                ? `nothing pending: no characters spent (${before.phrases} phrase(s), voice ${before.voice?.name ?? '(none chosen)'})`
                : `${done.state}: ${done.done} of ${done.total} phrase(s) bought${done.cached ? ` (${done.cached} from the cache, free)` : ''}, ${done.characters} characters spent${left > 0 ? `, ${left} still pending` : ''}`,
            );
          });
        }
        if (rest[0] === 'reel' && rest[1] === 'plantillas') {
          const query = flags.kind ? `?kind=${enc(flags.kind)}` : '';
          const got = await api('GET', `${repo}/marketing/reels/_/montaje/plantillas${query}`);
          return out(got, () => {
            if (got.templates.length === 0) console.log('no brand templates yet (the human saves them from the editor: "Guardar como plantilla")');
            for (const item of got.templates)
              console.log(
                `  ${item.id}  ${item.kind}  "${item.name}"${item.slots?.length ? `  slots: ${item.slots.map((slot) => `${slot.id} (${slot.kind}: ${slot.label})`).join(', ')}` : ''}${item.duration ? `  ${item.duration}s` : ''}${item.skipped?.length ? `  left out: ${item.skipped.join(', ')}` : ''}`,
              );
            for (const problem of got.problems) console.log(`  PROBLEM ${problem}`);
          });
        }
        if (rest[0] === 'reel' && rest[1] === 'plantilla') {
          const shape = `usage: ak marketing reel plantilla <reel> guardar --kind texto|animacion|subtitulos|escena --name "…" (--clip id | --scene id)  |  aplicar <id> [--clip id] [--at s] [--fill '{"slot":"…"}']`;
          if (!rest[2] || !['guardar', 'aplicar'].includes(rest[3])) usage(shape);
          const base = `${repo}/marketing/reels/${enc(rest[2])}/montaje/plantillas`;
          if (rest[3] === 'guardar') {
            if (!flags.kind || !flags.name) usage(shape);
            const saved = await api('POST', base, { kind: flags.kind, name: flags.name, ...(flags.clip && { clip: flags.clip }), ...(flags.scene && { scene: flags.scene }) });
            return out(saved, () => console.log(`saved template ${saved.id} (${saved.kind}) "${saved.name}"${saved.slots?.length ? `; slots: ${saved.slots.map((slot) => slot.id).join(', ')}` : ''}${saved.skipped?.length ? `; left out: ${saved.skipped.join(', ')}` : ''}`));
          }
          if (!rest[4]) usage(shape);
          let fill;
          if (flags.fill) {
            try {
              fill = JSON.parse(flags.fill);
            } catch {
              usage(shape);
            }
          }
          const done = await api('POST', `${base}/aplicar`, { id: rest[4], ...(flags.clip && { clip: flags.clip }), ...(flags.at !== undefined && { at: Number(flags.at) }), ...(fill && { fill }) });
          return out(done, () =>
            console.log(`applied ${rest[4]} (revision ${done.applied.revision})${done.scene ? `; scene ${done.scene.id} at ${done.scene.at}s with clips ${done.scene.clips.join(', ')}${done.scene.newTracks.length ? `; new tracks: ${done.scene.newTracks.join(', ')}` : ''}` : ''}`),
          );
        }
        if (rest[0] === 'reel' && rest[1] === 'montaje') {
          const shape = `usage: ak marketing reel montaje <reel> get [--clip id] [--scene id] [--at s]  |  apply '<json>'  |  undo  |  snapshot --at s [--size 540]  |  revisar  |  sheet [--scene id | --from s --to s] [--every 0.5]  |  tira --from s --to s [--fps 8]  |  estela --from s --to s [--fps 15]  |  comparar --a s --b s  |  ritmo  |  oir  |  oficio  |  juzgar [--cancel]  |  veredicto [--wait]  |  freeze <clip> --at s [--duration 3]`;
          if (!rest[2] || !['get', 'apply', 'undo', 'snapshot', 'sheet', 'tira', 'estela', 'comparar', 'ritmo', 'oir', 'oficio', 'juzgar', 'veredicto', 'revisar', 'freeze', 'media'].includes(rest[3])) usage(shape);
          const base = `${repo}/marketing/reels/${enc(rest[2])}/montaje`;
          if (rest[3] === 'snapshot') {
            if (flags.at === undefined) usage(shape);
            const query = new URLSearchParams({ at: flags.at });
            if (flags.size !== undefined) query.set('size', flags.size);
            const shot = await api('GET', `${base}/snapshot?${query}`);
            return out(shot, () => console.log(`${shot.absolute}  (${shot.size.width}x${shot.size.height}, second ${shot.t}) - open it with Read`));
          }
          if (rest[3] === 'media') {
            const list = await api('GET', `${base}/media`);
            return out(list, () => {
              if (list.media.length === 0) return console.log('the person has not uploaded any file to this reel');
              for (const item of list.media)
                console.log(
                  `${item.kind.padEnd(6)} ${item.file}${item.duration ? `  ${item.duration}s` : ''}${item.width ? `  ${item.width}x${item.height}` : ''}  "${item.original}"${item.missing ? '  MISSING FROM DISK' : ''}${item.usedBy.length ? `  used by ${item.usedBy.join(', ')}` : ''}`,
                );
            });
          }
          if (rest[3] === 'freeze') {
            if (!rest[4] || flags.at === undefined) usage(shape);
            const done = await api('POST', `${base}/freeze`, { clip: rest[4], at: Number(flags.at), ...(flags.duration !== undefined && { duration: Number(flags.duration) }) });
            return out(done, () => console.log(`froze «${rest[4]}» at ${flags.at}s (revision ${done.revision}). created: ${done.created.join(', ') || '-'}; changed: ${done.changed.join(', ') || '-'}`));
          }
          if (rest[3] === 'revisar') {
            const review = await api('GET', `${base}/revisar`);
            return out(review, () => {
              if (review.warnings.length === 0) return console.log(`review of ${review.reelId} (${review.duration}s): no warnings`);
              console.log(`review of ${review.reelId} (${review.duration}s): ${review.warnings.length} warning(s)`);
              for (const w of review.warnings) console.log(`  [${w.level}] ${w.rule}${w.clip ? ` · ${w.clip}` : ''}${w.scene ? ` · scene ${w.scene}` : ''} @${w.t}s: ${w.message}`);
            });
          }
          if (rest[3] === 'sheet') {
            const query = new URLSearchParams();
            for (const name of ['scene', 'from', 'to', 'every']) if (flags[name] !== undefined) query.set(name, flags[name]);
            const sheet = await api('GET', `${base}/sheet${query.size ? `?${query}` : ''}`);
            return out(sheet, () => console.log(`${sheet.absolute}  (${sheet.columns} columns x ${sheet.rows} rows; seconds of each cell, left to right and top to bottom: ${sheet.times.join(', ')}) - open it with Read`));
          }
          if (rest[3] === 'tira' || rest[3] === 'estela') {
            if (flags.from === undefined || flags.to === undefined) usage(shape);
            const query = new URLSearchParams({ from: flags.from, to: flags.to });
            if (flags.fps !== undefined) query.set('fps', flags.fps);
            const made = await api('GET', `${base}/${rest[3]}?${query}`);
            return out(made, () =>
              rest[3] === 'tira'
                ? console.log(
                    `${made.absolute}  (${made.columns} columns x ${made.rows} rows, ${made.times.length} frames; ${made.labels ? 'the second is written on each cell' : 'seconds of each cell, left to right and top to bottom: ' + made.times.join(', ')}) - open it with Read`,
                  )
                : console.log(`${made.absolute}  (${made.frames} frames from ${made.from}s to ${made.to}s on a ${made.background} background) - open it with Read`),
            );
          }
          if (rest[3] === 'juzgar') {
            if (flags.cancel) {
              const canceled = await api('POST', `${base}/juzgar/cancelar`, {});
              return out(canceled, () => console.log(canceled.canceled ? 'judging canceled: no verdict is saved' : 'nothing was being judged'));
            }
            const started = await api('POST', `${base}/juzgar`, {});
            return out(started, () => console.log(`judging started: ${started.total} reviewers (${started.state}). It takes minutes: run \`montaje ${rest[2]} veredicto --wait\` to wait for the verdict`));
          }
          if (rest[3] === 'veredicto') {
            const got = await api('GET', `${base}/veredicto${flags.wait ? '?wait=1' : ''}`);
            return out(got, () => {
              if (got.job && got.job.state === 'running') return console.log(`still judging: ${got.job.done} of ${got.job.total} reviewers have answered. Run veredicto --wait again`);
              if (got.job && got.job.state === 'failed') console.log(`the last judgment FAILED: ${got.job.error}`);
              if (got.job && got.job.state === 'canceled') console.log('the last judgment was canceled');
              console.log(got.text ?? 'this reel has never been judged: run juzgar');
            });
          }
          if (rest[3] === 'oficio') {
            const craft = await api('GET', `${base}/oficio`);
            return out(craft, () => console.log(craft.text));
          }
          if (rest[3] === 'oir') {
            const heard = await api('GET', `${base}/oir`);
            return out(heard, () => console.log(heard.text));
          }
          if (rest[3] === 'ritmo') {
            const rhythm = await api('GET', `${base}/ritmo`);
            return out(rhythm, () => console.log(rhythm.text));
          }
          if (rest[3] === 'comparar') {
            if (flags.a === undefined || flags.b === undefined) usage(shape);
            const made = await api('GET', `${base}/comparar?${new URLSearchParams({ a: flags.a, b: flags.b })}`);
            return out(made, () => console.log(`${made.absolute}  (second ${made.a} | second ${made.b} | their difference) - open it with Read`));
          }
          if (rest[3] === 'undo') {
            const state = await api('POST', `${base}/undo`, {});
            return out(state, () => console.log(`undone. ${state.canUndo ? `next to undo: ${state.undoLabel}` : 'nothing left to undo'}${state.canRedo ? `; can redo: ${state.redoLabel}` : ''}`));
          }
          if (rest[3] === 'apply') {
            if (!rest[4]) usage(shape);
            let payload;
            try {
              payload = JSON.parse(rest[4] === '-' ? readFileSync(0, 'utf8') : rest[4]);
            } catch {
              usage('the JSON of apply is not valid JSON');
            }
            const body = Array.isArray(payload) ? { steps: payload } : payload;
            const done = await api('POST', `${base}/apply`, body);
            return out(done, () => {
              console.log(done.unchanged ? 'nothing changed (the steps left the montaje as it was)' : `done (revision ${done.revision}). created: ${done.created.join(', ') || '-'}  touched: ${done.touched.join(', ') || '-'}`);
              if (done.anchors?.broken.length) console.log(`  BROKEN anchors (the word or marker is gone; the clip stayed where it was): ${done.anchors.broken.join(', ')} - anchor it again or release it with {"anchor":"<clip>","to":null}`);
              if (done.anchors?.skipped.length) console.log(`  NOT moved to their anchor (it would overlap another clip of the track): ${done.anchors.skipped.join(', ')}`);
            });
          }
          const query = new URLSearchParams();
          for (const name of ['clip', 'scene', 'at']) if (flags[name] !== undefined) query.set(name, flags[name]);
          const got = await api('GET', `${base}${query.size ? `?${query}` : ''}`);
          return out(got, () => {
            const m = got.montaje;
            const fmt = (value) => (typeof value === 'number' ? Math.round(value * 1000) / 1000 : value);
            console.log(`montaje of ${got.reelId}: ${fmt(got.duration)}s, ${m.clips.length} clips  (${got.file})`);
            for (const problem of got.problems) console.log(`  PROBLEM: ${problem}`);
            if (got.problems.length) console.log('  (while there are problems, apply is refused unless the steps include {"discardInvalid": true}, which drops what is broken)');
            if (got.view?.clip) return console.log(JSON.stringify(got.view.clip, null, 2));
            if (got.view?.at) {
              const at = got.view.at;
              console.log(`at ${at.t}s: scene ${at.scene ?? '(none)'}; on screen, top to bottom: ${at.clips.map((c) => `${c.id} [${c.type}, track ${c.track}, ${fmt(c.start)}-${fmt(c.end)}s, ${fmt(c.local)}s into it]`).join(' | ') || '(nothing)'}`);
              // Lo que se ve de verdad (con los keyframes ya interpolados), de arriba abajo: la caja de cada elemento en % del lienzo.
              for (const layer of [...(at.painted ?? [])].reverse()) {
                if (layer.video) console.log(`  ${layer.clip}: video @${fmt(layer.video.x)},${fmt(layer.video.y)} ${fmt(layer.video.w)}x${fmt(layer.video.h)} opacity ${fmt(layer.video.opacity)} (file second ${fmt(layer.video.at)})`);
                else for (const e of layer.elements) console.log(`  ${layer.clip}/${e.id}: ${e.type} @${fmt(e.x)},${fmt(e.y)} ${fmt(e.w)}x${fmt(e.h)}${e.rotation ? ` rotation ${fmt(e.rotation)}` : ''} opacity ${fmt(e.opacity)}`);
              }
              return;
            }
            console.log('tracks (the FIRST is painted on top):');
            for (const t of m.tracks) console.log(`  ${t.id}  [${t.kind}] ${t.name}${t.locked ? '  LOCKED by the human' : ''}${t.hidden ? '  hidden' : ''}${t.muted ? '  muted' : ''}`);
            const scenes = got.view?.scene ? [got.view.scene] : m.scenes;
            console.log(`scenes: ${scenes.map((s) => `${s.id} ${fmt(s.start)}-${fmt(s.end)}s "${s.title}"${s.transitionIn ? ` [transition ${s.transitionIn.preset} ${s.transitionIn.duration}s]` : ''}`).join(' | ') || '(none)'}`);
            if (!got.view?.scene) console.log(`markers: ${m.markers.map((k) => `${k.id} @${fmt(k.t)}s${k.label ? ` "${k.label}"` : ''}`).join(' | ') || '(none)'}`);
            console.log(`background: ${JSON.stringify(m.background)}   ducking: ${m.audio.ducking.enabled ? `${m.audio.ducking.amount} dB` : 'off'}`);
            const text = (doc) =>
              JSON.stringify(doc)
                .match(/"text":"([^"]*)"/g)
                ?.map((x) => x.slice(8, -1))
                .join(' ')
                .slice(0, 60);
            console.log('clips (id  type  track  start-end  what):');
            for (const c of got.view?.clips ?? m.clips) {
              const lock = c.locked ? '  LOCKED by the human' : '';
              let what = '';
              if (c.type === 'element')
                what = c.elements
                  .map(
                    (e) =>
                      `${e.id}:${e.type}${e.type === 'text' ? ` "${text(e.doc) ?? ''}"` : ''}${e.type === 'icon' ? ` ${e.name}` : ''}${e.type === 'image' ? ` ${e.path.split('/').pop()}` : ''} @${fmt(e.x)},${fmt(e.y)} ${fmt(e.w)}x${fmt(e.h)}${e.opacity !== 1 ? ` opacity ${e.opacity}` : ''}${e.locked ? ' LOCKED' : ''}`,
                  )
                  .join('; ');
              else if (c.type === 'video') what = `${c.media.path.split('/').pop()} from ${fmt(c.media.in)}s, volume ${c.media.volume}${c.media.muted ? ' muted' : ''} @${fmt(c.x)},${fmt(c.y)} ${fmt(c.w)}x${fmt(c.h)}`;
              else if (c.type === 'audio')
                what = `${c.audio.source} ${c.audio.path.split('/').pop()} from ${fmt(c.audio.in)}s, volume ${c.audio.volume}${c.phrase ? `, "${c.phrase.text}" (${c.phrase.words.length} words${c.phrase.hash ? '' : ', NOT BOUGHT yet'}) words: ${c.phrase.words.map((w, i) => `${i} ${w.text} @${fmt(c.start + w.start)}s`).join(' | ')}` : ''}`;
              else what = `"${c.text}"`;
              const animText = (c) => [c.animIn && `in ${c.animIn.preset} ${c.animIn.duration}s`, c.animOut && `out ${c.animOut.preset} ${c.animOut.duration}s`, c.loop && `loop ${c.loop.preset} ${c.loop.period}s`].filter(Boolean).join(', ');
              const anchorText = (a) => (a.lost !== undefined ? `BROKEN (${a.lost} is gone)` : a.to === 'marker' ? `marker ${a.marker}` : `word ${a.word} (${a.edge}) of ${a.phrase}`) + (a.offset ? ` ${a.offset > 0 ? '+' : ''}${a.offset}s` : '');
              console.log(
                `  ${c.id}  ${c.type}  ${c.track}  ${fmt(c.start)}-${fmt(c.start + c.duration)}s${c.scene ? `  scene ${c.scene}` : ''}${c.name ? `  "${c.name}"` : ''}  ${what}${c.anchor ? `  ANCHORED to ${anchorText(c.anchor)}` : ''}${animText(c) ? `  ANIMATED ${animText(c)}` : ''}${c.transition ? `  TRANSITION ${c.transition.preset} ${c.transition.duration}s (with the clip before)` : ''}${lock}`,
              );
              if (c.three) console.log(`      3D rotX ${c.three.rotX} rotY ${c.three.rotY} z ${c.three.z}${c.three.enabled === false ? ' (off)' : ''}`);
              if (c.clipParent) console.log(`      PARENT ${c.clipParent}`);
              if (c.textAnim) console.log(`      text animators: ${c.textAnim.map((a) => `${a.id} (by ${a.by}, ${a.range.shape}, offset ${a.range.offset})`).join('; ')}`);
              if (c.speed || c.reverse) console.log(`      speed ${c.speed ? (c.speed.mode === 'constant' ? `${c.speed.rate}x` : `curve ${c.speed.preset ?? 'custom'}`) : '1x'}${c.reverse ? ' REVERSED' : ''}${c.keepPitch === false ? ' (pitch follows)' : ''}`);
              if (c.blend || c.adjust || c.filter)
                console.log(
                  `      colour${c.blend ? ` blend ${c.blend}` : ''}${c.filter ? ` filter ${c.filter.preset} ${c.filter.intensity}%` : ''}${
                    c.adjust
                      ? ` adjust ${
                          Object.entries(c.adjust)
                            .filter(([, v]) => v !== 0)
                            .map(([k, v]) => `${k} ${v}`)
                            .join(', ') || 'none'
                        }`
                      : ''
                  }`,
                );
              if (c.mask) console.log(`      mask ${c.mask.shape} at ${c.mask.x},${c.mask.y} size ${c.mask.w}x${c.mask.h} rotation ${c.mask.rotation} feather ${c.mask.feather}${c.mask.invert ? ' inverted' : ''}`);
              for (const [prop, frames] of Object.entries(c.keyframes ?? {}))
                console.log(`      animates ${prop}: ${frames.map((f) => `${fmt(f.t)}s=${f.value}${f.ease && f.ease !== 'bezier' ? `(${f.ease})` : ''}${f.anchor ? ` [anchored to ${anchorText(f.anchor)}]` : ''}`).join(' -> ')}`);
            }
          });
        }
        if (rest[0] === 'reel' && rest[1] === 'voices') {
          if (!rest[2]) usage('usage: ak marketing reel voices <reel>');
          const item = await api('GET', `${repo}/marketing/reels/${enc(rest[2])}/voices`);
          return out(item, () => {
            if (item.restricted) console.log('this ElevenLabs key cannot list the account voices (it only generates speech): these premade voices work with it');
            for (const voice of item.voices)
              console.log(
                `${voice.id}  ${voice.name}${voice.language ? `  [${voice.language}]` : ''}${
                  Object.keys(voice.labels).length
                    ? `  ${Object.entries(voice.labels)
                        .map(([key, value]) => `${key}=${value}`)
                        .join(' ')}`
                    : ''
                }`,
              );
            console.log('use one in video.json: "voice": { "provider": "elevenlabs", "id": "<id>", "model": "eleven_multilingual_v2" } and say which and why in reel.json');
          });
        }
        if (rest[0] === 'reel' && rest[1] === 'export') {
          if (!rest[2]) usage('usage: ak marketing reel export <reel>');
          const item = await api('GET', `${repo}/marketing/reels/${enc(rest[2])}/export`);
          return out(item, () => {
            if (!item.exported) return console.log(item.current?.state === 'running' ? `exporting now (${item.current.step})` : 'not exported yet: the human exports it from the reel page in the app');
            console.log(`exported ${item.exportedAt}${item.stale ? '  OUT OF DATE: the reel changed after exporting' : ''}  ${item.duration ?? '?'}s  ${item.sizeMb} MB`);
            console.log(`  video: ${item.video}\n  cover: ${item.cover}\n  srt:   ${item.srt}${item.text ? `\n  text:  ${item.text}` : ''}`);
            for (const warning of item.warnings) console.log(`  warning: ${warning}`);
          });
        }
        if (rest[0] === 'reel' && rest[1] === 'image') {
          if (!rest[2] || !flags.scene || !flags.prompt) usage('usage: ak marketing reel image <reel> --scene <id> --prompt "what the image shows"');
          const item = await api('POST', `${repo}/marketing/reels/${enc(rest[2])}/images`, { scene: flags.scene, prompt: flags.prompt });
          return out(item, () => {
            console.log(`image saved: ${item.absolute}`);
            if (item.previous) console.log(`the previous one is kept in: ${item.previous}`);
            if (item.gallery) console.log(`also in the brand gallery: ${item.gallery}`);
          });
        }
        if (rest[0] === 'reel' && rest[1] === 'run') {
          if (!rest[2] || !rest[3]) usage('usage: ak marketing reel run <reel> <command> [--no-wait] [-- <explainroo flags>]');
          const base = `${repo}/marketing/reels/${enc(rest[2])}/jobs`;
          const queued = await api('POST', base, { command: rest[3], args: [...rest.slice(4), ...passthrough] });
          if (flags['no-wait']) return out(queued, () => console.log(`job ${queued.id} queued (${queued.command}); check it with: GET ${base}/${queued.id}`));
          let last = '';
          for (;;) {
            const job = await api('GET', `${base}/${queued.id}`);
            const line = job.state === 'queued' ? 'waiting in the queue' : job.progress ? `${job.progress.label} ${job.progress.done}/${job.progress.total}` : '';
            if (line && line !== last && !json) console.error(line);
            last = line || last;
            if (['done', 'failed', 'canceled'].includes(job.state)) {
              process.exitCode = job.state === 'done' ? 0 : 1;
              return out(job, () => {
                if (job.result?.json !== undefined && [...rest.slice(4), ...passthrough].includes('--json')) console.log(JSON.stringify(job.result.json, null, 2));
                else for (const text of job.tail.slice(-40)) console.log(text);
                console.log(job.state === 'done' ? `job ${job.id} done` : `job ${job.id} ${job.state}${job.error ? `: ${job.error}` : ''}`);
              });
            }
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        }
        if (rest[0] === 'reel' && rest[1] === 'new') {
          // Un vídeo nuevo lo hace el estudio (spec `crear-sin-muros`): el shim ya no crea reels, y la app tampoco se lo permite a un agente (409).
          process.exitCode = 1;
          return console.error(
            'A new video is made by the studio, not as a reel: the person asks for it in Marketing > «Crear» > «Vídeo» (the walkie has «Nueva pieza»). Tell them what you want it to say; `ak studio` lists the studio pieces. Here you only read and retouch the reels that already exist: `ak marketing reels`, `ak marketing reel montaje <reel> …`.',
          );
        }
        if (rest[0] === 'reel') {
          if (!rest[1]) usage('usage: ak marketing reel <id>');
          const item = await api('GET', `${repo}/marketing/reels/${enc(rest[1])}`);
          return out(item, () => printReel(item));
        }
        const items = await api('GET', `${repo}/marketing/reels`);
        return out(items, () => (items.length ? items.forEach(printReel) : console.log('(no reels yet — a new video is made by the studio: the person asks for it in Marketing > Crear > Vídeo)')));
      }
      if (rest[0] === 'image') {
        if (!rest[1] || !flags.prompt) usage('usage: ak marketing image <post> --prompt "what the image shows" [--name a-1]');
        const item = await api('POST', `${repo}/marketing/posts/${enc(rest[1])}/images`, { prompt: flags.prompt, ...(flags.name && { name: flags.name }) });
        return out(item, () => {
          console.log(`image saved: ${item.absolute}`);
          console.log(`use in the slide: "image": "${item.path}"`);
          if (item.gallery) console.log(`also in the brand gallery: ${item.gallery}`);
        });
      }
      const items = await api('GET', `${repo}/marketing/posts`);
      return out(items, () => {
        if (!items.length) return console.log('(no posts yet — the human creates one from the Marketing tab of the repo information page)');
        for (const item of items) {
          console.log(
            `${item.id}  [${item.format ?? '?'} ${item.aspect ?? ''}]  ${item.title ?? '(post.json unreadable)'}  variants: ${item.variants.map((variant) => `${variant.id}(${variant.slides})`).join(' ') || 'none'}${item.chosen ? `  chosen: ${item.chosen}` : ''}${item.published ? `  PUBLISHED ${item.published.date.slice(0, 10)} (variant ${item.published.variant})${item.published.permalink ? ` ${item.published.permalink}` : ''}` : ''}`,
          );
          console.log(`  file: ${item.file}`);
          for (const problem of item.problems) console.log(`  problem: ${problem}`);
        }
      });
    }
    case 'linkedin': {
      // Leer, crear, pedir imagenes y controlar el editor de paginas abierto: publicar y programar son de la persona (no hay ruta HTTP para ello).
      const base = `${repo}/marketing/linkedin/posts`;
      const printLinkedin = (item, full) => {
        const state = item.published ? `  PUBLISHED ${item.published.date.slice(0, 10)}${item.published.url ? ` ${item.published.url}` : ''}` : item.scheduled ? '  SCHEDULED' : '';
        console.log(`${item.id}  [${item.format ?? '?'} ${item.aspect ?? ''}]  ${item.title ?? '(post.json unreadable)'}  text: ${item.textLength ?? '?'}/${item.limits.text}  pages: ${item.pages.length}${state}`);
        console.log(`  file: ${item.file}`);
        if (full) {
          console.log(`  design (the human's, do not write it): ${item.designFile}`);
          console.log(`  images go in: ${item.dir}`);
          console.log(`  pages: ${item.pages.length ? item.pages.join(' ') : '(none)'}`);
          console.log(`  limits: text ${item.limits.text} characters, imagenes ${item.limits.images} pages, pdf ${item.limits.pdfPages} pages, documentTitle ${item.limits.documentTitle}, alt ${item.limits.alt}`);
          if (item.locked) console.log(`  LOCKED: ${item.published ? 'already published on LinkedIn' : 'scheduled to be published'}; the app does not let anyone change it`);
        }
        for (const problem of item.problems) console.log(`  problem: ${problem}`);
      };
      if (rest[0] === 'new') {
        if (!rest[1]) usage('usage: ak linkedin new "Title" [--format texto|imagenes|pdf] [--aspect 4:5|1:1] [--brief "…"]');
        const item = await api('POST', base, { title: rest[1], ...(flags.format && { format: flags.format }), ...(flags.aspect && { aspect: flags.aspect }), ...(flags.brief && { brief: flags.brief }) });
        return out(item, () => {
          console.log(`LinkedIn post created: ${item.id}  [${item.format} ${item.aspect}]`);
          console.log(`write its content in: ${item.file}`);
          console.log(`images go in: ${item.dir}`);
        });
      }
      if (rest[0] === 'show') {
        if (!rest[1]) usage('usage: ak linkedin show <post>');
        const item = await api('GET', `${base}/${enc(rest[1])}`);
        return out(item, () => printLinkedin(item, true));
      }
      if (rest[0] === 'image') {
        if (!rest[1] || !flags.prompt) usage('usage: ak linkedin image <post> --prompt "what the image shows" [--name p1]');
        const item = await api('POST', `${base}/${enc(rest[1])}/images`, { prompt: flags.prompt, ...(flags.name && { name: flags.name }) });
        return out(item, () => {
          console.log(`image saved: ${item.absolute}`);
          console.log(`use in the page: "image": "${item.path}"`);
          if (item.gallery) console.log(`also in the brand gallery: ${item.gallery}`);
        });
      }
      if (rest[0] === 'editor') {
        // Solo el editor de paginas abierto: el asistente ve y cambia el diseño que la persona tiene delante (como `ak marketing editor`, con paginas por id).
        const shape = `usage: ak linkedin editor <post> get [--page p2]  |  snapshot [--page p2]  |  apply '<json>'`;
        if (!rest[1] || !['get', 'apply', 'snapshot'].includes(rest[2])) usage(shape);
        if (rest[2] === 'snapshot') {
          const item = await api('POST', `${base}/${enc(rest[1])}/editor/snapshot`, flags.page ? { page: flags.page } : {});
          return out(item, () => {
            console.log(`snapshot of page ${item.page} (${item.number} of ${item.total}, ${item.size.width}x${item.size.height}): ${item.absolute}`);
            console.log('open it with the Read tool to see it');
          });
        }
        let payload = { action: rest[2] };
        if (rest[2] === 'get' && flags.page) payload.page = flags.page;
        if (rest[2] === 'apply') {
          if (!rest[3]) usage(shape);
          const text = rest[3] === '-' ? readFileSync(0, 'utf8') : rest[3];
          try {
            payload = { ...JSON.parse(text), action: 'apply' };
          } catch {
            usage('the JSON of apply is not valid JSON');
          }
        }
        const item = await api('POST', `${base}/${enc(rest[1])}/editor`, payload);
        return console.log(JSON.stringify(item, null, 2));
      }
      if (rest[0] !== undefined && rest[0] !== 'list') usage('usage: ak linkedin [list]  |  new "Title" [--format texto|imagenes|pdf] [--aspect 4:5|1:1]  |  show <post>  |  image <post> --prompt "…" [--name p1]  |  editor <post> get|snapshot|apply');
      const items = await api('GET', base);
      return out(items, () => (items.length ? items.forEach((item) => printLinkedin(item, false)) : console.log('(no LinkedIn posts yet — create one with: ak linkedin new "Title" --format pdf)')));
    }
    case 'finance': {
      const shape = 'usage: ak finance  |  ak finance add <file|->  |  ak finance type "Name" [--income]';
      if (rest[0] === undefined) {
        const ledger = await api('GET', `${repo}/finance`);
        return out(ledger, () => printLedger(ledger));
      }
      if (rest[0] === 'add') {
        if (!rest[1]) usage(shape);
        let entries;
        try {
          entries = JSON.parse(rest[1] === '-' ? readFileSync(0, 'utf8') : readFileSync(rest[1], 'utf8'));
        } catch (cause) {
          usage(`could not read the movements as JSON: ${cause.message}`);
        }
        const added = await api('POST', `${repo}/finance/entries`, entries);
        return out(added, () => {
          console.log(`registered ${added.length} movement${added.length === 1 ? '' : 's'} (marked IA; the human reviews them in Finanzas):`);
          for (const entry of added) printEntry(entry, '');
        });
      }
      if (rest[0] === 'type') {
        if (!rest[1]) usage(shape);
        const ledger = await api('POST', `${repo}/finance/types`, { kind: flags.income ? 'income' : 'purchase', name: rest.slice(1).join(' ') });
        return out(ledger, () => console.log(`${flags.income ? 'income' : 'purchase'} types: ${(flags.income ? ledger.types.income : ledger.types.purchase).join(', ')}`));
      }
      return usage(shape);
    }
    case 'databases': {
      const shape = 'usage: ak databases  |  ak databases add <url|->  [--name "Production"]  |  ak databases add --env DATABASE_URL [--file .env]';
      if (rest[0] === undefined || rest[0] === 'list') {
        const items = await api('GET', `${repo}/databases`);
        return out(items, () => (items.length ? items.forEach((item) => console.log(`${item.name}  [${item.kind}]  ${item.target}`)) : console.log('(no databases yet — add one with: ak databases add <url>)')));
      }
      if (rest[0] !== 'add') return usage(shape);
      let url = rest[1];
      if (flags.env) {
        url = envValue(root, flags.env, flags.file);
        if (!url) usage(`${flags.env} is not set in ${flags.file ?? '.env, .env.local, .env.development'} (or the shell). Ask the human for the URL`);
      } else if (url === '-') url = readFileSync(0, 'utf8').trim();
      if (!url) usage(shape);
      const { connection, created } = await api('POST', `${repo}/databases`, { url, ...(flags.name && { name: flags.name }) });
      return out({ connection, created }, () => console.log(`${created ? 'added' : 'already there'}: ${connection.name}  [${connection.kind}]  ${connection.target} — the human browses its tables in the app (Bases de datos). The app only reads it.`));
    }
    case 'requirements': {
      const items = await api('GET', `${repo}/requirements`);
      return out(items, () => (items.length ? items.forEach(printRequirement) : console.log('(no ideas noted yet — ak new requirement "Title")')));
    }
    case 'requirement': {
      need(1, 'requirement <id>');
      const item = await api('GET', `${repo}/requirements/${enc(rest[0])}`);
      return out(item, () => printRequirement(item));
    }
    case 'skills': {
      const items = await api('GET', `${repo}/skills`);
      return out(items, () => (items.length ? items.forEach(printSkill) : console.log('(no skills in .claude/skills/ yet — ak new skill <folder> --reason "why")')));
    }
    case 'skill': {
      need(1, 'skill <name>');
      const item = await api('GET', `${repo}/skills/${enc(rest[0])}`);
      return out(item, () => {
        printSkill(item);
        for (const file of item.fileList) console.log(`  file:     ${file}`);
      });
    }
    case 'skill-proposals': {
      if (rest[0]) {
        const item = await api('GET', `${repo}/skills/proposals/${enc(rest[0])}`);
        return out(item, () => {
          printProposal(item);
          for (const file of item.fileList) console.log(`  file:    ${file}`);
          for (const problem of item.problems) console.log(`  problem: ${problem}`);
        });
      }
      const items = await api('GET', `${repo}/skills/proposals`);
      return out(items, () => (items.length ? items.forEach(printProposal) : console.log('(no skill proposals yet)')));
    }
    case 'spec': {
      need(1, 'spec <spec>');
      const spec = await api('GET', `${repo}/specs/${enc(rest[0])}`);
      return out(spec, () => printSpec(spec));
    }
    case 'plan': {
      need(2, 'plan <spec> <plan>');
      const [plan, fases] = await Promise.all([api('GET', `${repo}/specs/${enc(rest[0])}/plans/${enc(rest[1])}`), api('GET', `${repo}/specs/${enc(rest[0])}/plans/${enc(rest[1])}/fases`)]);
      return out({ ...plan, fases }, () => printPlan(plan, fases));
    }
    case 'fase': {
      need(3, 'fase <spec> <plan> <fase>');
      const fase = await api('GET', `${repo}/specs/${enc(rest[0])}/plans/${enc(rest[1])}/fases/${enc(rest[2])}`);
      return out(fase, () => printFase(fase));
    }
    case 'human': {
      const pending = await api('GET', `${repo}/human`);
      return out(pending, () => {
        for (const fase of pending) console.log(`${fase.specId}/${fase.planId}/${fase.faseId}  [${fase.status}]  ${fase.title}  — ${fase.human.total - fase.human.done} of ${fase.human.total} open\n  path: ${fase.path}`);
        if (pending.length === 0) console.log('nothing is waiting on the human');
      });
    }
    case 'spec-video': {
      need(1, 'spec-video <spec>');
      const item = await api('GET', `${repo}/specs/${enc(rest[0])}/video`);
      return out(item, () => printSpecVideo(item));
    }
    case 'path': {
      need(1, 'path <spec> [<plan> [<fase>]]');
      const [spec, plan, fase] = rest;
      const target = fase ? await api('GET', `${repo}/specs/${enc(spec)}/plans/${enc(plan)}/fases/${enc(fase)}`) : plan ? await api('GET', `${repo}/specs/${enc(spec)}/plans/${enc(plan)}`) : await api('GET', `${repo}/specs/${enc(spec)}`);
      return out({ path: target.path }, () => console.log(target.path));
    }
    case 'new': {
      const [kind, ...more] = rest;
      if (kind === 'issue') {
        if (!more[0] || !more[1]) usage('usage: ak new issue "Title" "Description"');
        const item = await api('POST', `${repo}/issues`, { title: more[0], description: more.slice(1).join(' ') });
        return out(item, () => console.log(`${item.id}  [${item.status}]  ${item.title}`));
      }
      if (kind === 'requirement') {
        if (!more[0]) usage('usage: ak new requirement "Title" ["description"]');
        const item = await api('POST', `${repo}/requirements`, { title: more[0], ...(more[1] !== undefined && { description: more.slice(1).join(' ') }) });
        return out(item, () => printRequirement(item));
      }
      if (kind === 'expense' || kind === 'income') {
        const shape = 'usage: ak new expense "Concept" --amount 10.20 [--date YYYY-MM-DD] [--vendor v] [--type t] [--card 1234] [--notes n]  |  ak new income --amount 500 --type "Inversión" [--date YYYY-MM-DD] [--concept c] [--notes n]';
        const amount = Number(String(flags.amount ?? '').replace(',', '.'));
        if (!(amount > 0) || (kind === 'expense' && !more[0]) || (kind === 'income' && !flags.type)) usage(shape);
        const today = new Date();
        const date = flags.date ?? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        const entry =
          kind === 'expense'
            ? { kind, date, amount, concept: more.join(' '), ...(flags.vendor && { vendor: flags.vendor }), ...(flags.type && { purchaseType: flags.type }), ...(flags.card && { card: flags.card }), ...(flags.notes && { notes: flags.notes }) }
            : { kind, date, amount, incomeType: flags.type, ...((flags.concept || more[0]) && { concept: flags.concept ?? more.join(' ') }), ...(flags.notes && { notes: flags.notes }) };
        const [added] = await api('POST', `${repo}/finance/entries`, [entry]);
        return out(added, () => printEntry(added, ''));
      }
      if (kind === 'skill') {
        if (!more[0] || !flags.reason) usage('usage: ak new skill <folder> --reason "why this is worth having" [--target <name>] [--spec s --plan p --fase f]');
        const folder = readSkillFolder(more[0]);
        for (const path of folder.skipped) console.error(`skipped (symbolic link): ${path}`);
        // `AGENT_KANBAN_AGENT` ya viaja en `X-Agent-Name`; aqui va tambien en el cuerpo para quedar en el origen de la propuesta.
        const agentName = process.env.AGENT_KANBAN_AGENT;
        const proposal = await api('POST', `${repo}/skills/proposals`, {
          name: folder.name,
          reason: flags.reason,
          ...(flags.target && { target: flags.target }),
          ...(flags.spec && { spec: flags.spec }),
          ...(flags.plan && { plan: flags.plan }),
          ...(flags.fase && { fase: flags.fase }),
          ...(agentName && { agentName }),
          files: folder.files,
        });
        return out(proposal, () => {
          printProposal(proposal);
          console.log('PENDING: the human reviews it in the Skills page; it is not installed and you cannot approve it. Check later with: ak skill-proposals ' + proposal.id);
        });
      }
      if (kind === 'spec') {
        if (!more[0]) usage('usage: ak new spec "Title" [--status <status>]');
        const spec = await api('POST', `${repo}/specs`, { title: more.join(' '), ...(flags.status && { status: flags.status }) });
        return out(spec, () => printSpec(spec));
      }
      if (kind === 'plan') {
        if (more.length < 2) usage('usage: ak new plan <spec> "Title"');
        const plan = await api('POST', `${repo}/specs/${enc(more[0])}/plans`, { title: more.slice(1).join(' ') });
        return out(plan, () => printPlan(plan, []));
      }
      if (kind === 'fase') {
        if (more.length < 3) usage('usage: ak new fase <spec> <plan> "Title" [--status <column>]');
        const fase = await api('POST', `${repo}/specs/${enc(more[0])}/plans/${enc(more[1])}/fases`, { title: more.slice(2).join(' '), ...(flags.status && { status: flags.status }) });
        return out(fase, () => printFase(fase));
      }
      return usage('usage: ak new <spec|plan|fase|requirement|expense|income|skill|memory> ...');
    }
    case 'order': {
      let specs = await api('GET', `${repo}/specs`);
      if (rest.length) {
        need(2, 'order <spec> <position>');
        if (!/^[1-9]\d*$/.test(rest[1])) usage('position must be a positive integer (1 = first)');
        const ids = specs.map((spec) => spec.id);
        if (!ids.includes(rest[0])) usage(`unknown spec "${rest[0]}" (ak order lists them)`);
        ids.splice(ids.indexOf(rest[0]), 1);
        ids.splice(Math.min(Number(rest[1]), ids.length + 1) - 1, 0, rest[0]);
        specs = await api('PUT', `${repo}/specs/order`, { order: ids });
      }
      return out(specs, () => specs.forEach((spec) => console.log(`#${String(spec.position).padEnd(3)} [${spec.status}]  ${spec.id}  ${spec.title}`)));
    }
    case 'status': {
      need(2, 'status <spec> <status>');
      const spec = await api('PATCH', `${repo}/specs/${enc(rest[0])}`, { status: rest[1] });
      return out(spec, () => printSpec(spec));
    }
    case 'move': {
      need(4, 'move <spec> <plan> <fase> <column> [index]');
      let index;
      if (rest[4] !== undefined) {
        if (!/^\d+$/.test(rest[4])) usage('index must be a non-negative integer');
        index = Number(rest[4]);
      }
      const fase = await api('PATCH', `${repo}/specs/${enc(rest[0])}/plans/${enc(rest[1])}/fases/${enc(rest[2])}/move`, { status: rest[3], ...(index !== undefined && { index }) });
      // La pista de la puerta de calidad de IA (solo avisa): un plan con puerta y una fase sin veredicto. Un 404 o cualquier error no imprime nada ni cambia el código de salida.
      let hint = null;
      if (rest[3] === 'revision' && !json) {
        try {
          const status = await api('GET', `${repo}/ai/gates/${enc(rest[0])}/${enc(rest[1])}/status`);
          if (!status.latest.some((entry) => entry.verdict.fase?.faseId === rest[2])) hint = `This plan has an AI quality gate: ak ai gate run ${rest[0]} ${rest[1]} --fase ${rest[2]}  (it only warns)`;
        } catch {
          hint = null;
        }
      }
      // La de los agentes críticos (plan «Evaluar y escuchar», fase 8): solo en el repo de ak, y nunca cambia lo que hace `move`.
      const agentHint = rest[3] === 'revision' && !json ? await agentMoveHint(repo, rest[0], rest[1], rest[2]) : null;
      return out(fase, () => {
        printFase(fase);
        if (hint) console.log(hint);
        if (agentHint) console.log(agentHint);
      });
    }
    case 'task': {
      need(5, 'task <spec> <plan> <fase> <index> <true|false>');
      if (!/^\d+$/.test(rest[3])) usage('index must be a non-negative integer');
      const done = { true: true, yes: true, done: true, 1: true, false: false, no: false, undone: false, 0: false }[rest[4]];
      if (done === undefined) usage('the last argument must be true or false');
      const result = await api('PATCH', `${repo}/specs/${enc(rest[0])}/plans/${enc(rest[1])}/fases/${enc(rest[2])}/tasks/${rest[3]}`, { done });
      return out(result, () => console.log(`[${result.done ? 'x' : ' '}] #${result.index} ${result.text}   (${result.progress.done}/${result.progress.total})`));
    }
    case 'say': {
      need(3, 'say <spec> <user|agent> "text"');
      const line = await api('POST', `${repo}/specs/${enc(rest[0])}/conversation`, { role: rest[1], content: rest.slice(2).join(' ') });
      return out(line, () => console.log(`logged (${line.role})`));
    }
    case 'ai': {
      const sub = rest[0];
      if (sub === 'projects') {
        const file = join(root, '.ak', 'projects.json');
        let catalog = { defaultName: null, projects: [] };
        if (existsSync(file)) {
          try {
            catalog = JSON.parse(readFileSync(file, 'utf8'));
          } catch {
            throw new ApiError(0, `${file} is not valid JSON. Do not repair it: tell the human.`);
          }
        }
        const rows = [{ key: null, name: catalog.defaultName ?? 'Principal', appDir: '' }, ...(catalog.projects ?? []).map(({ key, name, appDir }) => ({ key, name, appDir }))];
        return out(rows, () => {
          for (const row of rows) console.log(`${row.key === null ? '(first, no --project)' : `--project ${row.key}`}  ${row.name}${row.appDir ? `  app: ${row.appDir}` : ''}`);
        });
      }
      if (sub === 'agents') {
        const UNITS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
        const since = /^(\d+)\s*([smhd])$/.exec((flags.since ?? '7d').trim());
        if (!since) usage('--since takes 30m, 1h or 7d');
        const list = await api('GET', `${repo}/agents-catalog`);
        const latest = await api('GET', `${repo}/agents-catalog/versions`).catch(() => ({}));
        // Los avisos por versión (plan 2 de «Agentes bajo control», fase 13): la comparación congelada de la versión actual con la anterior, u «orientativa», y la barrera.
        const watch = await api('GET', `${repo}/ai/agent-versions`).catch(() => ({ agents: [] }));
        const watchOf = new Map(watch.agents.map((row) => [row.agent, row]));
        const query = {
          view: 'traces',
          where: { from: new Date(Date.now() - Number(since[1]) * UNITS[since[2]]).toISOString(), to: new Date().toISOString(), includeAkEnvironments: true },
          dimensions: ['agent'],
          measures: [
            { measure: 'count', aggregation: 'count' },
            { measure: 'outcomeOk', aggregation: 'avg' },
            { measure: 'cost', aggregation: 'sum' },
            { measure: 'latency', aggregation: 'p50' },
          ],
          limit: 500,
        };
        const { result } = await api('GET', `${repo}/ai/metrics?query=${encodeURIComponent(JSON.stringify(query))}`).catch(() => ({ result: { rows: [] } }));
        const byAgent = new Map(result.rows.filter((row) => typeof row.agent === 'string').map((row) => [row.agent, row]));
        const merged = list.map((card) => {
          const row = byAgent.get(card.id);
          const w = watchOf.get(card.id);
          const versionWatch = w ? { version: w.current.label, previous: w.previous?.label ?? null, status: w.status, worse: w.worse, text: w.text, help: w.help, failing: w.failing } : null;
          return { ...card, version: latest[card.id]?.number ?? null, runs: row?.count_count ?? 0, success: row?.avg_outcomeOk ?? null, costUsd: row?.sum_cost ?? null, p50Ms: row?.p50_latency ?? null, versionWatch };
        });
        // `↓`: la versión actual empeora frente a la anterior (una sola comparación, a los 30 turnos); `12/30`: aún orientativa.
        const mark = (a) => (!a.versionWatch || a.versionWatch.version !== `v${a.version}` ? '' : a.versionWatch.worse ? ' ↓' : a.versionWatch.status === 'indicative' ? ` ${Math.min(30, watchOf.get(a.id).current.turns)}/30` : '');
        return out(merged, () => {
          for (const a of merged)
            console.log(
              `${a.id.padEnd(30)}  ${a.name.padEnd(42)}  ${a.family.padEnd(11)}  ${a.harness.padEnd(9)}  ${a.version ? `v${a.version}${mark(a)}`.padEnd(10) : '-         '}  ${String(a.runs).padStart(5)} run(s)  ${a.success === null ? '   - ' : `${Math.round(a.success * 100)} %`.padStart(5)}  ${a.costUsd === null ? '       -' : `${a.costUsd.toFixed(4)} $eq`.padStart(10)}  ${a.p50Ms === null ? '-' : `${(a.p50Ms / 1000).toFixed(1)} s`}${a.critical ? '  critical' : ''}${a.status === 'retired' ? '  retired' : ''}${a.versionWatch?.worse ? `  ${a.versionWatch.help}` : ''}${a.versionWatch?.failing ? `  FAILING: ${a.versionWatch.failing.failures} of ${a.versionWatch.failing.turns} turns` : ''}`.trimEnd(),
            );
          console.log(`${merged.length} agent(s) · last ${flags.since ?? '7d'} (cost eq. = what it would cost on the API; with the subscription it is not billed) · ↓ = the current version got worse than the previous one (ak ai agent <id>); n/30 = too few turns to compare yet`);
        });
      }
      if (sub === 'agents-diff') return agentsDiff(repo, flags, out);
      if (sub === 'agent-check') return agentCheck(repo, rest[1], flags, out, json);
      if (sub === 'agent-versions') {
        if (!rest[1]) usage('usage: ak ai agent-versions <id>   (ak ai agents lists them)');
        const { agent, versions } = await api('GET', `${repo}/agents-catalog/${encodeURIComponent(rest[1])}/versions`);
        return out({ agent, versions }, () => {
          if (versions.length === 0) return console.log(`(${agent}: no version seen yet: is the Agent Kanban repo chosen in Settings, and did the agent run since then?)`);
          versions.forEach((v, i) => {
            const before = versions[i - 1];
            const changed = before ? Object.keys(v.components).filter((key) => v.components[key] !== before.components[key]) : [];
            console.log(
              `v${v.number}  ${v.firstSeenAt.slice(0, 19).replace('T', ' ')}  ${v.agentVersion}${v.commit ? `  ${v.commit}` : '  (no commit: the app did not run from the repo)'}  ${before ? (changed.length ? `changed: ${changed.join(', ')}` : 'same components (only learned context changed)') : 'first seen'}`,
            );
          });
        });
      }
      if (sub === 'agent-learned') {
        if (!rest[1]) usage('usage: ak ai agent-learned <id> [--days 30]   (ak ai agents lists them)');
        const report = await api('GET', `${repo}/agents-catalog/${encodeURIComponent(rest[1])}/learned${flags.days ? `?days=${encodeURIComponent(flags.days)}` : ''}`);
        return out(report, () => {
          if (report.items.length === 0) return console.log(`(no lesson or memory went into its runs in the last ${report.days} days)`);
          for (const item of report.items) {
            console.log(`${item.id}  ${item.label}  ${item.editAt ? item.editAt.route : item.gone ? '(gone)' : '-'}  since ${item.firstSeen.slice(0, 10)}  until ${item.lastSeen.slice(0, 10)}  ${item.runs} run(s)`);
            if (item.text) console.log(`  ↳ ${item.text.replace(/\s+/g, ' ').slice(0, 120)}`);
            const { effect } = item;
            const half = (side) => `${Math.round((side.rate ?? 0) * 100)}% (n=${side.n})`;
            console.log(
              `  ↳ effect, guidance only (${report.criterion}): ${effect.enough ? `with ${half(effect.with)} · without ${half(effect.without)}${effect.mixedVersions ? ' · mixes versions' : ''}` : `too few runs to compare (with n=${effect.with.n}, without n=${effect.without.n})`}`,
            );
          }
          console.log(`${report.items.length} item(s) · last ${report.days} days · ak ai traces --agent ${rest[1]} --block <id> --ak lists the traces that carried one`);
        });
      }
      if (sub === 'agent') {
        if (!rest[1]) usage('usage: ak ai agent <id>   (ak ai agents lists them)');
        const card = await api('GET', `${repo}/agents-catalog/${encodeURIComponent(rest[1])}`);
        const here = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
        const absolute = join(here, card.sourcePath);
        // La última comparación de su versión actual con la anterior (plan 2 de «Agentes bajo control», fase 13).
        const watched = (await api('GET', `${repo}/ai/agent-versions`).catch(() => ({ agents: [] }))).agents.find((row) => row.agent === card.id) ?? null;
        const pctOf = (value) => `${Math.round(value * 100)} %`;
        const pOf = (p) => (p < 0.001 ? p.toExponential(1) : p.toPrecision(2));
        const printWatch = () => {
          if (!watched) return console.log('  versions: no turn with gen_ai.agent.version in the last 30 days');
          console.log(`  version ${watched.current.label} (${watched.current.turns} turns)${watched.previous ? ` vs ${watched.previous.label} (${watched.previous.turns} turns)` : ' (the first one: nothing to compare)'}${watched.text ? `: ${watched.text}` : ''}`);
          for (const r of watched.analysis?.results ?? []) {
            if (r.status === 'insufficient' || !r.previous || !r.current) continue;
            const value = r.criterion === 'coste' ? (side) => `${side.value.toFixed(4)} $` : (side) => pctOf(side.value);
            const delta =
              r.worsening === null
                ? ''
                : r.criterion === 'coste'
                  ? `  ${r.worsening >= 0 ? '+' : ''}${Math.round(r.worsening * 100)} %`
                  : `  ${r.worsening >= 0 ? '+' : ''}${Math.round(r.worsening * 100)} pts${r.ci95 ? ` (CI ${Math.round(r.ci95[0] * 100)} to ${Math.round(r.ci95[1] * 100)})` : ''}`;
            console.log(`    ${r.criterion.padEnd(22)} ${value(r.previous)} → ${value(r.current)}${delta}${r.pAdjusted !== null ? `  p ${pOf(r.p)}, Holm ${pOf(r.pAdjusted)}` : ''}  ${r.status}`);
          }
          if (watched.failing) console.log(`  FAILING: ${watched.failing.failures} of ${watched.failing.turns} turns with a tool error or «no puedo» (more than 20 %: the guardrail does not wait for 30 turns)`);
        };
        // Los presupuestos de contexto de los últimos 7 días (plan 4 de «Agentes bajo control»): la mediana de cada bloque con presupuesto.
        const budgetQuery = {
          view: 'context',
          where: { from: new Date(Date.now() - 7 * 86_400_000).toISOString(), to: new Date().toISOString(), includeAkEnvironments: true, filters: [{ field: 'agent', op: '=', value: card.id }] },
          dimensions: ['block'],
          measures: [
            { measure: 'chars', aggregation: 'p50' },
            { measure: 'budget', aggregation: 'max' },
            { measure: 'count', aggregation: 'count' },
            { measure: 'truncatedRate', aggregation: 'avg' },
          ],
          orderBy: [{ field: 'p50_chars', direction: 'desc' }],
          limit: 100,
        };
        const budgets = (await api('GET', `${repo}/ai/metrics?query=${encodeURIComponent(JSON.stringify(budgetQuery))}`).catch(() => ({ result: { rows: [] } }))).result.rows.filter((row) => row.max_budget !== null);
        const context = await api('GET', `${repo}/agents-catalog/${encodeURIComponent(card.id)}/context?days=30`).catch(() => null);
        return out({ ...card, ...(existsSync(absolute) ? { sourcePath: absolute } : {}), versionWatch: watched, contextBudgets: budgets, context }, () => {
          const target = card.defaultTarget;
          console.log(`${card.id}  ${card.name}${card.critical ? '  [critical]' : ''}${card.status === 'retired' ? '  [retired]' : ''}`);
          console.log(`  ${card.purpose}`);
          console.log(`  family ${card.family} · harness ${card.harness} · output ${card.output}${card.internal ? ' · internal (Claude only)' : ''}`);
          console.log(`  default ${target.provider} ${target.model}${target.effort ? ` · ${target.effort}` : ''}${card.limits ? ` · limits ${JSON.stringify(card.limits)}` : ''}`);
          // El modelo de verdad sale de su ruta (plan 3 de «Agentes bajo control», fase 7): la de .ak/ai/routing/<id>.json, la copia de la app o la ficha.
          if (card.route)
            console.log(
              `  modelo: ${card.route.target.provider}/${card.route.target.model ?? '-'}${card.route.target.effort ? ` · ${card.route.target.effort}` : ''}${Object.keys(card.route.target.limits ?? {}).length ? ` · ${JSON.stringify(card.route.target.limits)}` : ''} (${card.route.revision !== null ? `ruta r${card.route.revision}` : 'ficha'} · ${card.route.source})`,
            );
          console.log(`  tools ${Array.isArray(card.tools.native) ? card.tools.native.join(', ') : card.tools.native}${card.tools.mcp.length ? ` · mcp ${card.tools.mcp.map((m) => `${m.server} (${m.mode})`).join(', ')}` : ''}`);
          console.log(`  launched from src/main/${card.launchedFrom}`);
          console.log(`  card: ${existsSync(absolute) ? absolute : card.sourcePath + ' (in the Agent Kanban repo)'}`);
          // Sus prompts en el registro del repo de Agent Kanban (plan 3 de «Agentes bajo control»): la versión en production y de dónde sale ahora.
          const fromWhere = { ak: 'registro del repo de ak', stale: 'última lectura del registro', copy: 'copia de la app' };
          for (const prompt of card.registryPrompts ?? [])
            console.log(`  prompt ${prompt.name}  ${prompt.production === null ? 'not found' : `production v${prompt.production} (${fromWhere[prompt.source] ?? 'sin fuente'})`}${prompt.requiredVariables.length ? `  bloqueadas: ${prompt.requiredVariables.join(', ')}` : ''}`);
          // Las sesiones que siguen con un prompt de sistema anterior al de production (plan 3 de «Agentes bajo control», fase 6): las que la app tiene abiertas o ha visto.
          if (card.staleSessions !== undefined) console.log(`  sesiones abiertas con un prompt antiguo: ${card.staleSessions}`);
          printWatch();
          if (context?.hasRuns) {
            const { growth, compactions, cache } = context;
            const parts = [
              growth?.summary ? growth.summary.charAt(0).toLowerCase() + growth.summary.slice(1) : null,
              compactions?.sessions ? `compacta en el ${pctOf(compactions.rate)} de las sesiones (${compactions.compactedSessions} de ${compactions.sessions})` : null,
              cache.ratio === null ? 'sin datos de caché' : `caché ${pctOf(cache.ratio)}`,
            ];
            console.log(`  Contexto (30 días): ${parts.filter(Boolean).join(' · ')}`);
          }
          if (budgets.length) console.log('  Presupuestos de contexto (7 días): median chars / budget');
          for (const row of budgets)
            console.log(
              `    ${String(row.block).padEnd(44)} ${String(Math.round(row.p50_chars)).padStart(7)} / ${String(row.max_budget).padEnd(7)} ${row.count_count} turn(s)${row.p50_chars > row.max_budget ? '  OVER' : ''}${row.avg_truncatedRate ? `  cut in ${Math.round(row.avg_truncatedRate * 100)} %` : ''}`,
            );
        });
      }
      if (sub === 'agent-experiment') {
        const id = rest[1];
        if (!id) usage('usage: ak ai agent-experiment <id> [--dataset suite-<id>|capacidad-<id>|<other>] [--items a,b] [--repetitions 3] [--evaluators a,b] [--budget 3] [--estimate] [--no-wait]');
        // Lanzado por una puerta (`ak ai gate run`, fase 8): su contexto viaja con el run.
        let context = null;
        if (process.env.AK_EXPERIMENT_CONTEXT) {
          try {
            const parsed = JSON.parse(process.env.AK_EXPERIMENT_CONTEXT);
            context = { gate: parsed.gate ?? null, fase: parsed.fase ?? null, ...(parsed.plan ? { plan: parsed.plan } : {}), ...(parsed.launchedBy ? { launchedBy: parsed.launchedBy } : {}) };
          } catch {
            console.error('AK_EXPERIMENT_CONTEXT is not valid JSON: ignored');
          }
        }
        const body = {
          ...(flags.dataset ? { dataset: flags.dataset } : {}),
          ...(flags.items ? { items: flags.items.split(',').filter(Boolean) } : {}),
          ...(flags.repetitions ? { repetitions: Number(flags.repetitions) } : {}),
          ...(flags.evaluators !== undefined ? { evaluators: flags.evaluators.split(',').filter(Boolean) } : {}),
          ...(flags.budget ? { budgetUsd: Number(flags.budget) } : {}),
          ...(context ? { context } : {}),
        };
        const route = `${repo}/agents-catalog/${encodeURIComponent(id)}/experiments`;
        const estimate = await api('POST', `${route}/estimate`, body);
        // Una suite barata cuesta milésimas: con menos de 0,1 se ven tres decimales.
        const eq = (value) => `${(value ?? 0) === 0 ? '0' : (value ?? 0) < 0.1 ? value.toFixed(3) : String(Math.round(value * 100) / 100)}`.replace('.', ',') + ' $ eq.';
        const line = `≈ ${eq(estimate.usd)} · ${estimate.executions} ejecuciones · tope ${eq(estimate.capUsd)}`;
        const detail = `  ${estimate.agent}${estimate.versionNumber ? ` v${estimate.versionNumber}` : ''} · dataset ${estimate.dataset.id}@v${estimate.dataset.version} · ${estimate.items} caso(s) × ${estimate.repetitions} · ${estimate.maxConcurrency} a la vez · ${estimate.basis === 'history' ? 'lo medido en el último run' : 'lo que dice la ficha'}${estimate.evaluators.length ? ` · evaluadores ${estimate.evaluators.join(', ')}` : ' · sin evaluadores'}${estimate.warnings.length ? `\n  ${estimate.warnings.join('\n  ')}` : ''}`;
        if (flags.estimate || estimate.exceedsCap) return out(estimate, () => console.log(`${line}\n${detail}\n${flags.estimate ? 'no se gastó nada' : 'NO se lanzó: pasa del tope (--budget lo sube)'}`));
        if (!json) console.log(`${line}\n${detail}`);
        const launched = await api('POST', route, { estimateId: estimate.estimateId });
        const runId = launched.run.id;
        if (flags['no-wait']) return out(launched, () => console.log(`lanzado ${runId} · ${launched.run.name} · ${launched.run.runName}  (ak ai experiment ${runId})`));
        let detailRun;
        for (;;) {
          detailRun = await api('GET', `${repo}/ai/experiments/${encodeURIComponent(runId)}`);
          if (['completed', 'stopped', 'failed', 'interrupted'].includes(detailRun.run.status)) break;
          await new Promise((done) => setTimeout(done, 2000));
        }
        const r = detailRun.run;
        const pct = (c) => (c.mean === null ? '-' : `${Math.round(c.mean * 100)} %`);
        const criteria = (detailRun.summary?.criteria ?? []).map((c) => `${c.name} ${c.dataType === 'BOOLEAN' ? pct(c) : c.mean === null ? '-' : String(Math.round(c.mean * 100) / 100).replace('.', ',')}`);
        const spent = (r.spend.taskUsd ?? 0) + (r.spend.evaluatorsUsd ?? 0);
        return out(detailRun, () =>
          console.log(
            `${runId} · ${r.name} · ${r.runName} · ${r.status}${r.stopReason ? ` (${r.stopReason})` : ''} · ${r.counts.reported}/${r.counts.expected} ejecuciones · ${r.counts.taskErrors} con error · ${r.counts.traceMissing} sin traza · gasto ${eq(spent)} de ${eq(r.budget.capUsd)}${detailRun.summary ? ` · éxito ${pct(detailRun.summary.taskSuccess)}` : ''}${criteria.length ? ` · ${criteria.join(' · ')}` : ''}`,
          ),
        );
      }
      if (sub === 'traces') {
        const query = new URLSearchParams();
        for (const name of ['name', 'user', 'session', 'agent', 'block', 'level', 'env', 'since', 'limit', 'cursor']) if (flags[name]) query.set(name, flags[name]);
        if (flags.ak) query.set('ak', '1');
        const page = await api('GET', `${repo}/ai/traces${query.size ? `?${query}` : ''}`);
        return out(page, () => {
          if (page.rows.length === 0) return console.log('(no traces: is the app connected in IA › Ajustes, and did it run since then?)');
          for (const t of page.rows) {
            const level = t.level === 'DEFAULT' ? '' : `  ${t.level}`;
            console.log(`${t.startTime.slice(0, 19).replace('T', ' ')}  ${t.traceId}  ${t.name}  ${aiDuration(t.latencyMs)}  ${t.steps} step(s)  ${aiCost(t)}${t.userId ? `  user ${t.userId}` : ''}${t.sessionId ? `  session ${t.sessionId}` : ''}${level}`);
            if (t.inputPreview) console.log(`  ↳ ${t.inputPreview.replace(/\s+/g, ' ').slice(0, 120)}`);
          }
          if (page.nextCursor) console.log(`(more: --cursor ${page.nextCursor})`);
        });
      }
      if (sub === 'metrics') {
        const UNITS = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
        const instant = (value) => {
          const relative = /^(\d+)\s*([smhd])$/.exec(value.trim());
          if (relative) return new Date(Date.now() - Number(relative[1]) * UNITS[relative[2]]).toISOString();
          if (Number.isNaN(Date.parse(value))) usage(`--since and --until take 30m, 1h, 2d or an ISO date (got "${value}")`);
          return new Date(value).toISOString();
        };
        let metricsQuery;
        if (flags.query) {
          try {
            metricsQuery = JSON.parse(flags.query);
          } catch {
            usage('--query must be a MetricsQuery as JSON');
          }
        } else {
          const view = flags.view ?? 'observations';
          const measures = (flags.measure ?? 'count:count').split(',').map((item) => {
            const [measure, aggregation] = item.split(':');
            return { measure, aggregation: aggregation ?? 'sum' };
          });
          const order = flags.order ? flags.order.split(',').map((item) => ({ field: item.split(':')[0], direction: item.split(':')[1] === 'asc' ? 'asc' : 'desc' })) : undefined;
          metricsQuery = {
            view,
            where: { from: instant(flags.since ?? '24h'), to: flags.until ? instant(flags.until) : new Date().toISOString(), ...(flags.env ? { environments: flags.env.split(',') } : {}), ...(flags.ak ? { includeAkEnvironments: true } : {}) },
            ...(flags.by ? { dimensions: flags.by.split(',') } : {}),
            measures,
            ...(flags.granularity ? { time: { granularity: flags.granularity } } : {}),
            ...(order ? { orderBy: order } : {}),
            ...(flags.limit ? { limit: Number(flags.limit) } : {}),
          };
        }
        const { result } = await api('GET', `${repo}/ai/metrics?query=${encodeURIComponent(JSON.stringify(metricsQuery))}`);
        return out(result, () => {
          if (result.rows.length === 0) return console.log('(no rows: is the app connected in IA › Ajustes, did it run in this range, and are the filters too narrow? ak-* environments need --ak)');
          const columns = [...(result.granularity ? ['time'] : []), ...(metricsQuery.dimensions ?? []), ...metricsQuery.measures.map((m) => `${m.aggregation}_${m.measure}`)];
          const cell = (value) => (value === null || value === undefined ? '-' : String(value));
          const widths = columns.map((column) => Math.max(column.length, ...result.rows.map((row) => cell(row[column]).length)));
          console.log(columns.map((column, i) => column.padEnd(widths[i])).join('  '));
          for (const row of result.rows) console.log(columns.map((column, i) => (typeof row[column] === 'number' ? cell(row[column]).padStart(widths[i]) : cell(row[column]).padEnd(widths[i]))).join('  '));
          if (result.truncated) console.log('(truncated: raise --limit, or add a filter)');
        });
      }
      if (sub === 'session') {
        if (!rest[1]) usage('usage: ak ai session <sessionId>');
        const detail = await api('GET', `${repo}/ai/sessions/${encodeURIComponent(rest[1])}`);
        return out(detail, () => {
          const s = detail.session;
          console.log(
            `session ${s.sessionId}  ${s.traces} trace(s) · ${aiDuration(s.durationMs)} · ${typeof s.cost === 'number' ? `${s.cost} US$` : '— US$'}${s.users.length ? ` · user: ${s.users.join(', ')}` : ''}${s.errors ? ` · ${s.errors} with errors` : ''}${s.tasks.length ? ` · tasks: ${s.tasks.join(', ')}` : ''}`,
          );
          for (const t of detail.traces) {
            console.log(`${t.startTime.slice(0, 19).replace('T', ' ')}  ${t.traceId}  ${t.name}${t.tasks.length ? `  [${t.tasks.join(', ')}]` : ''}  ${aiDuration(t.latencyMs)}  ${aiCost(t)}${t.level === 'DEFAULT' ? '' : `  ${t.level}`}`);
            if (t.inputPreview) console.log(`  ↳ ${t.inputPreview.replace(/\s+/g, ' ').slice(0, 120)}`);
            console.log(`  io: ${t.rootIoPath}`);
          }
        });
      }
      if (sub === 'alerts') {
        const view = await api('GET', `${repo}/ai/alerts`);
        return out(view, () => {
          console.log(`rules${view.customized ? ' (this repo changed some)' : ' (the defaults)'}${view.problem ? `  PROBLEM: ${view.problem}` : ''}  evaluated ${view.state.evaluatedAt ?? 'never'}`);
          const r = view.rules.rules;
          console.log(
            `  coste-diario ${r['coste-diario'].enabled ? `on: ≥ ${r['coste-diario'].limitUsd} US$ in 24 h` : 'off'}  |  pico-de-coste ${r['pico-de-coste'].enabled ? `on: ≥ ${r['pico-de-coste'].factor} × p90 hourly and ≥ ${r['pico-de-coste'].minUsd} US$` : 'off'}  |  latencia ${r.latencia.enabled ? `on: p95 ≥ ${r.latencia.factor} × usual per task, ≥ ${r.latencia.minTraces} traces` : 'off'}  |  calidad ${r.calidad.enabled ? `on: ≥ ${r.calidad.minEffect * 100} % worse, ≥ ${r.calidad.minScores} scores` : 'off'}`,
          );
          const names = Object.keys(view.state.instances);
          if (names.length === 0) console.log('(no instances evaluated yet: the app has to have sent something in the last 24 h)');
          for (const name of names) {
            const i = view.state.instances[name];
            console.log(`${name}  ${i.state}${i.state === 'firing' ? ` since ${i.since}` : ''}  ${i.detail}`);
          }
          for (const h of view.state.history.slice(0, 5)) console.log(`firing ${h.firedAt}${h.endedAt ? ` → ${h.endedAt}` : ' (open)'}  ${h.instance}  ${h.detail}`);
        });
      }
      if (sub === 'evaluator-templates') {
        const catalog = await api('GET', `${repo}/ai/evaluator-templates`);
        return out(catalog, () => {
          for (const t of catalog.templates) console.log(`${t.key}  ${t.method}  ${t.calls} call(s)  ~${t.estimatedCostUsd} US$/run  ${t.ready ? '' : '(recipe: not yet)  '}${t.name}`);
        });
      }
      if (sub === 'prompts') {
        const list = await api('GET', `${repo}/ai/prompts`);
        return out(list, () => {
          if (list.length === 0) return console.log('(no prompts: ak ai new prompt <name> --file <draft.json>)');
          for (const p of list)
            console.log(
              `${p.name}  ${p.type}  ${
                Object.entries(p.labels)
                  .map(([label, v]) => `${label} v${v}`)
                  .join(', ') || 'no labels'
              }  latest v${p.latest}${p.archived ? '  archived' : ''}`,
            );
        });
      }
      if (sub === 'prompt') {
        if (!rest[1]) usage('usage: ak ai prompt <name>');
        const p = await api('GET', `${repo}/ai/prompts/${encodeURIComponent(rest[1])}`);
        return out(p, () => {
          console.log(
            `${p.name}  ${p.type}  ${
              Object.entries(p.labels)
                .map(([label, v]) => `${label} v${v}`)
                .join(', ') || 'no labels'
            }${p.archived ? '  archived' : ''}`,
          );
          // Un prompt de un agente de ak (plan 3 de «Agentes bajo control»): las variables que pone la app y que una versión no puede quitar, y quién lo usa.
          if (p.locked) console.log(`bloqueadas: ${p.locked.requiredVariables.join(', ') || '—'}\ndueño: ${p.agents?.length ? p.agents.join(', ') : p.locked.owner}`);
          for (const v of p.versionList)
            console.log(
              `v${v.version}  ${v.labels.join(', ') || '-'}  ${v.createdBy}  ${v.createdAt.slice(0, 10)}${v.message ? `  ${v.message}` : ''}\n  ${v.path}\n  resolved: ${v.resolvedPath}${v.dependencies.length ? `\n  uses: ${v.dependencies.map((d) => `${d.name}@${d.version}`).join(', ')}` : ''}`,
            );
          for (const b of p.broken) console.log(`v${b.version} NOT served: ${b.reason}`);
        });
      }
      if (sub === 'new' && rest[1] === 'prompt') {
        if (!rest[2] || !flags.file) usage('usage: ak ai new prompt <name> --file <draft.json> [--production]');
        const draft = JSON.parse(readFileSync(resolve(flags.file), 'utf8'));
        const created = await api('POST', `${repo}/ai/prompts`, {
          name: rest[2],
          description: draft.description ?? null,
          draft: { type: draft.type, prompt: draft.prompt, config: draft.config },
          message: flags.message ?? draft.message ?? null,
          labels: flags.production ? ['production'] : [],
        });
        return out(created, () => console.log(`created prompt ${created.name} (v1${flags.production ? ', production' : ''})\n  ${created.versionList[0].path}`));
      }
      if (sub === 'prompt-version') {
        if (!rest[1] || !flags.file) usage('usage: ak ai prompt-version <name> --file <draft.json> --message "text" [--label candidate]');
        const draft = JSON.parse(readFileSync(resolve(flags.file), 'utf8'));
        const created = await api('POST', `${repo}/ai/prompts/${encodeURIComponent(rest[1])}/versions`, { draft: { type: draft.type, prompt: draft.prompt, config: draft.config }, message: flags.message ?? draft.message ?? null, labels: flags.label ? [flags.label] : [] });
        return out(created, () => console.log(`v${created.version} of ${created.name}${created.labels.length ? ` (${created.labels.join(', ')})` : ''}, not in production\n  ${created.path}`));
      }
      if (sub === 'prompt-label') {
        const [name, label, version] = [rest[1], rest[2], Number(rest[3])];
        if (!name || !label || !Number.isInteger(version)) usage('usage: ak ai prompt-label <name> <label> <version>');
        const p = await api('PUT', `${repo}/ai/prompts/${encodeURIComponent(name)}/labels/${encodeURIComponent(label)}`, { version });
        return out(p, () =>
          console.log(
            `${p.name}: ${Object.entries(p.labels)
              .map(([l, v]) => `${l} v${v}`)
              .join(', ')}`,
          ),
        );
      }
      if (sub === 'product-skills') {
        const list = await api('GET', `${repo}/ai/skills`);
        return out(list, () => {
          if (list.length === 0) return console.log('(no product skills: ak ai new product-skill <name> <folder>)');
          for (const k of list)
            console.log(
              `${k.name}  ${
                Object.entries(k.labels)
                  .map(([label, v]) => `${label} v${v}`)
                  .join(', ') || 'no labels'
              }  latest v${k.latest}${k.archived ? '  archived' : ''}  ${k.description}`,
            );
        });
      }
      if (sub === 'product-skill') {
        if (!rest[1]) usage('usage: ak ai product-skill <name>');
        const k = await api('GET', `${repo}/ai/skills/${encodeURIComponent(rest[1])}`);
        return out(k, () => {
          console.log(
            `${k.name}  ${
              Object.entries(k.labels)
                .map(([label, v]) => `${label} v${v}`)
                .join(', ') || 'no labels'
            }${k.archived ? '  archived' : ''}`,
          );
          for (const v of k.versionList) console.log(`v${v.version}  ${v.labels.join(', ') || '-'}  ${v.createdBy}  ${v.createdAt.slice(0, 10)}${v.message ? `  ${v.message}` : ''}\n  ${v.dir}  (${v.files.length} file(s))`);
          for (const b of k.broken) console.log(`v${b.version} NOT served: ${b.reason}`);
        });
      }
      if (sub === 'new' && rest[1] === 'product-skill') {
        if (!rest[2] || !rest[3]) usage('usage: ak ai new product-skill <name> <folder> [--production]');
        const created = await api('POST', `${repo}/ai/skills`, { name: rest[2], files: readProductSkillFolder(rest[3]), message: flags.message ?? null, labels: flags.production ? ['production'] : [] });
        return out(created, () => console.log(`created product skill ${created.name} (v1${flags.production ? ', production' : ''})\n  ${created.versionList[0].dir}${created.warnings.length ? `\n  warning: ${created.warnings.join('; ')}` : ''}`));
      }
      if (sub === 'product-skill-version') {
        if (!rest[1] || !rest[2]) usage('usage: ak ai product-skill-version <name> <folder> --message "text" [--label candidate]');
        const created = await api('POST', `${repo}/ai/skills/${encodeURIComponent(rest[1])}/versions`, { files: readProductSkillFolder(rest[2]), message: flags.message ?? null, labels: flags.label ? [flags.label] : [] });
        return out(created, () => console.log(`v${created.version} of ${rest[1]}${created.labels.length ? ` (${created.labels.filter((l) => l !== 'latest').join(', ')})` : ''}, not in production\n  ${created.dir}`));
      }
      if (sub === 'product-skill-label') {
        const [name, label, version] = [rest[1], rest[2], Number(rest[3])];
        if (!name || !label || !Number.isInteger(version)) usage('usage: ak ai product-skill-label <name> <label> <version>');
        const k = await api('PUT', `${repo}/ai/skills/${encodeURIComponent(name)}/labels/${encodeURIComponent(label)}`, { version });
        return out(k, () =>
          console.log(
            `${k.name}: ${Object.entries(k.labels)
              .map(([l, v]) => `${l} v${v}`)
              .join(', ')}`,
          ),
        );
      }
      if (sub === 'prompt-metrics') {
        if (!rest[1]) usage('usage: ak ai prompt-metrics <name> [--since 7d]');
        const rows = await api('GET', `${repo}/ai/prompts/${encodeURIComponent(rest[1])}/metrics${flags.since ? `?since=${encodeURIComponent(flags.since)}` : ''}`);
        return out(rows, () => {
          if (rows.length === 0) return console.log(`(${rest[1]} has no generations linked in this range)`);
          const n = (value, digits = 4) => (value === null ? '-' : Number(value.toFixed(digits)));
          for (const r of rows) {
            console.log(
              `v${r.version}  ${r.generations} generation(s) in ${r.traces} trace(s)  p50 ${n(r.latencyMsP50, 0)} ms · ${n(r.tokensInP50, 0)}→${n(r.tokensOutP50, 0)} tok · ${n(r.costUsdP50)} US$ (total ${n(r.costUsdTotal)})  served: ak ${r.bySource.ak}, last answer of ak ${r.bySource.stale}, repo copy ${r.bySource.copy}${r.bySource.unknown ? `, unknown ${r.bySource.unknown}` : ''}`,
            );
            for (const sc of r.scores) console.log(`  ${sc.name} (${sc.target})  ${sc.dataType === 'CATEGORICAL' ? JSON.stringify(sc.distribution) : `mean ${n(sc.mean, 3)}`}  n=${sc.n}`);
          }
        });
      }
      if (sub === 'product-skill-usage') {
        if (!rest[1]) usage('usage: ak ai product-skill-usage <name> [--since 7d]');
        const rows = await api('GET', `${repo}/ai/skills/${encodeURIComponent(rest[1])}/usage${flags.since ? `?since=${encodeURIComponent(flags.since)}` : ''}`);
        return out(rows, () => {
          if (rows.length === 0) return console.log(`(${rest[1]} was neither offered nor loaded in this range)`);
          for (const r of rows) console.log(`${r.version === null ? 'unknown version' : `v${r.version}`}  offered in ${r.offeredIn} generation(s), loaded in ${r.loadedIn} step(s)  ${r.byFile.map((f) => `${f.file} ${f.loads}`).join(' · ')}`);
        });
      }
      if (sub === 'prompt-experiment') {
        const name = rest[1];
        if (!name || !flags.versions || !flags.dataset || !flags.evaluators) usage('usage: ak ai prompt-experiment <name> --versions 1,2 --dataset <id> --evaluators a,b [--models openai/gpt-5.4-mini] [--var name=file:docs/x.md] [--repetitions N] [--estimate]');
        const variables = {};
        for (const entry of flags.vars ?? []) {
          const eq = entry.indexOf('=');
          const [from, ...tail] = entry.slice(eq + 1).split(':');
          const value = tail.join(':');
          if (eq < 1 || !['file', 'text', 'input', 'metadata'].includes(from)) usage(`--var ${entry}: use name=file:<path> | text:<text> | input:<path> | metadata:<path>`);
          variables[entry.slice(0, eq)] = from === 'file' ? { from, path: value } : from === 'text' ? { from, text: value } : from === 'metadata' ? { from, path: value } : { from, ...(value ? { path: value } : {}) };
        }
        const models = (flags.models ?? 'openai/gpt-5.4-mini').split(',').map((entry) => {
          const [provider, ...model] = entry.split('/');
          return { provider, model: model.join('/') };
        });
        const body = { prompt: name, versions: flags.versions.split(',').map(Number), models, dataset: { id: flags.dataset }, evaluators: flags.evaluators.split(','), variables, ...(flags.repetitions ? { repetitions: Number(flags.repetitions) } : {}) };
        const estimate = await api('POST', `${repo}/ai/prompt-experiments/estimate`, body);
        const line = `≈ ${estimate.totalUsd === null ? 'n/a' : `${estimate.totalUsd} US$`} for ${estimate.combos.length} run(s) · ${estimate.items} item(s) x ${estimate.repetitions} · cap ${estimate.capUsd} US$ (${estimate.perRunCapUsd} per run)`;
        const problems = [...estimate.warnings, ...(estimate.unresolvedVariables.length ? [`no source for ${estimate.unresolvedVariables.map((v) => `{${'{'}${v}}}`).join(', ')}: add --var`] : []), ...(estimate.exceedsCap ? ['over the cap'] : [])];
        if (flags.estimate || problems.length)
          return out(estimate, () =>
            console.log(`${line}\n${estimate.combos.map((c) => `  v${c.version} · ${c.model.provider}/${c.model.model}: ≈ ${c.usd} US$ (${c.basis})`).join('\n')}${problems.length ? `\n${problems.join('\n')}` : ''}\n${flags.estimate ? 'nothing was spent' : 'NOT launched'}`),
          );
        const launched = await api('POST', `${repo}/ai/prompt-experiments`, body);
        return out(launched, () => console.log(`launched ${launched.launchId}: ${line}\n  runs: ${launched.runIds.join(', ')}  (ak ai experiment <runId>, ak ai compare <runA> <runB>)`));
      }
      if (sub === 'routes') {
        const list = await api('GET', `${repo}/ai/routes`);
        return out(list, () => {
          if (list.length === 0) return console.log('(no tasks yet: the app must ask ak for its model with ak.routing.route in its code)');
          const model = (t) => (t ? `${t.provider}/${t.model}${(t.params?.effort ?? t.effort) ? ` (${t.params?.effort ?? t.effort})` : ''}` : '-');
          // Las rutas de los agentes de ak (kind agent, plan 3 de «Agentes bajo control»): su destino dicho con el nombre real del modelo.
          for (const r of list) {
            if (r.state === 'policy' && r.kind === 'agent') console.log(`${r.task}  agent  r${r.revision}  ${r.labels.production}${r.candidate ? `  candidate ${r.labels.candidate} at ${r.candidate.trafficPct} %` : ''}\n  ${r.path}`);
            else if (r.state === 'policy') console.log(`${r.task}  product  revision ${r.revision}  production ${model(r.production)}  candidate ${r.candidate ? `${model(r.candidate.target)} at ${r.candidate.trafficPct} %` : '-'}\n  ${r.path}`);
            else if (r.state === 'invalid') console.log(`${r.task}  INVALID policy: ${r.invalid}\n  ${r.path}`);
            else if (r.state === 'seen') console.log(`${r.task}  no policy; the app uses ${model(r.seen.default)} from its code  (ak ai route adopt ${r.task})`);
            else console.log(`${r.task}  traced only: it does not ask ak for its model`);
          }
        });
      }
      if (sub === 'route') {
        const action = ['adopt', 'propose', 'withdraw', 'gate', 'check', 'live'].includes(rest[1]) ? rest[1] : null;
        const task = action ? rest[2] : rest[1];
        if (!task) usage('usage: ak ai route <task>  |  ak ai route adopt|propose|withdraw|gate|check|live <task> ...');
        const base = `${repo}/ai/routes`;
        const model = (t) => (t ? `${t.provider}/${t.model}${(t.params?.effort ?? t.effort) ? ` (${t.params?.effort ?? t.effort})` : ''}` : '-');
        const actorLabel = { app: 'la app', user: 'la persona', agent: 'un agente' };
        const showAgent = (r) => console.log(`${r.labels.production} · r${r.revision} · ${actorLabel[r.lastActor] ?? r.lastActor ?? '-'}${r.candidate ? `\n  candidate ${r.labels.candidate} at ${r.candidate.trafficPct} %` : ''}${r.path ? `\n  ${r.path}` : ''}`);
        const show = (r, extra = '') =>
          r.kind === 'agent' && !extra
            ? showAgent(r)
            : console.log(`${r.task}  revision ${r.revision ?? '-'}  production ${model(r.production)}  candidate ${r.candidate ? `${model(r.candidate.target)} at ${r.candidate.trafficPct} %` : '-'}${extra}${r.path ? `\n  ${r.path}` : ''}`);
        if (action === 'adopt') {
          const r = await api('POST', base, { task });
          return out(r, () => show(r, '  (adopted: nothing changes for the app)'));
        }
        if (action === 'propose') {
          if (!flags.provider || !flags.model) usage('usage: ak ai route propose <task> --provider <openai|anthropic|claude|codex> --model <model> [--effort low] [--max-output-tokens N] [--max-turns N] [--max-budget-usd N] [--timeout-min N] [--note "why"]');
          // La ruta de un agente de ak va a una CLI (`claude`|`codex`) con sus limites; la de un producto, a una API (`openai`|`anthropic`) con sus parametros.
          const agentRoute = flags.provider === 'claude' || flags.provider === 'codex';
          const limits = {};
          if (flags['max-turns']) limits.maxTurns = Number(flags['max-turns']);
          if (flags['max-budget-usd']) limits.maxBudgetUsd = Number(flags['max-budget-usd']);
          if (flags['timeout-min']) limits.timeoutMs = Math.round(Number(flags['timeout-min']) * 60_000);
          if (agentRoute && flags['max-output-tokens']) usage('--max-output-tokens is for product routes: the route of an agent takes --max-turns, --max-budget-usd and --timeout-min');
          if (!agentRoute && Object.keys(limits).length) usage('--max-turns, --max-budget-usd and --timeout-min are for the routes of agents (--provider claude|codex)');
          const params = {};
          if (flags.effort) params.effort = flags.effort;
          if (flags['max-output-tokens']) params.maxOutputTokens = Number(flags['max-output-tokens']);
          const target = agentRoute
            ? { provider: flags.provider, model: flags.model, ...(flags.effort ? { effort: flags.effort } : {}), ...(Object.keys(limits).length ? { limits } : {}) }
            : { provider: flags.provider, model: flags.model, ...(Object.keys(params).length ? { params } : {}) };
          const r = await api('POST', `${base}/${encodeURIComponent(task)}/candidate`, { target, note: flags.note });
          return out(r, () => {
            show(r, '  (candidate at 0 %: the person sends traffic and promotes)');
            for (const w of r.warnings ?? []) console.log(`  warning ${w.code}: ${w.message}`);
          });
        }
        if (action === 'withdraw') {
          const r = await api('DELETE', `${base}/${encodeURIComponent(task)}/candidate`);
          return out(r, () => show(r, '  (candidate withdrawn)'));
        }
        if (action === 'check') {
          const started = await api('POST', `${base}/${encodeURIComponent(task)}/checks`, { launchedBy: flags['launched-by'] === 'user' ? 'user' : 'agent' });
          // Como `ak ai gate run`: el comando se ejecuta en la raíz del árbol de trabajo desde el que se llama (sube hasta el directorio con `.git`).
          let cwd = process.cwd();
          for (let dir = cwd; ; dir = dirname(dir)) {
            if (existsSync(join(dir, '.git'))) {
              cwd = dir;
              break;
            }
            if (dirname(dir) === dir) break;
          }
          const runStep = (step) =>
            new Promise((resolveExit) => {
              if (!json) process.stderr.write(`  ${step.variant === 'candidate' ? 'candidate' : 'production'}: running ${started.command}\n`);
              const child = spawn(started.command, { shell: true, stdio: 'inherit', cwd, env: { ...process.env, ...step.env } });
              child.on('error', () => resolveExit(1));
              child.on('exit', (code) => resolveExit(code ?? 1));
            });
          let step = started.step;
          let next;
          for (let turn = 0; turn < 3; turn++) {
            await runStep(step);
            next = await api('POST', `${base}/${encodeURIComponent(task)}/checks/${started.checkId}/next`, {});
            if (!next.step) break;
            step = next.step;
          }
          // Espera a los jueces y a la comparación: hasta 15 min.
          const deadline = Date.now() + (Number(process.env.AK_GATE_WAIT_MS) || 15 * 60_000);
          let check = next?.check ?? (await api('GET', `${base}/${encodeURIComponent(task)}/checks/${started.checkId}`));
          while (!['done', 'failed', 'abandoned'].includes(check.status) && Date.now() < deadline) {
            if (!json) process.stderr.write(`  waiting for the judges and the comparison… (${check.status})\r`);
            await new Promise((r) => setTimeout(r, Number(process.env.AK_GATE_POLL_MS) || 1000));
            check = await api('GET', `${base}/${encodeURIComponent(task)}/checks/${started.checkId}`);
          }
          const VERDICT_LABEL = { 'no-regression': 'No regression', regression: 'Regression', inconclusive: 'Inconclusive', 'not-comparable': 'Not comparable' };
          return out(check, () => {
            if (check.status === 'done') console.log(`${VERDICT_LABEL[check.verdict] ?? check.verdict} · ${check.headline}${check.rowsPath ? `\n  ${check.rowsPath}` : ''}`);
            else if (check.status === 'failed' || check.status === 'abandoned') console.log(`The check ${check.status === 'failed' ? 'failed' : 'was abandoned'}: ${check.error}`);
            else console.log(`The check is still ${check.status}: ak ai route ${task} will show it when it ends`);
            if (flags.strict && check.verdict === 'regression') process.exitCode = 1;
          });
        }
        if (action === 'live') {
          const l = await api('GET', `${base}/${encodeURIComponent(task)}/live`);
          return out(l, () => {
            const f = (value, digits = 2) => (value === null || value === undefined ? '-' : Number(value).toFixed(digits).replace('.', ','));
            console.log(l.headline);
            console.log(`  ${l.unit === 'session' ? 'sessions' : 'users'}: production ${l.units.production}, candidate ${l.units.candidate}${l.plannedPerVariant ? ` of ${l.plannedPerVariant} planned per variant` : ''}`);
            for (const c of [...(l.primary ? [l.primary] : []), ...l.secondary])
              console.log(`  ${c === l.primary ? '* ' : '  '}${c.name}: ${f(c.production.mean)} -> ${f(c.candidate.mean)}  ${c.delta === null ? '' : `${f(c.delta)} (CI ${c.ci95 ? `${f(c.ci95[0])} to ${f(c.ci95[1])}` : '-'})`}  ${c.status}`);
            const cost = l.costPerTurn;
            console.log(`  cost per turn: ${f(cost.production?.value, 4)} -> ${f(cost.candidate?.value, 4)} US$${cost.deltaPct ? ` (${f(cost.deltaPct.value, 0)} %, CI ${f(cost.deltaPct.ci95?.[0], 0)} % to ${f(cost.deltaPct.ci95?.[1], 0)} %)` : ''}`);
            console.log(`  latency p50 / p95: production ${f(l.latencyMs.production.p50, 0)} / ${f(l.latencyMs.production.p95, 0)} ms, candidate ${f(l.latencyMs.candidate.p50, 0)} / ${f(l.latencyMs.candidate.p95, 0)} ms`);
            console.log(`  failures of the candidate: ${l.failures.candidate.fallbacks} of ${l.failures.candidate.turns} turns went back to production`);
            for (const note of l.notes) console.log(`  note: ${note}`);
          });
        }
        if (action === 'gate') {
          if (!flags.dataset || !flags.command) usage('usage: ak ai route gate <task> --dataset <id> --command "<command>" [--baseline <id>] [--repetitions 3]');
          const r = await api('PUT', `${base}/${encodeURIComponent(task)}/gate`, { datasetId: flags.dataset, command: flags.command, baselineId: flags.baseline, repetitions: flags.repetitions ? Number(flags.repetitions) : undefined });
          return out(r, () => show(r, `  (gate: dataset ${flags.dataset})`));
        }
        const r = await api('GET', `${base}/${encodeURIComponent(task)}`);
        const checks = await api('GET', `${base}/${encodeURIComponent(task)}/checks`).catch(() => []);
        return out(r, () => {
          show(r);
          if (r.gate) console.log(`  gate: dataset ${r.gate.datasetId}  ${r.gate.command}`);
          for (const c of checks.slice(0, 3)) console.log(`  check ${c.id}: ${c.status}${c.verdict ? ` · ${c.verdict} · ${c.headline}` : c.error ? ` · ${c.error}` : ''}`);
          if (r.seen) console.log(`  the app declared ${model(r.seen.default)} and can call ${r.seen.providers.join(', ')} (last seen ${r.seen.lastSeenAt})`);
          for (const u of r.usage) console.log(`  7 days: ${u.provider ?? '?'}/${u.model ?? '?'}  ${u.calls} calls${u.costUsd !== null ? `  ${u.costUsd.toFixed(4)} US$` : ''}`);
        });
      }
      if (sub === 'runtime-copy') {
        const results = {};
        for (const section of ['prompts', 'skills', 'routing']) {
          try {
            results[section] = await api(flags.regenerate ? 'POST' : 'GET', `${repo}/ai/runtime-copy/${section}`);
          } catch (error) {
            if (!/404|no route|not found/i.test(String(error?.message ?? error))) throw error;
          }
        }
        return out(results, () => {
          for (const [section, r] of Object.entries(results)) console.log(`${section}: ${r.state}${flags.regenerate ? ' (regenerated)' : ''}  ${r.bytes} bytes\n  ${r.path}`);
        });
      }
      if (sub === 'evaluators') {
        const list = await api('GET', `${repo}/ai/evaluators`);
        return out(list, () => {
          if (list.length === 0) return console.log('(no evaluators: ak ai new evaluator --template <key>)');
          for (const e of list) console.log(`${e.id}  ${e.type}  production v${e.production} (latest v${e.latest})${e.archived ? '  archived' : ''}  ${e.name}`);
        });
      }
      if (sub === 'evaluator') {
        const id = rest[1];
        if (!id) usage('usage: ak ai evaluator <id>');
        const e = await api('GET', `${repo}/ai/evaluators/${encodeURIComponent(id)}`);
        return out(e, () => {
          console.log(`${e.name}  ${e.id}  ${e.type}  production v${e.production}${e.archived ? '  archived' : ''}`);
          for (const v of e.versions)
            console.log(
              `  v${v.version}${v.version === e.production ? ' (production)' : ''}  ${v.createdAt.slice(0, 19).replace('T', ' ')} by ${v.createdBy}${v.examples ? `  ${v.examples} examples` : ''}${v.calibration ? `  calibration (${v.calibration.method}, ${v.calibration.verdict}, job ${v.calibration.jobId})` : ''}${v.message ? `  ${v.message}` : ''}\n    ${v.path}${v.codePath ? `\n    ${v.codePath}` : ''}`,
            );
        });
      }
      if (sub === 'new' && rest[1] === 'evaluator') {
        if (!flags.template) usage('usage: ak ai new evaluator --template <key> [--name <name>]  (keys: ak ai evaluator-templates)');
        const created = await api('POST', `${repo}/ai/evaluators`, { template: flags.template, ...(flags.name ? { name: flags.name } : {}) });
        return out(created, () => console.log(`created evaluator ${created.id} (v1, production)\n  ${created.path}`));
      }
      if (sub === 'evaluator-test') {
        const [id, traceId] = [rest[1], rest[2]];
        if (!id || !traceId) usage('usage: ak ai evaluator-test <evaluatorId> <traceId> [--step <spanId>]');
        const r = await api('POST', `${repo}/ai/evaluators/${encodeURIComponent(id)}/test`, { traceId, ...(flags.step ? { stepId: flags.step } : {}) });
        return out(r, () => {
          console.log(`${r.execution.status}  ${id}@v${r.execution.evaluatorVersion}  ${r.execution.costUsd === null ? '' : `${r.execution.costUsd} US$`}  (a test: nothing is scored; it counts in today's cap)`);
          for (const s of r.scores) console.log(`  would score ${s.name} = ${s.value}${s.comment ? `  — ${s.comment}` : ''}`);
          if (r.execution.error) console.log(`  error ${r.execution.error.code}: ${r.execution.error.message}`);
          if (r.executionTraceId) console.log(`  judge trace: ak ai trace ${r.executionTraceId}`);
        });
      }
      if (sub === 'agreement') {
        if (!flags.config) usage('usage: ak ai agreement --config <criterionId> [--judge <evaluatorId>[@v]] [--with person|agent[:<name>]]');
        const query = new URLSearchParams({ config: flags.config, a: flags.judge ? `eval:${flags.judge}` : 'eval' });
        if (flags.with) query.set('b', flags.with === 'person' ? 'annotation' : flags.with);
        const view = await api('GET', `${repo}/ai/agreement?${query}`);
        return out(view, () => {
          console.log(view.line);
          if (view.itemsNeeded) console.log(`  to refine to ±0,10 you would need about ${view.itemsNeeded} pairs`);
          if (view.onlyA || view.onlyB) console.log(`  ${view.onlyA} only scored by the judge · ${view.onlyB} only by the reference`);
          for (const warning of view.warnings) console.log(`  warning: ${warning}`);
          for (const row of view.disagreements ?? [])
            console.log(`  ${row.traceId ?? row.sessionId}${row.observationId ? `:${row.observationId}` : ''}  judge ${row.a.value} · reference ${row.b.value}${row.b.comment ? ` («${row.b.comment}»)` : ''}${row.traceId ? `  → ak ai trace ${row.traceId}` : ''}`);
          if (view.disagreementsPath) console.log(`  all the disagreements: ${view.disagreementsPath}`);
        });
      }
      if (sub === 'calibration') {
        if (!rest[1]) usage('usage: ak ai calibration <evaluatorId> [--reference person|<agentName>]');
        const view = await api('GET', `${repo}/ai/calibration/${encodeURIComponent(rest[1])}${flags.reference ? `?reference=${encodeURIComponent(flags.reference)}` : ''}`);
        return out(view, () => {
          const who = view.reference.kind === 'person' ? 'the person' : `agent ${view.reference.name}`;
          console.log(`${view.evaluatorId} (v${view.version ?? '?'}) · criterion ${view.configId ?? '-'} · reference: ${who}`);
          console.log(view.set ? `frozen set: ${view.set.datasetId} v${view.set.version} · ${view.set.cases} cases` : 'frozen set: none yet (the person freezes the annotations in the Calibración tab of the evaluator)');
          console.log(`${view.unfrozen} annotations not frozen`);
          if (view.queue) console.log(`calibration queue: ${view.queue.id} · ${view.queue.pending} pending · ${view.queue.completed} completed`);
          if (view.live) console.log(`live: ${view.live.n} pairs · ${view.live.primary.name} ${view.live.primary.value === null ? 'n/a' : view.live.primary.value} ${view.live.primary.label ?? ''} (${view.live.sufficiency})`);
          const last = view.lastMeasure;
          if (last) {
            const m = last.measures[last.measures.length - 1];
            console.log(
              `last measure: ${last.id} (${last.kind}, ${last.status}) · ${last.comparison ? last.comparison.headline : m ? `${m.label}: ${m.summary.primary.name} ${m.summary.primary.value ?? 'n/a'} ${m.summary.primary.label ?? ''} · ${m.summary.n} cases · the judge doubts in ${m.doubting}` : '-'}`,
            );
            if (last.candidate) console.log(`candidate: ${last.candidate.createdVersion ? `v${last.candidate.createdVersion} (not in use: the person puts it in the rules)` : `not created (${last.candidate.notCreatedReason})`}`);
          }
          for (const job of view.jobs.slice(0, 5)) console.log(`job ${job.id} · ${job.kind} · ${job.status}${job.stopReason ? ` (${job.stopReason})` : ''} · ${job.budget.spentUsd.toFixed(4)} of ${job.budget.capUsd} US$ · ${job.createdAt}`);
        });
      }
      if (sub === 'calibrate') {
        const kind = rest[2];
        if (!rest[1] || !['measure', 'compare', 'improve'].includes(kind ?? '')) usage('usage: ak ai calibrate <evaluatorId> measure | compare <versionA> <versionB> | improve [--yes]  (without --yes it only prints the estimate; optimizing is only for the person, in the app)');
        const versions = kind === 'compare' ? [rest[3], rest[4]].filter(Boolean).map((v) => Number(String(v).replace(/^v/i, ''))) : undefined;
        if (kind === 'compare' && (versions.length !== 2 || versions.some((v) => !Number.isInteger(v)))) usage('usage: ak ai calibrate <evaluatorId> compare <versionA> <versionB>');
        const base = `${repo}/ai/calibration/${encodeURIComponent(rest[1])}`;
        const estimate = await api('POST', `${base}/estimate`, { kind, ...(versions ? { versions } : {}) });
        const line = `${kind}: ≈ ${estimate.totalUsd === null ? 'n/a' : `${estimate.totalUsd} US$`} · ${estimate.judgeCalls} judgments · cap ${estimate.capUsd} US$ · ${estimate.cases} cases${estimate.excluded ? ` (${estimate.excluded} left out: they are examples of the version)` : ''}`;
        if (estimate.blocked) return out(estimate, () => console.log(`${line}\nNOT POSSIBLE: ${estimate.blocked}`));
        if (!flags.yes) return out(estimate, () => console.log(`${line}\nnothing was spent; repeat with --yes to run it`));
        const job = await api('POST', `${base}/jobs`, { estimateId: estimate.id });
        let current = job;
        while (current.status === 'running') {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          current = await api('GET', `${repo}/ai/calibration/jobs/${job.id}`);
        }
        return out(current, () => {
          console.log(`job ${current.id} · ${current.status}${current.stopReason ? ` (${current.stopReason})` : ''} · ${current.budget.spentUsd.toFixed(4)} US$ of ${current.budget.capUsd}`);
          for (const m of current.measures) console.log(`  ${m.label}: ${m.summary.primary.name} ${m.summary.primary.value ?? 'n/a'} ${m.summary.primary.label ?? ''} · ${m.summary.n} cases · the judge doubts in ${m.doubting}${m.reused ? ' (reused, not spent)' : ''}`);
          if (current.comparison) console.log(`  ${current.comparison.headline}`);
          if (current.candidate) console.log(`  candidate: ${current.candidate.createdVersion ? `v${current.candidate.createdVersion} created, not in use` : `not created (${current.candidate.notCreatedReason})`}`);
          if (current.note) console.log(`  ${current.note}`);
          if (current.error) console.log(`  error: ${current.error}`);
        });
      }
      if (sub === 'queues') {
        const queues = await api('GET', `${repo}/ai/review/queues`);
        return out(queues, () => {
          if (queues.length === 0) return console.log('(no queues: the person creates them in AI › Revisión, or ak can: POST /repos/:repoId/ai/review/queues)');
          for (const q of queues)
            console.log(`${q.id}  ${q.counts.pending} pending · ${q.counts.completed} completed  criteria: ${q.configIds.join(', ')}${q.blind ? '  blind' : ''}${q.archived ? '  ARCHIVED' : ''}${q.autoFill.length ? `  fills itself (${q.autoFill.length})` : ''}  ${q.path}`);
        });
      }
      if (sub === 'queue') {
        const id = rest[1];
        if (!id) usage('usage: ak ai queue <id> [--status pending|completed] [--limit N]');
        const queue = await api('GET', `${repo}/ai/review/queues/${encodeURIComponent(id)}`);
        const query = new URLSearchParams();
        if (flags.status) query.set('status', flags.status);
        if (flags.limit) query.set('limit', flags.limit);
        const items = await api('GET', `${repo}/ai/review/queues/${encodeURIComponent(id)}/items${query.size ? `?${query}` : ''}`);
        return out({ queue, items }, () => {
          console.log(`${queue.counts.pending} pending · ${queue.counts.completed} completed · criteria: ${queue.configIds.join(', ')}${queue.blind ? ' · blind' : ''}`);
          for (const s of queue.autoFill)
            console.log(
              `fills itself: ${s.criterion.configId ?? s.criterion.name} (${s.sources.join('/')}) ${s.condition.kind === 'low' ? 'low' : `${s.condition.op} ${JSON.stringify(s.condition.value)}`} · ${Math.round(s.sampling * 100)} % · ${queue.counts.addedToday[s.id] ?? 0}/${s.maxPerDay} today${s.enabled ? '' : ' (off)'}`,
            );
          for (const item of items) {
            const o = item.object;
            const what = o.kind === 'session' ? `session ${o.sessionId}` : `${o.kind === 'trace' ? 'trace' : 'step'} ${item.target.name ?? '?'}`;
            const from = item.origin.kind === 'agent' ? `added by agent${item.origin.agentName ? ` ${item.origin.agentName}` : ''}` : item.origin.kind === 'autofill' ? `filled itself (${item.origin.criterion})` : item.origin.kind;
            console.log(`${item.id}  ${what}${item.target.inputPreview ? `  «${item.target.inputPreview.slice(0, 60)}»` : ''}  ${from}  ${item.target.expired ? 'expired' : item.status}${o.kind === 'session' ? '' : `  → ak ai trace ${o.traceId}`}`);
          }
        });
      }
      if (sub === 'queue-add') {
        const id = rest[1];
        const targets = rest.slice(2).map((arg) => {
          const [traceId, observationId] = arg.split(':');
          return observationId ? { traceId, observationId } : { traceId };
        });
        if (!id || targets.length === 0) usage('usage: ak ai queue-add <id> <traceId>[:<spanId>]... [--root]');
        const reply = await api('POST', `${repo}/ai/review/queues/${encodeURIComponent(id)}/items`, { targets, asAppRoot: flags.root === true });
        return out(reply, () => console.log(`added ${reply.added} · already there ${reply.existing}`));
      }
      if (sub === 'notes') {
        const notes = await api('GET', `${repo}/ai/notes?status=${flags.all ? 'all' : 'open'}`);
        return out(notes, () => {
          if (notes.length === 0) return console.log(flags.all ? '(no notes)' : '(no open notes)');
          for (const n of notes) {
            const t = n.target;
            const what = t.kind === 'session' ? `session ${t.sessionId}` : t.kind === 'evaluator' ? `evaluator ${t.evaluatorId}` : `${t.kind === 'trace' ? 'trace' : 'step'} ${n.context.traceName ?? t.traceId}`;
            const who = n.author.kind === 'agent' ? `agent${n.author.name ? ` ${n.author.name}` : ''}` : 'person';
            console.log(`${n.id}  ${n.status}  ${what}  ${who} · ${aiAge(n.createdAt)}${n.traceId && !n.traceExists ? ' · trace expired' : ''}`);
            console.log(`  «${n.text.replace(/\s+/g, ' ').slice(0, 140)}»${n.context.inputPreview ? ` — input: «${n.context.inputPreview.slice(0, 80)}»` : ''}`);
          }
        });
      }
      if (sub === 'note') {
        if (!rest[1]) usage('usage: ak ai note <id>');
        const n = await api('GET', `${repo}/ai/notes/${encodeURIComponent(rest[1])}`);
        return out(n, () => {
          console.log(`${n.id}  ${n.status}  by ${n.author.kind === 'agent' ? `agent${n.author.name ? ` ${n.author.name}` : ''}` : 'the person'} · ${aiAge(n.createdAt)}`);
          console.log(n.text);
          if (n.context.traceName) console.log(`trace: ${n.context.traceName}${n.context.environment ? ` (${n.context.environment})` : ''}`);
          if (n.context.inputPreview) console.log(`input (start): ${n.context.inputPreview}`);
          if (n.context.outputPreview) console.log(`output (start): ${n.context.outputPreview}`);
          if (n.traceId) console.log(n.traceExists ? `the trace is still there: ak ai trace ${n.traceId}` : 'the trace expired (only the frozen start above is left)');
          if (n.resolution) console.log(`resolved by ${n.resolution.by.kind === 'agent' ? `agent${n.resolution.by.name ? ` ${n.resolution.by.name}` : ''}` : 'the person'}: ${n.resolution.text}`);
        });
      }
      if (sub === 'note-add') {
        const [traceId, observationId] = String(rest[1] ?? '').split(':');
        if (!traceId || !rest[2]) usage('usage: ak ai note-add <traceId>[:<spanId>] "text"');
        const n = await api('POST', `${repo}/ai/notes`, { target: observationId ? { traceId, observationId } : { traceId }, text: rest[2] });
        return out(n, () => console.log(`note ${n.id} left`));
      }
      if (sub === 'note-resolve') {
        if (!rest[1] || !rest[2]) usage('usage: ak ai note-resolve <id> "what was done"');
        const n = await api('POST', `${repo}/ai/notes/${encodeURIComponent(rest[1])}/resolve`, { text: rest[2] });
        return out(n, () => console.log(`resolved (${n.resolution.by.kind === 'agent' ? 'agent' : 'person'})`));
      }
      if (sub === 'score') {
        const target = rest[1];
        if ((!target && !flags.session) || !flags.config || flags.value === undefined) usage('usage: ak ai score <traceId>[:<spanId>] --config <criterionId> --value <v> [--comment "why"]  (or --session <id> instead of a trace)');
        const value = typeof flags.value === 'string' && flags.value.trim() !== '' && Number.isFinite(Number(flags.value)) ? Number(flags.value) : flags.value;
        const [traceId, observationId] = flags.session ? [null, null] : String(target).split(':');
        const body = { ...(flags.session ? { sessionId: String(flags.session) } : { traceId, ...(observationId ? { observationId } : {}) }), configId: String(flags.config), value, ...(flags.comment ? { comment: String(flags.comment) } : {}) };
        const reply = await api('POST', `${repo}/ai/scores`, body);
        return out(reply, () => {
          const [result] = reply.results;
          console.log(result?.ok ? `scored (${result.id})` : `not scored: ${result?.error ?? 'unknown error'}`);
        });
      }
      if (sub === 'scores') {
        const query = new URLSearchParams();
        for (const [flag, name] of [
          ['name', 'name'],
          ['source', 'source'],
          ['evaluator', 'evaluator'],
          ['since', 'since'],
          ['limit', 'limit'],
          ['trace', 'traceId'],
          ['below', 'below'],
          ['above', 'above'],
        ])
          if (flags[flag]) query.set(name, flags[flag]);
        const page = await api('GET', `${repo}/ai/scores${query.size ? `?${query}` : ''}`);
        return out(page, () => {
          if (page.rows.length === 0) return console.log('(no scores)');
          for (const s of page.rows)
            console.log(
              `${s.updatedAt.slice(0, 19).replace('T', ' ')}  ${s.name}=${s.stringValue ?? s.value ?? ''}  ${s.source}${s.author?.kind === 'agent' && s.author.name ? ` ${s.author.name}` : ''}${s.evaluation ? ` ${s.evaluation.evaluatorId}@v${s.evaluation.evaluatorVersion}` : ''}  trace ${s.traceId ?? '-'}${s.comment ? `  ${s.comment.slice(0, 80)}` : ''}`,
            );
          if (page.nextCursor) console.log(`(more: --cursor ${page.nextCursor})`);
        });
      }
      if (sub === 'executions') {
        const query = new URLSearchParams();
        if (flags.evaluator) query.set('evaluator', flags.evaluator);
        if (flags.status) query.set('status', flags.status);
        if (flags.limit) query.set('limit', flags.limit);
        const rows = await api('GET', `${repo}/ai/executions${query.size ? `?${query}` : ''}`);
        return out(rows, () => {
          if (rows.length === 0) return console.log('(no executions)');
          for (const e of rows)
            console.log(
              `${e.updatedAt.slice(0, 19).replace('T', ' ')}  ${e.status}${e.delayReason ? `(${e.delayReason})` : ''}  ${e.evaluatorId}@v${e.evaluatorVersion}  ${e.origin}  trace ${e.target.traceId}  ${e.costUsd === null ? '' : `${e.costUsd} US$`}${e.error ? `  ${e.error.code}: ${e.error.message}` : ''}`,
            );
        });
      }
      if (sub === 'rules') {
        const list = await api('GET', `${repo}/ai/rules`);
        return out(list, () => {
          if (list.length === 0) return console.log('(no rules)');
          for (const r of list)
            console.log(
              `${r.id}  ${r.enabled ? 'ON' : 'off'}${r.disabledReason ? ' (changed: review its cost)' : ''}${r.archived ? '  archived' : ''}  ${Math.round(r.sampling * 100)}%  delay ${r.delayMs / 1000}s  ${r.evaluators.map((e) => e.evaluatorId).join(', ')}  today ${r.today.executions} run(s), ${r.today.costUsd} US$  ${r.name}`,
            );
        });
      }
      if (sub === 'datasets') {
        const list = await api('GET', `${repo}/ai/datasets`);
        return out(list, () => {
          if (list.length === 0) return console.log('(no datasets: ak ai new dataset "Name" --system rag)');
          for (const d of list)
            console.log(
              `${d.id}  ${d.system ?? '-'}  v${d.version}  ${d.activeItems} active${d.archivedItems ? ` + ${d.archivedItems} archived` : ''}${d.schema.input || d.schema.expectedOutput ? `  schema (${d.schema.invalidItems} invalid)` : ''}${d.archived ? '  archived' : ''}${d.problem ? `  PROBLEM: ${d.problem}` : ''}  ${d.name}`,
            );
        });
      }
      if (sub === 'dataset') {
        const id = rest[1];
        if (!id) usage('usage: ak ai dataset <id>');
        const d = await api('GET', `${repo}/ai/datasets/${encodeURIComponent(id)}`);
        const latest = d.dataset.version > 0 ? await api('GET', `${repo}/ai/datasets/${encodeURIComponent(id)}/versions/${d.dataset.version}`) : null;
        return out({ ...d, latest }, () => {
          console.log(`${d.dataset.name}  ${d.dataset.id}  ${d.dataset.system ?? '-'}  v${d.dataset.version} · ${d.dataset.activeItems} active  ${d.dataset.path}${d.dataset.problem ? `\n  PROBLEM: ${d.dataset.problem}` : ''}`);
          for (const v of d.versions) console.log(`  v${v.version}  ${v.createdAt.slice(0, 19).replace('T', ' ')} by ${v.actor}  +${v.counts.added} ~${v.counts.updated} -${v.counts.archived}  ${v.message}`);
          if (latest) console.log(`items of v${latest.version} (${latest.activeItems}, hash ${latest.contentHash.slice(0, 8)}…): ${latest.itemsPath}`);
        });
      }
      if (sub === 'new' && rest[1] === 'dataset') {
        const name = rest[2];
        if (!name) usage('usage: ak ai new dataset "Name" [--system rag|prompt|agent|workflow]');
        const created = await api('POST', `${repo}/ai/datasets`, { name, ...(flags.system ? { system: flags.system } : {}) });
        return out(created, () => console.log(`created dataset ${created.id}\n  ${created.path}`));
      }
      if (sub === 'dataset-add') {
        const [id, file] = [rest[1], rest[2]];
        if (!id || !file) usage('usage: ak ai dataset-add <datasetId> <items.jsonl> [--message "text"]');
        const created = await api('POST', `${repo}/ai/datasets/${encodeURIComponent(id)}/versions`, { fromFile: resolve(file), ...(flags.message ? { message: flags.message } : {}) });
        return out(created, () => console.log(`v${created.version}: +${created.counts.added} ~${created.counts.updated} -${created.counts.archived}  ${created.activeItems} active\n  ${created.itemsPath}`));
      }
      if (sub === 'dataset-from-traces') {
        const [id, ...traceIds] = rest.slice(1);
        if (!id || traceIds.length === 0) usage('usage: ak ai dataset-from-traces <datasetId> <traceId>... [--mask all|none] [--as-case [--fixture <name>]]');
        if (flags.fixture && !flags['as-case']) usage('--fixture goes with --as-case');
        const asCase = flags['as-case'] ? { fixture: flags.fixture ?? null } : undefined;
        const created = await api('POST', `${repo}/ai/datasets/${encodeURIComponent(id)}/from-traces`, { traces: traceIds, mask: flags.mask ?? 'all', ...(asCase ? { asCase } : {}) });
        return out(created, () => {
          console.log(`v${created.version}: ${created.added} ${asCase ? 'regression case(s)' : 'added'} from traces  ${created.activeItems} active\n  ${created.itemsPath}`);
          const found = Object.entries(created.findings ?? {}).map(([kind, count]) => `${count} ${kind}`);
          if (found.length > 0) console.log(`personal data found: ${found.join(', ')}${flags.mask === 'none' ? ' (NOT masked)' : ' (masked)'}`);
          for (const item of created.rejected ?? []) console.log(`skipped ${item.traceId}: ${item.reason}`);
        });
      }
      if (sub === 'experiments') {
        const query = new URLSearchParams();
        for (const [flag, name] of [
          ['name', 'name'],
          ['dataset', 'dataset'],
          ['status', 'status'],
          ['limit', 'limit'],
        ])
          if (flags[flag]) query.set(name, flags[flag]);
        const runs = await api('GET', `${repo}/ai/experiments${query.size ? `?${query}` : ''}`);
        return out(runs, () => {
          if (runs.length === 0) return console.log('(no experiment runs: the app launches them with ak.experiment.run in the SDK)');
          for (const r of runs)
            console.log(
              `${r.createdAt.slice(0, 19).replace('T', ' ')}  ${r.id}  ${r.status}${r.stopReason ? `(${r.stopReason})` : ''}  ${r.name} · ${r.runName}  ${r.dataset ? `${r.dataset.id}@v${r.dataset.version}` : 'local data'}  ${r.counts.reported}/${r.counts.expected} items${r.counts.taskErrors ? `, ${r.counts.taskErrors} errors` : ''}  ${r.spend.taskUsd ?? '-'} US$ of ${r.budget.capUsd}`,
            );
        });
      }
      if (sub === 'experiment') {
        const id = rest[1];
        if (!id) usage('usage: ak ai experiment <runId>');
        const detail = await api('GET', `${repo}/ai/experiments/${encodeURIComponent(id)}`);
        return out(detail, () => {
          const r = detail.run;
          console.log(
            `${r.name} · ${r.runName}  ${r.id}  ${r.status}${r.stopReason ? ` (${r.stopReason})` : ''}\n  ${r.dataset ? `dataset ${r.dataset.id}@v${r.dataset.version}` : 'local data'} · ${r.repetitions} repetition(s) · ${r.counts.reported}/${r.counts.expected} items · ${r.counts.taskErrors} task errors · ${r.counts.traceMissing} traces missing\n  spend ${r.spend.taskUsd ?? '-'} US$ of ${r.budget.capUsd} US$ (${r.spend.cachedTaskCalls} calls from the cache)\n  items: ${detail.itemsPath}  (one JSON line per item and repetition; the last one wins)`,
          );
        });
      }
      if (sub === 'compare') {
        const [base, candidate] = [rest[1], rest[2]];
        if (!base || !candidate) usage('usage: ak ai compare <baselineRunId|approved:<baselineId>> <candidateRunId> [--decide-by mean|passAll|passAny]');
        const decideBy = flags['decide-by'];
        if (decideBy !== undefined && !['mean', 'passAll', 'passAny'].includes(decideBy)) usage('--decide-by is mean (default), passAll (pass^k: regression) or passAny (pass@k: capability)');
        const view = await api('GET', `${repo}/ai/experiments/compare?${new URLSearchParams({ baseline: base, candidate, ...(decideBy && { decideBy }) })}`);
        return out(view, () => {
          const f = (value) => (value === null || value === undefined ? '-' : String(Math.round(value * 100) / 100).replace('.', ','));
          const line = (c) =>
            `${c.name} ${f(c.baseline.mean)} → ${f(c.candidate.mean)}${c.delta === null ? '' : ` · ${c.delta >= 0 ? '+' : '−'}${f(Math.abs(c.delta))}${c.ci95 ? ` (${f(c.ci95[0])} a ${f(c.ci95[1])})` : ''}`} · ${CRITERION_VERDICT[c.verdict]} · ↗ ${c.movement.better} ↘ ${c.movement.worse}${c.reason && c.verdict !== 'better' && c.verdict !== 'worse' ? `\n    ${c.reason}` : ''}`;
          // pass^k y pass@k de un criterio BOOLEAN con repeticiones: «pass^3 0,93 → 0,67 (−0,27, IC −0,52 a −0,01) empeora · pass@3 …». Con --decide-by, la que decide lleva « · decide».
          const f2 = (value) => (value === null || value === undefined ? '-' : value.toFixed(2).replace('.', ','));
          const sgn = (value) => `${value >= 0 ? '+' : '−'}${f2(Math.abs(value))}`;
          const passKWord = (d) => (d.verdict === 'insufficient' ? `insuficiente: ${d.paired} casos (hacen falta 10)` : d.verdict === 'no-clear-change' ? 'sin diferencia clara' : CRITERION_VERDICT[d.verdict]);
          const passKPart = (p, kind) => {
            const d = kind === 'all' ? p.deltaAll : p.deltaAny;
            const rates = p[kind];
            const name = kind === 'all' ? `pass^${p.k}` : `pass@${p.k}`;
            const decides = decideBy === (kind === 'all' ? 'passAll' : 'passAny');
            if (p.verdict === 'not-comparable') return `${name} ${p.reason}`;
            return `${name} ${f2(rates.baseline.rate)} → ${f2(rates.candidate.rate)}${d.delta === null ? '' : ` (${sgn(d.delta)}${d.ci95 ? `, IC ${sgn(d.ci95[0])} a ${sgn(d.ci95[1])}` : ''})`} ${passKWord(d)}${decides ? ' · decide' : ''}`;
          };
          for (const c of [...view.criteria, view.taskSuccess, view.latency, view.cost]) {
            console.log(line(c));
            if (c.passK) console.log(`    ${passKPart(c.passK, 'all')} · ${passKPart(c.passK, 'any')}${c.passK.missing > 0 ? ` · ${c.passK.missing} out: the judge failed in a repetition` : ''}`);
          }
          console.log(`${view.headline}\n  ${view.items.common} comparable, ${view.items.changed} changed case, ${view.items.onlyBaseline} only in the baseline, ${view.items.onlyCandidate} only in the candidate\n  rows: ${view.rowsPath}`);
        });
      }
      if (sub === 'gate') {
        const [specId, planId] = rest[1] === 'set' || rest[1] === 'run' ? [rest[2], rest[3]] : [rest[1], rest[2]];
        const mode = rest[1] === 'set' ? 'set' : rest[1] === 'run' ? 'run' : 'show';
        if (!specId || !planId)
          usage(
            'usage: ak ai synthetic <dataset> --from "<glob>"  |  ak ai synthetic-status <id>  |  ak ai gate <spec> <plan>  |  ak ai gate set <spec> <plan> --dataset <id> --baseline <id> --command "<one line>" [--repetitions 3]  |  ak ai gate run <spec> <plan> [--fase <fase>] [--strict]',
          );
        const route = `${repo}/ai/gates/${enc(specId)}/${enc(planId)}`;
        const verdictLine = (verdict, planTitle) => `Gate of "${planTitle}": ${GATE_VERDICT[verdict.verdict]} — ${verdict.headline}${verdict.verdict === 'regression' ? '. The fase will carry a warning; nothing is blocked' : ''}`;
        if (mode === 'set') {
          if (!flags.dataset || !flags.baseline || !flags.command) usage('usage: ak ai gate set <spec> <plan> --dataset <id> --baseline <id> --command "<one line>" [--repetitions 3]');
          const gate = await api('PUT', route, { datasetId: flags.dataset, baselineId: flags.baseline, command: flags.command, ...(flags.repetitions && { repetitions: Number(flags.repetitions) }) });
          return out(gate, () => console.log(`gate set for ${specId}/${planId}: dataset ${gate.datasetId}, baseline ${gate.baselineId}, ${gate.repetitions} repetition(s)\n  command: ${gate.command}\n  file: ${gate.path}`));
        }
        if (mode === 'show') {
          const status = await api('GET', `${route}/status`);
          return out(status, () => {
            const g = status.gate;
            console.log(
              `gate of ${specId}/${planId}: dataset ${g.datasetId}, baseline ${g.baselineId}${status.baseline ? ` ("${status.baseline.name}", approved ${status.baseline.approvedAt.slice(0, 10)})` : ' (MISSING: approve a run as the baseline)'}, ${g.repetitions} repetition(s)\n  command: ${g.command}\n  file: ${g.path}`,
            );
            if (status.latest.length === 0) console.log('  (no verdict yet: ak ai gate run …)');
            for (const entry of status.latest) console.log(`  ${entry.verdict.fase ? `fase ${entry.verdict.fase.faseId}` : 'plan'}: ${entry.verdict.verdict} — ${entry.verdict.headline}  (run ${entry.runId})`);
          });
        }
        // run: lanza el comando de la puerta en la raíz del árbol de trabajo desde el que se llama (sube hasta el directorio con `.git`, archivo o carpeta, sin ejecutar git).
        const status = await api('GET', `${route}/status`);
        const gateId = `${specId}--${planId}`;
        let cwd = process.cwd();
        for (let dir = cwd; ; dir = dirname(dir)) {
          if (existsSync(join(dir, '.git'))) {
            cwd = dir;
            break;
          }
          if (dirname(dir) === dir) break;
        }
        const faseId = flags.fase ?? null;
        const context = { gate: gateId, fase: faseId ? { specId, planId, faseId } : null, launchedBy: flags['launched-by'] === 'user' ? 'user' : 'agent', cwd };
        const startedAt = Date.now();
        const exitCode = await new Promise((resolveExit) => {
          const child = spawn(status.gate.command, { shell: true, stdio: 'inherit', cwd, env: { ...process.env, AK_EXPERIMENT_CONTEXT: JSON.stringify(context) } });
          child.on('error', () => resolveExit(1));
          child.on('exit', (code) => resolveExit(code ?? 1));
        });
        // Espera a los runs de esta puerta creados tras el arranque (los jueces pueden terminar después del comando): hasta 15 min.
        const deadline = Date.now() + (Number(process.env.AK_GATE_WAIT_MS) || 15 * 60_000);
        let mine = [];
        for (;;) {
          const runs = await api('GET', `${repo}/ai/experiments?limit=50`);
          mine = runs.filter((run) => run.gate?.gateId === gateId && Date.parse(run.createdAt) >= startedAt - 1000);
          const open = mine.some((run) => ['running', 'evaluating'].includes(run.status) || (run.status === 'completed' && run.gate && !run.gate.verdict));
          if (mine.length > 0 && !open) break;
          if (mine.length === 0 && Date.now() - startedAt > 3000 && exitCode !== undefined) break;
          if (Date.now() > deadline) break;
          if (mine.length > 0 && !json) process.stderr.write(`  waiting for the gate… ${mine.map((run) => `${run.status} ${run.counts.reported}/${run.counts.expected}`).join(', ')}\r`);
          await new Promise((r) => setTimeout(r, Number(process.env.AK_GATE_POLL_MS) || 1000));
        }
        const planTitle = (await api('GET', `/repos/${encodeURIComponent(repoId)}/specs/${enc(specId)}/plans/${enc(planId)}`).catch(() => null))?.title ?? planId;
        const latest = (await api('GET', `${route}/status`)).latest.filter((entry) => mine.some((run) => run.id === entry.runId)).at(-1) ?? null;
        const result = { exitCode, runs: mine.map((run) => run.id), verdict: latest?.verdict ?? null };
        return out(result, () => {
          if (mine.length === 0) console.log(`The command finished${exitCode ? ` with code ${exitCode}` : ''} without launching an experiment with this gate: does it use experimentContextFromEnv(process.env)?`);
          else if (!latest) console.log(`The experiment of the gate of "${planTitle}" ended without a verdict (${mine.map((run) => `${run.status}${run.stopReason ? ` (${run.stopReason})` : ''}`).join(', ')}).`);
          else console.log(verdictLine(latest.verdict, planTitle));
          if (flags.strict && latest?.verdict.verdict === 'regression') process.exitCode = 1;
        });
      }
      if (sub === 'synthetic') {
        const datasetId = rest[1];
        if (!datasetId || !flags.from) usage('usage: ak ai synthetic <datasetId> --from "<glob>" [--size 20]');
        const size = flags.size ? Number(flags.size) : 20;
        const generation = await api('POST', `${repo}/ai/synthetic`, { sources: [flags.from], size, datasetId });
        return out(generation, () =>
          console.log(
            `generation ${generation.id} started: ${size} cases from ${generation.counts.files} file(s) / ${generation.counts.chunks} fragment(s), model ${generation.model.provider}/${generation.model.model}, estimate ${generation.estimate.usd ?? 'unknown'} US$ of a ${generation.budgetUsd} US$ cap\n  follow it: ak ai synthetic-status ${generation.id}   (the candidates wait for the person in the app: Datasets › ${datasetId})`,
          ),
        );
      }
      if (sub === 'synthetic-status') {
        if (!rest[1]) usage('usage: ak ai synthetic-status <generationId>');
        const generation = await api('GET', `${repo}/ai/synthetic/${encodeURIComponent(rest[1])}`);
        return out(generation, () =>
          console.log(
            `${generation.id}  ${generation.status}${generation.stopReason ? ` (${generation.stopReason})` : ''}  step ${generation.step}  cases ${generation.counts.cases}/${generation.counts.scenarios} · ${generation.counts.unfaithful} unfaithful · ${generation.counts.duplicates} duplicate\n  spend ${(generation.spend.ownUsd + generation.spend.criticUsd).toFixed(4)} US$ of ${generation.budgetUsd} US$\n  candidates: ${generation.candidatesPath}  (one JSON line per case; the person approves them in the app)`,
          ),
        );
      }
      if (sub === 'baselines') {
        const list = await api('GET', `${repo}/ai/baselines`);
        return out(list, () => {
          if (list.length === 0) return console.log('(no approved baselines: the person approves a finished run in the app)');
          for (const b of list) console.log(`${b.id}  ${b.experimentName} · ${b.runName}  ${b.dataset ? `${b.dataset.id}@v${b.dataset.version}` : 'local data'}  ${b.items} items  criteria: ${b.criteria.join(', ')}  approved ${b.approvedAt.slice(0, 10)}\n  ${b.path}`);
        });
      }
      if (sub === 'models') {
        const providers = await api('GET', '/ai/models');
        return out(providers, () => {
          if (providers.length === 0) return console.log('(no model connections: the person adds them in the app, Settings › Modelos de IA)');
          for (const p of providers) {
            const priced = p.models.filter((m) => m.priced).map((m) => m.id);
            console.log(`${p.provider}  ${p.status}  key from ${p.source}  priced models: ${priced.join(', ') || 'none'}${p.suggestedJudgeModel ? `  (suggested judge: ${p.suggestedJudgeModel})` : ''}`);
          }
        });
      }
      if (sub === 'trace') {
        const traceId = rest[1];
        if (!traceId) usage('usage: ak ai trace <traceId>');
        const detail = await api('GET', `${repo}/ai/traces/${encodeURIComponent(traceId)}`);
        return out(detail, () => {
          const t = detail.trace;
          console.log(`${t.name}  ${t.traceId}  ${aiDuration(t.latencyMs)} · ${t.tokensIn}→${t.tokensOut} tok · ${aiCost(t)}${t.userId ? ` · user ${t.userId}` : ''}${t.sessionId ? ` · session ${t.sessionId}` : ''}`);
          const steps = detail.observations;
          const ids = new Set(steps.map((step) => step.spanId));
          // Todos los pasos de una traza de un mismo día comparten archivo: la ruta va una vez, y cada paso dice su línea.
          const shared = new Set(steps.map((step) => step.ioPath)).size === 1 ? steps[0]?.ioPath : null;
          if (shared) console.log(`io: ${shared}  (one JSONL line per spanId: { spanId, input, output, metadata })`);
          const scores = detail.scores ?? [];
          for (const score of scores.filter((item) => !item.observationId)) console.log(`  score ${aiScore(score)}`);
          const walk = (step, depth) => {
            const tokens = step.tokensIn || step.tokensOut ? `  ${step.tokensIn}→${step.tokensOut} tok` : '';
            const model = step.model ? `  ${step.model}` : '';
            const cost = typeof step.cost === 'number' ? `  ${step.cost} US$` : step.tokensIn || step.tokensOut ? '  (no price)' : '';
            const level = step.level === 'DEFAULT' ? '' : `  ${step.level}${step.statusMessage ? `: ${step.statusMessage}` : ''}`;
            const orphan = step.parentSpanId && !ids.has(step.parentSpanId) ? '  (parent not received)' : '';
            console.log(`${'  '.repeat(depth)}${step.type} ${step.name}  ${aiDuration(step.latencyMs)}${model}${tokens}${cost}${level}${orphan}`);
            console.log(`${'  '.repeat(depth)}  ${shared ? '' : `io: ${step.ioPath} `}spanId ${step.spanId}`);
            if (step.prompt) console.log(`${'  '.repeat(depth)}  prompt ${step.prompt.name}@${step.prompt.version}${step.prompt.source ? ` (${step.prompt.source})` : ''}`);
            const skills = step.skills ?? { offered: [], loaded: [] };
            if (skills.offered.length || skills.loaded.length) {
              const ref = (item) => `${item.name}${item.version === null ? '' : `@${item.version}`}${item.file ? ` (${item.file})` : ''}`;
              console.log(`${'  '.repeat(depth)}  skills: ${skills.offered.length ? `offered ${skills.offered.map(ref).join(', ')}` : ''}${skills.offered.length && skills.loaded.length ? ' · ' : ''}${skills.loaded.length ? `loaded ${skills.loaded.map(ref).join(', ')}` : ''}`);
            }
            for (const score of scores.filter((item) => item.observationId === step.spanId)) console.log(`${'  '.repeat(depth)}  score ${aiScore(score)}`);
            for (const child of steps.filter((other) => other.parentSpanId === step.spanId)) walk(child, depth + 1);
          };
          for (const root of steps.filter((step) => !step.parentSpanId || !ids.has(step.parentSpanId))) walk(root, 1);
        });
      }
      return usage(
        'usage: ak ai prompt-experiment <name> --versions 1,2 --dataset <id> --evaluators a,b  |  ak ai prompt-metrics <name>  |  ak ai product-skill-usage <name>  |  ak ai product-skills  |  ak ai product-skill <name>  |  ak ai new product-skill <name> <folder>  |  ak ai product-skill-version <name> <folder>  |  ak ai product-skill-label <name> <label> <version>  |  ak ai prompts  |  ak ai prompt <name>  |  ak ai new prompt <name> --file <draft.json>  |  ak ai prompt-version <name> --file <draft.json>  |  ak ai prompt-label <name> <label> <version>  |  ak ai routes  |  ak ai route <task>  |  ak ai route adopt|propose|withdraw|gate|check|live <task>  |  ak ai runtime-copy [--regenerate]  |  ak ai traces [--name n] [--user u] [--session s] [--level L] [--since 1h] [--limit N] [--cursor c]  |  ak ai trace <traceId>  |  ak ai metrics [--view v] [--by d] [--measure m:agg] [--since 24h]  |  ak ai session <sessionId>  |  ak ai alerts  |  ak ai calibration <evaluatorId>  |  ak ai calibrate <evaluatorId> measure|compare|improve  |  ak ai agreement --config <id>  |  ak ai notes  |  ak ai note <id>  |  ak ai queues  |  ak ai queue <id>  |  ak ai queue-add <id> <traceId>...  |  ak ai score <traceId>[:<spanId>] --config <id> --value <v>  |  ak ai models  |  ak ai evaluator-templates  |  ak ai evaluators  |  ak ai evaluator <id>  |  ak ai new evaluator --template <key>  |  ak ai datasets  |  ak ai dataset <id>  |  ak ai new dataset "Name"  |  ak ai dataset-add <id> <items.jsonl>  |  ak ai dataset-from-traces <id> <traceId>...  |  ak ai experiments  |  ak ai experiment <runId>  |  ak ai compare <base> <candidate>  |  ak ai baselines  |  ak ai gate <spec> <plan>  |  ak ai gate set <spec> <plan> --dataset <id> --baseline <id> --command "<…>"  |  ak ai gate run <spec> <plan> [--fase <fase>] [--strict]',
      );
    }
    case 'events': {
      const query = new URLSearchParams();
      if (flags.limit) query.set('limit', flags.limit);
      if (flags.since) query.set('since', flags.since);
      const events = await api('GET', `${repo}/events${query.toString() ? `?${query}` : ''}`);
      return out(events, () => {
        for (const e of events) console.log(`${e.at}  ${e.actor.padEnd(5)} ${e.type.padEnd(13)} ${[e.specId, e.requirementId, e.planId, e.faseId].filter(Boolean).join('/')}${e.from || e.to ? `  ${e.from ?? ''} -> ${e.to ?? ''}` : ''}${e.detail ? `  ${e.detail}` : ''}`);
        if (events.length === 0) console.log('(no events)');
      });
    }
    default:
      return usage(`unknown command "${command}". Try: ak help`);
  }
}

main(process.argv.slice(2)).catch((error) => {
  if (error instanceof UsageError) {
    console.error(error.message);
    process.exit(2);
  }
  if (error instanceof ApiError) {
    console.error(error.status ? `error: ${error.message} (HTTP ${error.status})` : `error: ${error.message}`);
    process.exit(1);
  }
  console.error(`error: ${error?.cause?.code === 'ECONNREFUSED' ? `Agent Kanban is not running on ${BASE}. Open the app (or set AGENT_KANBAN_PORT to its port).` : (error?.message ?? error)}`);
  process.exit(1);
});
