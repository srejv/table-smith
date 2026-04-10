import * as assert from "assert";
import * as vscode from "vscode";
import { REGENERATE_LUTS_COMMAND } from "../../extension";

suite("extension command", () => {
  test("regenerates LUTs in the active editor", async () => {
    const document = await vscode.workspace.openTextDocument({
      language: "c",
      content: [
        "// @lut uint8_t ramp[4]; i * 4",
        "uint8_t ramp[4] = {",
        "    0, 0, 0, 0",
        "};",
      ].join("\n"),
    });

    const editor = await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand(REGENERATE_LUTS_COMMAND);

    assert.strictEqual(
      editor.document.getText(),
      [
        "// @lut uint8_t ramp[4]; i * 4",
        "uint8_t ramp[4] = {",
        "    0, 4, 8, 12",
        "};",
      ].join("\n"),
    );
  });

  test("leaves documents without directives unchanged", async () => {
    const document = await vscode.workspace.openTextDocument({
      language: "c",
      content: "uint8_t ramp[4] = { 0, 1, 2, 3 };",
    });

    const editor = await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand(REGENERATE_LUTS_COMMAND);
    assert.strictEqual(editor.document.getText(), "uint8_t ramp[4] = { 0, 1, 2, 3 };");
  });

  test("uses the TableSmith configuration namespace", () => {
    const configuration = vscode.workspace.getConfiguration("tablesmith");
    assert.strictEqual(configuration.get("cppDeclarationPrefix"), "static constexpr");
  });
});