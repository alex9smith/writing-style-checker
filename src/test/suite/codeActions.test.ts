import assert from "assert";
import * as vscode from "vscode";

import { ComplexWordCodeActionProvider } from "../../codeActions";
import { refreshDiagnostics } from "../../diagnostics";

async function openMarkdownDocument(
  content: string
): Promise<vscode.TextDocument> {
  return vscode.workspace.openTextDocument({
    content,
    language: "markdown",
  });
}

function getDiagnostics(doc: vscode.TextDocument): vscode.Diagnostic[] {
  const collection = vscode.languages.createDiagnosticCollection(
    "writing-style-test"
  );
  try {
    refreshDiagnostics(doc, collection);
    return [...(collection.get(doc.uri) ?? [])];
  } finally {
    collection.dispose();
  }
}

function provideCodeActions(
  doc: vscode.TextDocument,
  diagnostics: vscode.Diagnostic[]
): vscode.CodeAction[] {
  const provider = new ComplexWordCodeActionProvider();
  const context: vscode.CodeActionContext = {
    diagnostics,
    triggerKind: vscode.CodeActionTriggerKind.Invoke,
    only: undefined,
  };
  const range = diagnostics[0]?.range ?? new vscode.Range(0, 0, 0, 0);
  const tokenSource = new vscode.CancellationTokenSource();
  try {
    const result = provider.provideCodeActions(
      doc,
      range,
      context,
      tokenSource.token
    );
    return result as vscode.CodeAction[];
  } finally {
    tokenSource.dispose();
  }
}

suite("codeActions.ts", () => {
  suite("ComplexWordCodeActionProvider", () => {
    test("offers a quick fix for a complex word diagnostic", async () => {
      const doc = await openMarkdownDocument("Please utilize this tool.");
      const diagnostics = getDiagnostics(doc).filter((d) =>
        d.message.startsWith("Complex.")
      );
      assert.equal(diagnostics.length, 1);

      const actions = provideCodeActions(doc, diagnostics);
      assert.equal(actions.length, 1);
      assert.equal(actions[0].title, "Replace with 'use'");
      assert.equal(actions[0].kind, vscode.CodeActionKind.QuickFix);
    });

    test("the code action's edit replaces the word with the suggestion", async () => {
      const doc = await openMarkdownDocument("Please utilize this tool.");
      const diagnostics = getDiagnostics(doc).filter((d) =>
        d.message.startsWith("Complex.")
      );
      const actions = provideCodeActions(doc, diagnostics);

      const edit = actions[0].edit;
      assert(edit);
      const edits = edit.get(doc.uri);
      assert.equal(edits.length, 1);
      assert.equal(edits[0].newText, "use");
      assert.equal(edits[0].range.start.character, doc.getText().indexOf("utilize"));
    });

    test("offers one action per suggestion when there is more than one", async () => {
      const doc = await openMarkdownDocument("We need to ascertain the facts.");
      const diagnostics = getDiagnostics(doc).filter((d) =>
        d.message.startsWith("Complex.")
      );
      assert.equal(diagnostics.length, 1);

      const actions = provideCodeActions(doc, diagnostics);
      // "ascertain" suggests both "find out" and "learn".
      assert.equal(actions.length, 2);
      assert.equal(actions[0].title, "Replace with 'find out'");
      assert.equal(actions[1].title, "Replace with 'learn'");
    });

    test("doesn't offer to insert 'omit' when there's no replacement", async () => {
      const doc = await openMarkdownDocument("The aforementioned rules apply.");
      const diagnostics = getDiagnostics(doc).filter((d) =>
        d.message.startsWith("Complex.")
      );
      assert.equal(diagnostics.length, 1);

      assert.equal(provideCodeActions(doc, diagnostics).length, 0);
    });

    test("matches the capitalization of the original word", async () => {
      const doc = await openMarkdownDocument("Utilize this tool wisely.");
      const diagnostics = getDiagnostics(doc).filter((d) =>
        d.message.startsWith("Complex.")
      );
      const actions = provideCodeActions(doc, diagnostics);

      assert.equal(actions[0].title, "Replace with 'Use'");
      const edits = actions[0].edit?.get(doc.uri) ?? [];
      assert.equal(edits[0].newText, "Use");
    });

    test("offers a quick fix for a phrase split across two lines", async () => {
      const doc = await openMarkdownDocument("It has a number\nof words.");
      const diagnostics = getDiagnostics(doc).filter((d) =>
        d.message.startsWith("Complex.")
      );
      const actions = provideCodeActions(doc, diagnostics);

      assert.deepEqual(
        actions.map((a) => a.title),
        ["Replace with 'many'", "Replace with 'some'"]
      );
    });

    test("returns no actions when the text has changed since it was checked", async () => {
      const original = await openMarkdownDocument("Please utilize this tool.");
      const edited = await openMarkdownDocument("Now please utilize this tool.");
      const diagnostics = getDiagnostics(original).filter((d) =>
        d.message.startsWith("Complex.")
      );
      assert.equal(diagnostics.length, 1);

      assert.equal(provideCodeActions(edited, diagnostics).length, 0);
    });

    test("ignores diagnostics that aren't from this extension", async () => {
      const doc = await openMarkdownDocument("Please utilize this tool.");
      const foreignDiagnostic = new vscode.Diagnostic(
        new vscode.Range(0, 0, 0, 6),
        "Some other extension's diagnostic",
        vscode.DiagnosticSeverity.Warning
      );
      foreignDiagnostic.source = "some-other-extension";
      foreignDiagnostic.code = "utilize";

      const actions = provideCodeActions(doc, [foreignDiagnostic]);
      assert.equal(actions.length, 0);
    });

    test("returns no actions when there are no complex word diagnostics", async () => {
      const doc = await openMarkdownDocument("This is a simple sentence.");
      const diagnostics = getDiagnostics(doc).filter((d) =>
        d.message.startsWith("Complex.")
      );
      assert.equal(diagnostics.length, 0);

      const actions = provideCodeActions(doc, diagnostics);
      assert.equal(actions.length, 0);
    });
  });
});
