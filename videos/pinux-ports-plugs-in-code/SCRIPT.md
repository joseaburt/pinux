# SCRIPT — pinux-ports-plugs-in-code

**Voice:** ef_dora (Kokoro, local)
**Voice settings:** speed 1.0
**Voice direction:** A patient senior engineer pairing with you. Plain, warm, no hype.

---

## Line 1 — The question (Frame 1)

    Ya sabes que en pinux todo se enchufa. Ahora vamos a verlo con código: qué es un Port, qué es un Plug, y cómo se usan.

## Line 2 — The socket (Frame 2)

    Piensa en la pared de tu casa. El enchufe no sabe qué vas a conectar: solo define una forma. Eso es un Port. Lo que conectas, la lámpara o el cargador, es el Plug. Y la regleta que lo revisa todo antes de dar corriente es el Harness.

## Line 3 — A Port in code (Frame 3)

    En código, un Port es solo un nombre y un tipo. Aquí, una voz que sabe decir un texto. Con outPort dices que tu módulo la necesita desde fuera. Con inPort, lo que tu módulo ofrece.

## Line 4 — A Plug in code (Frame 4)

    Un Plug cumple esa forma. Este se llama loud y su voz devuelve el texto en mayúsculas. Bind une el Port con su implementación.

## Line 5 — A module in code (Frame 5)

    Un módulo es una pieza con trabajo propio. Declara lo que necesita, una voz, y lo que ofrece, un saludo. En setup pide su Plug y construye el saludo con él. Nunca sabe qué voz le tocó.

## Line 6 — The harness (Frame 6)

    El Harness junta módulos y Plugs. Primero lo comprueba todo y después arranca. Pides el saludo, saludas a Ada, y la voz responde en mayúsculas.

## Line 7 — A missing plug (Frame 7)

    Si olvidas el Plug, no arranca nada. El error te dice qué módulo, qué Port y dónde añadirlo. Falla antes de ejecutar, no a mitad.

## Line 8 — Swap the plug (Frame 8)

    Ahora cambia el Plug por otro que habla en minúsculas. El módulo no cambia ni una línea. Esa es toda la idea.

## Line 9 — The same idea inside pinux (Frame 9)

    pinux está hecho así por dentro. Accounts, Agents y Universe son módulos. Claude Code y Codex son Plugs que cumplen los mismos Ports.

## Line 10 — An account (Frame 10)

    Una Account es una de tus suscripciones: una carpeta donde la CLI ya inició sesión. La registras con un proveedor, un nombre y su carpeta. Después lees su uso, la ventana de cinco horas y la de siete días, tal como la guardó la CLI.

## Line 11 — The pool (Frame 11)

    El pool elige con qué cuenta trabajar. Le pides una para Claude Code y te da la que lleva más tiempo sin usarse. Si una cuenta llega a su límite, se lo dices y la aparta hasta que se recupere.

## Line 12 — A session (Frame 12)

    Una Session es una conversación con el agente, y un Turn es un mensaje y su respuesta. Abres la sesión con el proveedor, la carpeta y el modelo. Envías un mensaje y lees la respuesta como eventos, trozo a trozo, mientras se escribe.

## Line 13 — The relay (Frame 13)

    Si a mitad de la conversación la cuenta se agota, recibes un evento de relevo: de qué cuenta a qué cuenta. La conversación sigue en la otra, y tu código no cambia.

## Line 14 — The universe (Frame 14)

    Y el Universe: la carpeta que tu agente puede ver y los dominios a los que puede llamar. Una Zone es otra carpeta con su nivel: oculta, solo lectura, o lectura y escritura. Y Confinement es el Port que hace que el sistema operativo lo cumpla; su Plug encierra el proceso. Al abrir la sesión, das la zona y el dominio. Lo demás queda bloqueado.

## Line 15 — Your own plug (Frame 15)

    ¿Quieres otro proveedor? Escribes tu propio Plug para esos mismos Ports y pasas la misma batería de pruebas que Claude Code y Codex. Si la pasa, es intercambiable.

## Line 16 — Recap (Frame 16)

    Resumen. Un Port es la forma. Un Plug es lo que encaja. Un módulo lo usa. El Harness lo comprueba. Y una Account es tu suscripción. Con eso, ya puedes escribir tu primer módulo.
