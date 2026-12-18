import semver from "semver";
import type { NpmLockedPackage } from "./npm-lock.ts";

const header = Buffer.from("#!/usr/bin/env bun\nbun-lockfile-format-v0\n");
const nameColumnWidth = 8;
const nameHashColumnWidth = 8;
const resolutionColumnWidth = 64;
const packageRowWidth = 252;
const tableCount = 6;
const rangeWidth = 16;

/** Reads only package names and npm resolutions from Bun's binary format 2. */
export function parseBunLockb(input: Uint8Array, limit: number) {
  const data = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  const metadata = header.length + 4 + 32;
  if (data.length < metadata + 48 || !data.subarray(0, header.length).equals(header) ||
    data.readUInt32LE(header.length) !== 2) throw new Error("Expected Bun binary lockfile format 2");
  const [end, count, alignment, fields, start, packageEnd] = Array.from({ length: 6 },
    (_, i) => Number(data.readBigUInt64LE(metadata + i * 8)));
  if (count > limit + 1) throw new Error("bun.lockb exceeds the package limit");
  if (end > data.length || count < 1 || alignment !== 8 || fields !== 8 ||
    start < metadata + 48 || start + count * packageRowWidth > packageEnd ||
    packageEnd + tableCount * rangeWidth > end) throw new Error("Invalid bun.lockb package table");

  // Each range descriptor precedes its table. The sixth table holds string bytes.
  let cursor = packageEnd;
  let stringsStart = 0;
  let stringsEnd = 0;
  for (let index = 0; index < tableCount; index++) {
    if (cursor + rangeWidth > end) throw new Error("Invalid bun.lockb table descriptor");
    stringsStart = Number(data.readBigUInt64LE(cursor));
    stringsEnd = Number(data.readBigUInt64LE(cursor + 8));
    if (stringsStart < cursor + rangeWidth || stringsStart > stringsEnd || stringsEnd > end) {
      throw new Error("Invalid bun.lockb table range");
    }
    cursor = stringsEnd;
  }

  function readString(offset: number): string {
    const inline = data.subarray(offset, offset + 8);
    if (!(inline[7] & 0x80)) {
      const terminator = inline.indexOf(0);
      return inline.subarray(0, terminator < 0 ? 8 : terminator).toString("utf8");
    }
    const start = stringsStart + data.readUInt32LE(offset);
    const length = data.readUInt32LE(offset + 4) & 0x7fffffff;
    if (length > 4096 || start + length > stringsEnd) throw new Error("Invalid bun.lockb string reference");
    return data.toString("utf8", start, start + length);
  }

  const packages = new Map<string, NpmLockedPackage>();
  let unsupportedSources = false;
  const resolutions = start + count * (nameColumnWidth + nameHashColumnWidth);
  for (let index = 1; index < count; index++) {
    const offset = resolutions + index * resolutionColumnWidth;
    if (data[offset] === 72) continue; // Bun workspace records are local projects.
    if (data[offset] !== 2) {
      unsupportedSources = true;
      continue;
    }
    const name = readString(start + index * nameColumnWidth);
    const url = readString(offset + 8);
    const pre = readString(offset + 32);
    const build = readString(offset + 48);
    const version = [16, 20, 24].map(field => data.readUInt32LE(offset + field)).join(".") +
      (pre ? "-" + pre : "") + (build ? "+" + build : "");
    const basename = name.slice(name.lastIndexOf("/") + 1);
    const publicUrl = `https://registry.npmjs.org/${name}/-/${basename}-${version}.tgz`;
    if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i.test(name) ||
      semver.valid(version) !== version || url !== publicUrl) {
      unsupportedSources = true;
      continue;
    }
    packages.set(`${name}@${version}`, { name, version, path: `packages/${index}` });
  }
  return { packages: [...packages.values()], unsupportedSources };
}
