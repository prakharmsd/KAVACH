import { describe, expect, it } from "vitest";
import { CargoLockInputError, parseCargoLock } from "../src/core/cargo-lock";

describe("parseCargoLock", () => {
  it("reads exact registry package versions from Cargo.lock v3", () => {
    const lock = `version = 3\n\n[[package]]\nname = "app"\nversion = "0.1.0"\n\n[[package]]\nname = "serde"\nversion = "1.0.203"\nsource = "registry+https://github.com/rust-lang/crates.io-index"\n\n[[package]]\nname = "serde_derive"\nversion = "1.0.203"\nsource = "sparse+https://index.crates.io/"\n`;
    expect(parseCargoLock(lock)).toEqual([
      { ecosystem: "crates.io", name: "serde", version: "1.0.203", path: "Cargo.lock:[[package]]:2" },
      { ecosystem: "crates.io", name: "serde_derive", version: "1.0.203", path: "Cargo.lock:[[package]]:3" },
    ]);
  });

  it("rejects unsupported lock versions, registry sources, and git dependencies", () => {
    expect(() => parseCargoLock('version = 2\n[[package]]\nname = "serde"\nversion = "1.0.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"'))
      .toThrow(/version 3 or 4/);
    expect(() => parseCargoLock('version = 4\n[[package]]\nname = "serde"\nversion = "1.0.0"\nsource = "registry+https://example.invalid/index"'))
      .toThrow(/unsupported Cargo source/);
    expect(() => parseCargoLock('version = 4\n[[package]]\nname = "serde"\nversion = "1.0.0"\nsource = "git+https://example.invalid/serde#abc"'))
      .toThrow(/unsupported Cargo source/);
  });

  it("fails closed for malformed records and enforces input limits", () => {
    expect(() => parseCargoLock('version = 4\n[[package]]\nname = "serde"\nversion = "1.0.0"\nsource = "registry+https://github.com/rust-lang/crates.io-index"', { maxBytes: 5 }))
      .toThrow(CargoLockInputError);
    expect(() => parseCargoLock('version = 4\n[[package]]\nname = "serde"\nsource = "registry+https://github.com/rust-lang/crates.io-index"'))
      .toThrow(/package record.*malformed/);
  });
});
