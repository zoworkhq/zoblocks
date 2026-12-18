/**
 * Generated artifacts must be independent of checkout line endings.
 *
 * Windows Git checkouts can contain CRLF while committed files use LF.
 * Neither source embedding nor generated-output checks should report
 * drift solely because of that difference.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Emitter, normalizeLineEndings, readNormalizedText } from "../scripts/gen/write";

describe("generated line endings", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "zb-generator-"));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("preserves LF source text", () => {
    expect(normalizeLineEndings("first\nsecond\n")).toBe("first\nsecond\n");
  });

  it("normalizes CRLF source text", () => {
    expect(normalizeLineEndings("first\r\nsecond\r\n")).toBe("first\nsecond\n");
  });

  it("normalizes mixed line endings", () => {
    expect(normalizeLineEndings("first\r\nsecond\nthird\r\n")).toBe("first\nsecond\nthird\n");
  });

  it("preserves escaped line endings inside source strings", () => {
    const source = 'const value = "\\r\\n";\n';

    expect(normalizeLineEndings(source)).toBe(source);
  });

  it("reads source files with normalized line endings", async () => {
    const file = path.join(directory, "source.ts");

    await writeFile(file, "first\r\nsecond\r\n", "utf8");

    expect(await readNormalizedText(file)).toBe("first\nsecond\n");
  });

  it("produces identical embedded JSON for LF and CRLF sources", async () => {
    const lf = path.join(directory, "lf.ts");
    const crlf = path.join(directory, "crlf.ts");

    await writeFile(lf, "first\nsecond\n", "utf8");
    await writeFile(crlf, "first\r\nsecond\r\n", "utf8");

    const lfJson = JSON.stringify({
      content: await readNormalizedText(lf),
    });

    const crlfJson = JSON.stringify({
      content: await readNormalizedText(crlf),
    });

    expect(crlfJson).toBe(lfJson);
  });

  it("accepts equivalent CRLF output in check mode", async () => {
    const file = path.join(directory, "generated.txt");

    await writeFile(file, "first\r\nsecond\r\n", "utf8");

    const emitter = new Emitter(true);

    await emitter.emit(file, "first\nsecond\n");

    expect(emitter.drifted).toHaveLength(0);
    expect(emitter.results[0]?.status).toBe("unchanged");
  });

  it("does not rewrite equivalent CRLF output in write mode", async () => {
    const file = path.join(directory, "generated.txt");
    const original = "first\r\nsecond\r\n";

    await writeFile(file, original, "utf8");

    const emitter = new Emitter(false);

    await emitter.emit(file, "first\nsecond\n");

    expect(emitter.changed).toHaveLength(0);
    expect(await readFile(file, "utf8")).toBe(original);
  });

  it("still detects genuine content changes", async () => {
    const file = path.join(directory, "generated.txt");

    await writeFile(file, "old\r\n", "utf8");

    const emitter = new Emitter(true);

    await emitter.emit(file, "new\n");

    expect(emitter.drifted).toHaveLength(1);
    expect(emitter.results[0]?.status).toBe("stale");
    expect(await readFile(file, "utf8")).toBe("old\r\n");
  });

  it("writes new generated output using LF", async () => {
    const file = path.join(directory, "generated.txt");

    const emitter = new Emitter(false);

    await emitter.emit(file, "first\r\nsecond");

    expect(emitter.results[0]?.status).toBe("written");
    expect(await readFile(file, "utf8")).toBe("first\nsecond\n");
  });

  it("still reports missing generated files", async () => {
    const file = path.join(directory, "missing.txt");

    const emitter = new Emitter(true);

    await emitter.emit(file, "content\n");

    expect(emitter.drifted).toHaveLength(1);
    expect(emitter.results[0]?.status).toBe("missing");
  });
});
