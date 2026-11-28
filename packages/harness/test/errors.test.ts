import { describe, expect, it } from "vitest";
import { HarnessError, PinuxError, isHarnessError } from "../src/errors.js";

describe("HarnessError", () => {
  it("carries a stable code, details and cause, and masks secrets in the message", () => {
    const cause = new Error("root");
    const error = new HarnessError("INVALID_STATE", "bad file, TOKEN=abcdefghijk", {
      cause,
      details: { file: "x" },
    });
    expect(error.code).toBe("INVALID_STATE");
    expect(error.name).toBe("HarnessError");
    expect(error.message).toBe("bad file, TOKEN=[REDACTED]");
    expect(error.cause).toBe(cause);
    expect(error.details).toEqual({ file: "x" });
  });

  it("is recognised by isHarnessError, optionally by code", () => {
    const error = new HarnessError("MISSING_PLUG", "m");
    expect(isHarnessError(error)).toBe(true);
    expect(isHarnessError(error, "MISSING_PLUG")).toBe(true);
    expect(isHarnessError(error, "MODULE_CYCLE")).toBe(false);
    expect(isHarnessError(new Error("x"))).toBe(false);
  });

  it("lets other packages define their own error classes with their own codes", () => {
    class DemoError extends PinuxError<"DEMO_FAILED"> {}
    const error = new DemoError("DEMO_FAILED", "nope");
    expect(error.name).toBe("DemoError");
    expect(error.code).toBe("DEMO_FAILED");
    expect(error).toBeInstanceOf(Error);
    expect(isHarnessError(error)).toBe(false);
  });
});
