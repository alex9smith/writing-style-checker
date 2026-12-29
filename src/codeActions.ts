import * as vscode from "vscode";
import { COMPLEX_WORDS } from "./constants";

const DIAGNOSTIC_SOURCE = "writing-style-checker";

/**
 * Matches the replacement suggestions from COMPLEX_WORDS's casing to the
 * casing of the original text. If the original text started with an
 * uppercase letter, capitalize the replacement the same way, so replacing
 * "Utilize" doesn't leave a sentence starting with a lowercase letter.
 */
function matchCase(replacement: string, original: string): string {
  if (original.length > 0 && original[0] === original[0].toUpperCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

/**
 * Offers a quick fix for each "Complex word" diagnostic, replacing the
 * flagged text with one of its suggested alternatives from COMPLEX_WORDS.
 * If a word has more than one suggestion, each is offered as a separate
 * code action so the user can pick.
 */
export class ComplexWordCodeActionProvider implements vscode.CodeActionProvider {
  public static readonly providedCodeActionKinds = [
    vscode.CodeActionKind.QuickFix,
  ];

  provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
    _token: vscode.CancellationToken
  ): vscode.CodeAction[] {
    return context.diagnostics
      .filter(
        (diagnostic) =>
          diagnostic.source === DIAGNOSTIC_SOURCE &&
          typeof diagnostic.code === "string" &&
          diagnostic.code in COMPLEX_WORDS
      )
      .flatMap((diagnostic) => {
        const word = diagnostic.code as string;
        const suggestions = COMPLEX_WORDS[word];
        const originalText = document.getText(diagnostic.range);

        // Diagnostics refresh shortly after an edit, so this one may be out
        // of date. Don't offer to replace text that's no longer the match.
        if (originalText.replace(/\s+/g, " ").toLowerCase() !== word) {
          return [];
        }

        return suggestions.map((suggestion) => {
          const replacement = matchCase(suggestion, originalText);
          const action = new vscode.CodeAction(
            `Replace with '${replacement}'`,
            vscode.CodeActionKind.QuickFix
          );
          action.diagnostics = [diagnostic];
          action.edit = new vscode.WorkspaceEdit();
          action.edit.replace(document.uri, diagnostic.range, replacement);
          return action;
        });
      });
  }
}
