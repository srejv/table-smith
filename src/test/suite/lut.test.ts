import * as assert from "assert";
import { generateValues, parseDirectiveLine, renderInitializer, rewriteDocument } from "../../lut";

suite("lut", () => {
  test("parses a directive with defaults", () => {
    const directive = parseDirectiveLine("// @lut uint8_t ramp[4]; i * 2");
    assert.ok(directive);
    assert.strictEqual(directive?.type, "uint8_t");
    assert.strictEqual(directive?.name, "ramp");
    assert.strictEqual(directive?.size, 4);
    assert.strictEqual(directive?.expression, "i * 2");
    assert.deepStrictEqual(directive?.iterator, { start: 0, step: 1 });
  });

  test("parses a directive without the marker", () => {
    const directive = parseDirectiveLine("// uint8_t ramp[4]; i * 2");
    assert.ok(directive);
    assert.strictEqual(directive?.name, "ramp");
  });

  test("parses an untyped directive for script languages", () => {
    const directive = parseDirectiveLine("# @lut ramp[4]; i * 2");
    assert.ok(directive);
    assert.strictEqual(directive?.type, undefined);
    assert.strictEqual(directive?.name, "ramp");
  });

  test("parses cast type and iterator options", () => {
    const directive = parseDirectiveLine("// @lut int16_t wave[4]; i / 2; q15_t; start=-1, step=0.5");
    assert.ok(directive);
    assert.strictEqual(directive?.castType, "q15_t");
    assert.deepStrictEqual(directive?.iterator, { start: -1, step: 0.5 });
  });

  test("generates values from explicit iterator configuration", () => {
    const directive = parseDirectiveLine("// @lut float phase[4]; i; start=0, step=0.25")!;
    assert.deepStrictEqual(generateValues(directive), [0, 0.25, 0.5, 0.75]);
  });

  test("supports Math-style function expressions", () => {
    const directive = parseDirectiveLine("// @lut float wave[3]; Math.sin(i)")!;
    const values = generateValues(directive);
    assert.strictEqual(values.length, 3);
    assert.ok(Math.abs(values[1] - Math.sin(1)) < 1e-12);
  });

  test("renders an initializer block", () => {
    const directive = parseDirectiveLine("    // @lut uint8_t ramp[4]; i * 2")!;
    assert.strictEqual(
      renderInitializer(directive),
      [
        "    uint8_t ramp[4] = {",
        "        0, 2, 4, 6",
        "    };",
      ].join("\n"),
    );
  });

  test("renders C++ initializers with a configurable prefix", () => {
    const directive = parseDirectiveLine("// @lut uint8_t ramp[4]; i * 2")!;
    assert.strictEqual(
      renderInitializer(directive, { languageId: "cpp", cppDeclarationPrefix: "constexpr" }),
      [
        "constexpr uint8_t ramp[4] = {",
        "    0, 2, 4, 6",
        "};",
      ].join("\n"),
    );
  });

  test("renders TypeScript arrays", () => {
    const directive = parseDirectiveLine("// @lut number values[3]; i + 1")!;
    assert.strictEqual(
      renderInitializer(directive, { languageId: "typescript" }),
      [
        "const values: number[] = [",
        "    1, 2, 3",
        "];",
      ].join("\n"),
    );
  });

  test("renders Python lists", () => {
    const directive = parseDirectiveLine("# @lut values[3]; i + 1")!;
    assert.strictEqual(
      renderInitializer(directive, { languageId: "python" }),
      [
        "values = [",
        "    1, 2, 3",
        "]",
      ].join("\n"),
    );
  });

  test("inserts a generated table when none exists", () => {
    const input = [
      "// @lut uint8_t ramp[4]; i * 3",
      "",
      "void init(void) {}",
    ].join("\n");

    const result = rewriteDocument(input);
    assert.strictEqual(
      result.text,
      [
        "// @lut uint8_t ramp[4]; i * 3",
        "uint8_t ramp[4] = {",
        "    0, 3, 6, 9",
        "};",
        "",
        "void init(void) {}",
      ].join("\n"),
    );
    assert.strictEqual(result.updated, 1);
  });

  test("replaces an existing initializer", () => {
    const input = [
      "// @lut uint8_t ramp[4]; i * 5",
      "uint8_t ramp[4] = {",
      "    1, 2, 3, 4",
      "};",
    ].join("\n");

    const result = rewriteDocument(input);
    assert.strictEqual(
      result.text,
      [
        "// @lut uint8_t ramp[4]; i * 5",
        "uint8_t ramp[4] = {",
        "    0, 5, 10, 15",
        "};",
      ].join("\n"),
    );
  });

  test("replaces an existing declaration without an initializer", () => {
    const input = [
      "// @lut uint8_t ramp[4]; i * 5",
      "uint8_t ramp[4];",
    ].join("\n");

    const result = rewriteDocument(input);
    assert.strictEqual(
      result.text,
      [
        "// @lut uint8_t ramp[4]; i * 5",
        "uint8_t ramp[4] = {",
        "    0, 5, 10, 15",
        "};",
      ].join("\n"),
    );
  });

  test("preserves CRLF line endings", () => {
    const input = "// @lut uint8_t ramp[2]; i * 2\r\nuint8_t ramp[2];\r\n";
    const result = rewriteDocument(input);
    assert.ok(result.text.includes("\r\n"));
    assert.strictEqual(result.text, "// @lut uint8_t ramp[2]; i * 2\r\nuint8_t ramp[2] = {\r\n    0, 2\r\n};\r\n");
  });

  test("supports inclusive end iterators", () => {
    const directive = parseDirectiveLine("// @lut uint8_t ramp[4]; i; start=1, step=2, end=7")!;
    assert.deepStrictEqual(generateValues(directive), [1, 3, 5, 7]);
  });

  test("throws on invalid iterator counts", () => {
    assert.throws(
      () => parseDirectiveLine("// @lut uint8_t ramp[4]; i; start=0, step=2, end=10"),
      /exactly SIZE values/,
    );
  });

  test("throws when expression does not return a finite number", () => {
    const directive = parseDirectiveLine("// @lut uint8_t ramp[4]; Infinity")!;
    assert.throws(() => generateValues(directive), /finite number/);
  });

  test("rewrites Rust tables", () => {
    const input = [
      "// @lut u8 ramp[4]; i * 2",
      "const ramp: [u8; 4] = [",
      "    0, 0, 0, 0",
      "];",
    ].join("\n");

    const result = rewriteDocument(input, { languageId: "rust" });
    assert.strictEqual(
      result.text,
      [
        "// @lut u8 ramp[4]; i * 2",
        "const ramp: [u8; 4] = [",
        "    0, 2, 4, 6",
        "];",
      ].join("\n"),
    );
  });

  test("rewrites Python tables", () => {
    const input = [
      "# @lut ramp[4]; i * 2",
      "ramp = [",
      "    0, 0, 0, 0",
      "]",
    ].join("\n");

    const result = rewriteDocument(input, { languageId: "python" });
    assert.strictEqual(
      result.text,
      [
        "# @lut ramp[4]; i * 2",
        "ramp = [",
        "    0, 2, 4, 6",
        "]",
      ].join("\n"),
    );
  });

  test("requires a type for C++ output", () => {
    const directive = parseDirectiveLine("// @lut ramp[4]; i * 2")!;
    assert.throws(() => renderInitializer(directive, { languageId: "cpp" }), /requires a type/);
  });

  test("rejects cast types for Python output", () => {
    const directive = parseDirectiveLine("# @lut values[2]; i; u8")!;
    assert.throws(() => renderInitializer(directive, { languageId: "python" }), /does not support cast types/);
  });

  test("does not allow arbitrary JavaScript execution", () => {
    const directive = parseDirectiveLine("// @lut uint8_t ramp[1]; process.exit(1)")!;
    assert.throws(() => generateValues(directive));
  });
});