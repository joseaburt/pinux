import { confinementContract } from "@pinux/testkit";
import { createSrtConfinement } from "../src/index.js";

confinementContract("Sandbox Runtime", () => {
  const confinement = createSrtConfinement();
  return Promise.resolve({
    confinement,
    unavailable: createSrtConfinement({
      dependencyCheck: () => ({ errors: ["bubblewrap (bwrap) not installed"] }),
    }),
    dispose: () => confinement.dispose(),
  });
});
