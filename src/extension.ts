import * as vscode from "vscode";
import { DEFAULT_CPP_DECLARATION_PREFIX, rewriteDocument } from "./lut";

export const REGENERATE_LUTS_COMMAND = "tablesmith.regenerateLuts";

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerTextEditorCommand(REGENERATE_LUTS_COMMAND, async (editor) => {
      try {
        const sourceText = editor.document.getText();
        const configuration = vscode.workspace.getConfiguration("tablesmith", editor.document.uri);
        const result = rewriteDocument(sourceText, {
          languageId: editor.document.languageId,
          cppDeclarationPrefix: configuration.get("cppDeclarationPrefix", DEFAULT_CPP_DECLARATION_PREFIX),
        });

        if (result.directives === 0) {
          void vscode.window.showInformationMessage("TableSmith found no LUT directives in the active editor.");
          return;
        }

        if (result.text === sourceText) {
          void vscode.window.showInformationMessage("TableSmith found LUT directives, but no changes were needed.");
          return;
        }

        const fullDocumentRange = new vscode.Range(
          editor.document.positionAt(0),
          editor.document.positionAt(sourceText.length),
        );

        const applied = await editor.edit((editBuilder) => {
          editBuilder.replace(fullDocumentRange, result.text);
        });

        if (!applied) {
          throw new Error("Failed to apply regenerated LUT content to the active editor.");
        }

        void vscode.window.showInformationMessage(`TableSmith regenerated ${result.updated} LUT${result.updated === 1 ? "" : "s"}.`);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Unknown TableSmith failure.";
        void vscode.window.showErrorMessage(`TableSmith failed: ${message}`);
      }
    }),
  );
}

export function deactivate(): void {
  // No resources to dispose beyond VS Code subscriptions.
}