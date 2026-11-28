// A module, a Plug and a Harness in about 25 lines.
// Run it with: node examples/00-hello-module.ts (after `pnpm build`).
import { Harness, bind, defineModule, definePlug, inPort, one, outPort } from "@pinux/harness";

interface Greeter {
  greet(name: string): string;
}
interface Voice {
  say(text: string): string;
}

const GreeterPort = inPort<Greeter>("hello.Greeter"); // what the module offers
const VoicePort = outPort<Voice>("hello.Voice"); // what the module needs

const HelloModule = defineModule({
  name: "hello",
  requires: [one(VoicePort)],
  provides: [GreeterPort],
  setup: (ctx) => ({
    provides: [bind(GreeterPort, { greet: (name) => ctx.plug(VoicePort).say(`Hello, ${name}!`) })],
  }),
});

const loud = definePlug({
  name: "loud",
  provides: [bind(VoicePort, { say: (t) => t.toUpperCase() })],
});

const harness = await Harness.create({ modules: [HelloModule], plugs: [loud] });
console.log(harness.get(GreeterPort).greet("Ada"));
await harness.stop();
