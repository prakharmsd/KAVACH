import { expect, it } from "vitest";
import { parseBunLockb } from "../src/core/bun-lockb";
import { dependencyFileContentType } from "../src/core/folder-scan";

function fixture() {
  const header = Buffer.from("#!/usr/bin/env bun\nbun-lockfile-format-v0\n");
  const count = 2;
  const start = header.length + 4 + 32 + 6 * 8;
  const end = start + count * 252;
  const stringsStart = end + 6 * 16;
  const url = Buffer.from("https://registry.npmjs.org/demo/-/demo-1.2.3.tgz");
  const file = Buffer.alloc(stringsStart + url.length);
  header.copy(file);
  file.writeUInt32LE(2, header.length);
  [file.length, count, 8, 8, start, end].forEach((value, i) =>
    file.writeBigUInt64LE(BigInt(value), header.length + 36 + i * 8));
  file.write("demo", start + 8);
  const resolution = start + count * 16 + 64;
  file[resolution] = 2;
  file.writeUInt32LE(url.length + 2 ** 31, resolution + 12);
  [1, 2, 3].forEach((value, i) => file.writeUInt32LE(value, resolution + 16 + 4 * i));
  for (let i = 0; i < 6; i++) {
    const range = end + i * 16;
    file.writeBigUInt64LE(BigInt(range + 16), range);
    file.writeBigUInt64LE(BigInt(i === 5 ? file.length : range + 16), range + 8);
  }
  url.copy(file, stringsStart);
  return file;
}

it("reads an exact npm coordinate from the binary package table", () => {
  expect(dependencyFileContentType("bun.lockb")).toBe("application/octet-stream");
  expect(parseBunLockb(fixture(), 10)).toMatchObject({
    packages: [{ name: "demo", version: "1.2.3" }], unsupportedSources: false,
  });
});

it("rejects truncated tables and enforces the package limit", () => {
  expect(() => parseBunLockb(fixture().subarray(0, -1), 10)).toThrow();
  expect(() => parseBunLockb(fixture(), 0)).toThrow(/package limit/);
});
