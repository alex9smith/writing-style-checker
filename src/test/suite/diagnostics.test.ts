import assert from "assert";
import * as vscode from "vscode";

import {
  getEnabledRules,
  refreshDiagnostics,
  subscribeToDocumentChanges,
} from "../../diagnostics";

const CONFIGURATION_SECTION = "writingStyleChecker";

/**
 * Sets a writingStyleChecker.* setting for the duration of a test and
 * restores it afterwards, so tests don't leak configuration changes into
 * each other.
 */
async function withSetting<T>(
  key: string,
  value: T,
  run: () => Promise<void>
): Promise<void> {
  const config = vscode.workspace.getConfiguration(CONFIGURATION_SECTION);
  await config.update(key, value, vscode.ConfigurationTarget.Global);
  try {
    await run();
  } finally {
    await config.update(key, undefined, vscode.ConfigurationTarget.Global);
  }
}

async function openMarkdownDocument(content: string): Promise<vscode.TextDocument> {
  return vscode.workspace.openTextDocument({
    content,
    language: "markdown",
  });
}

function collectDiagnostics(
  doc: vscode.TextDocument
): vscode.Diagnostic[] {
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

suite("diagnostics.ts", () => {
  suite("getEnabledRules", () => {
    test("defaults every rule to enabled", () => {
      const enabled = getEnabledRules();
      assert.equal(enabled.sentenceComplexity, true);
      assert.equal(enabled.passiveVoice, true);
      assert.equal(enabled.complexWords, true);
      assert.equal(enabled.adverbs, true);
      assert.equal(enabled.qualifyingWords, true);
      assert.equal(enabled.minimizingWords, true);
      assert.equal(enabled.conjunctionsAtStart, true);
    });

    test("reflects a disabled rule", async () => {
      await withSetting("enableAdverbs", false, async () => {
        const enabled = getEnabledRules();
        assert.equal(enabled.adverbs, false);
        // Other rules are unaffected.
        assert.equal(enabled.complexWords, true);
      });
    });
  });

  suite("refreshDiagnostics", () => {
    test("does nothing for a non-markdown document", async () => {
      const doc = await vscode.workspace.openTextDocument({
        content: "This is definitely a complex sentence with adverbs.",
        language: "plaintext",
      });
      const diagnostics = collectDiagnostics(doc);
      assert.equal(diagnostics.length, 0);
    });

    test("flags an adverb in a markdown document by default", async () => {
      const doc = await openMarkdownDocument("This is definitely wrong.");
      const diagnostics = collectDiagnostics(doc);
      assert(
        diagnostics.some((d) => d.message === "Adverb. Use a forceful verb instead.")
      );
    });

    test("flags a conjunction at the start of a sentence part way through a line", async () => {
      const doc = await openMarkdownDocument("We tested it. But it failed.");
      const conjunctions = collectDiagnostics(doc).filter(
        (d) => d.message === "Don't start a sentence with a conjunction."
      );
      assert.equal(conjunctions.length, 1);
      assert.equal(doc.getText(conjunctions[0].range), "But");
    });

    test("stops flagging adverbs when the setting is disabled", async () => {
      await withSetting("enableAdverbs", false, async () => {
        const doc = await openMarkdownDocument("This is definitely wrong.");
        const diagnostics = collectDiagnostics(doc);
        assert(
          !diagnostics.some(
            (d) => d.message === "Adverb. Use a forceful verb instead."
          )
        );
      });
    });

    test("stops flagging complex words when the setting is disabled", async () => {
      await withSetting("enableComplexWords", false, async () => {
        const doc = await openMarkdownDocument("Please utilize this tool.");
        const diagnostics = collectDiagnostics(doc);
        assert(!diagnostics.some((d) => d.message.startsWith("Complex.")));
      });
    });

    test("stops flagging qualifying words when the setting is disabled", async () => {
      await withSetting("enableQualifyingWords", false, async () => {
        const doc = await openMarkdownDocument("Maybe this will work.");
        const diagnostics = collectDiagnostics(doc);
        assert(
          !diagnostics.some(
            (d) => d.message === "Qualifier. Be bold, don't hedge."
          )
        );
      });
    });

    test("flags minimizing words unless the setting is disabled", async () => {
      const doc = await openMarkdownDocument("Simply run the script.");
      const countMinimizing = () =>
        collectDiagnostics(doc).filter((d) =>
          d.message.startsWith("Minimizing.")
        ).length;

      assert.equal(countMinimizing(), 1);
      await withSetting("enableMinimizingWords", false, async () => {
        assert.equal(countMinimizing(), 0);
      });
    });

    test("stops flagging conjunctions at the start of a sentence when the setting is disabled", async () => {
      await withSetting("enableConjunctionsAtStart", false, async () => {
        const doc = await openMarkdownDocument(
          "And this sentence starts with a conjunction."
        );
        const diagnostics = collectDiagnostics(doc);
        assert(
          !diagnostics.some(
            (d) => d.message === "Don't start a sentence with a conjunction."
          )
        );
      });
    });

    test("stops flagging passive voice when the setting is disabled", async () => {
      await withSetting("enablePassiveVoice", false, async () => {
        const doc = await openMarkdownDocument(
          "This sentence should be marked for passive language."
        );
        const diagnostics = collectDiagnostics(doc);
        assert(
          !diagnostics.some(
            (d) => d.message === "Passive voice. Use active voice."
          )
        );
      });
    });

    test("stops flagging sentence complexity when the setting is disabled", async () => {
      await withSetting("enableSentenceComplexity", false, async () => {
        const doc = await openMarkdownDocument(
          "The extension highlights lengthy, complex sentences and common errors; if you see a hard sentence, shorten or split it."
        );
        const diagnostics = collectDiagnostics(doc);
        assert(
          !diagnostics.some(
            (d) =>
              d.message === "Hard sentence. Shorten or split it." ||
              d.message === "Very hard sentence. Shorten or split it."
          )
        );
      });
    });
  });

  suite("subscribeToDocumentChanges", () => {
    test("only checks an edited document after a pause in edits", async () => {
      const doc = await openMarkdownDocument("");
      const context = { subscriptions: [] as vscode.Disposable[] };
      const updates: { count: number; sinceLastEdit: number }[] = [];
      let lastEdit = 0;
      context.subscriptions.push(
        vscode.workspace.onDidChangeTextDocument((e) => {
          if (e.document === doc) {
            lastEdit = Date.now();
          }
        })
      );
      const collection = {
        set: (uri: vscode.Uri, diagnostics: vscode.Diagnostic[]) => {
          if (uri.toString() === doc.uri.toString()) {
            updates.push({
              count: diagnostics.length,
              sinceLastEdit: Date.now() - lastEdit,
            });
          }
        },
        delete: () => undefined,
      };
      subscribeToDocumentChanges(
        context as unknown as vscode.ExtensionContext,
        collection as unknown as vscode.DiagnosticCollection
      );

      try {
        for (const text of ["This ", "is ", "definitely ", "wrong."]) {
          const edit = new vscode.WorkspaceEdit();
          edit.insert(doc.uri, doc.positionAt(doc.getText().length), text);
          await vscode.workspace.applyEdit(edit);
        }
        await new Promise((resolve) => setTimeout(resolve, 500));

        // A slow machine may pause between edits, so there can be more than
        // one update. Each has to come after a pause, allowing for timers
        // that fire slightly early.
        assert.equal(updates[updates.length - 1]?.count, 1);
        assert(updates.every((update) => update.sinceLastEdit >= 190));
      } finally {
        context.subscriptions.forEach((s) => s.dispose());
      }
    });
  });
});
