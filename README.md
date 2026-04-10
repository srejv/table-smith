# TableSmith

TableSmith is a VS Code extension that generates lookup tables from comment directives and can regenerate them in place whenever the source expression changes.

## Directive syntax

Use a comment immediately above the table you want to generate.

```c
// @lut uint8_t sine[16]; Math.round((Math.sin((i / 15) * Math.PI * 2) * 0.5 + 0.5) * 255)
uint8_t sine[16] = {
    128, 176, 218, 245, 255, 245, 218, 176,
    128, 79, 37, 10, 0, 10, 37, 79
};
```

Supported forms:

```text
// @lut TYPE NAME[SIZE]; EXPRESSION; CAST_TYPE; start=0, step=1, end=63
# @lut NAME[SIZE]; EXPRESSION; start=0, step=1, end=63
```

Notes:

- `@lut` is optional, but recommended to avoid matching unrelated comments.
- `TYPE NAME[SIZE]` is used for typed targets such as C, C++, and Rust.
- `NAME[SIZE]` is used for untyped targets such as JavaScript and Python, and is also valid in TypeScript.
- `EXPRESSION` is evaluated by a built-in safe math parser with `i`, `index`, `size`, `start`, `step`, `end`, `PI`, `E`, `Infinity`, and `NaN` available. `Math.sin(...)`-style calls are also accepted and normalized.
- Supported functions include `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `abs`, `round`, `floor`, `ceil`, `min`, `max`, `pow`, `sqrt`, `log`, `exp`, and `clamp`.
- `CAST_TYPE` is optional. It is supported for C, C++, and Rust outputs.
- `start`, `step`, and `end` are optional iterator controls. Without `end`, `SIZE` values are generated from `start` with `step` increments.
- When `end` is provided, the iterator runs inclusively from `start` to `end`, and the resulting element count must match `SIZE`.

## Supported languages

- `c`: `TYPE name[SIZE] = { ... };`
- `cpp`: `static constexpr TYPE name[SIZE] = { ... };` by default, configurable in settings.
- `rust`: `const name: [TYPE; SIZE] = [ ... ];`
- `javascript`: `const name = [ ... ];`
- `typescript`: `const name: TYPE[] = [ ... ];` when a type is present.
- `python`: `name = [ ... ]`

The extension uses the active editor language to pick the output style.

## Settings

- `tablesmith.cppDeclarationPrefix`: Prefix applied to generated C++ LUTs. The default is `static constexpr`.

## Command

Run `TableSmith: Regenerate LUTs` from the command palette.

The command scans the active editor, regenerates matching LUTs, replaces any existing initializer directly under each directive, and inserts a new initializer when one does not yet exist.

## Development

```bash
npm install
npm test
```

Press `F5` in VS Code to launch an Extension Development Host.

## Marketplace release

Before publishing:

1. Update `publisher`, `repository`, and optional `icon` fields in `package.json`.
2. Create a publisher in the Visual Studio Marketplace.
3. Authenticate `vsce` with a personal access token.
4. Run `npm run package` to produce a `.vsix` file.
5. Run `npm run publish` to publish to the marketplace.

## Known limitations

- Generated output is selected from the active document language rather than per-directive metadata.
- Expressions must evaluate to finite numbers.