import * as vscode from "vscode";
import { getSentences } from "./parsing";
import {
  getAdverbs,
  getComplexWords,
  getConjunctionAtStart,
  getDifficultyWarning,
  getMinimizingWords,
  getPassiveLanguage,
  getQualifyingWords,
} from "./style";

const CONFIGURATION_SECTION = "writingStyleChecker";

/** How long to wait after the last edit before checking a document again. */
const REFRESH_DELAY_MS = 200;

/** Which rule categories are currently enabled, read from user settings. */
export interface EnabledRules {
  sentenceComplexity: boolean;
  passiveVoice: boolean;
  complexWords: boolean;
  adverbs: boolean;
  qualifyingWords: boolean;
  minimizingWords: boolean;
  conjunctionsAtStart: boolean;
}

/**
 * Reads which rule categories are enabled from the
 * `writingStyleChecker.*` settings. Every rule defaults to enabled, so
 * existing users see no change in behavior until they turn something off.
 */
export function getEnabledRules(): EnabledRules {
  const config = vscode.workspace.getConfiguration(CONFIGURATION_SECTION);
  return {
    sentenceComplexity: config.get("enableSentenceComplexity", true),
    passiveVoice: config.get("enablePassiveVoice", true),
    complexWords: config.get("enableComplexWords", true),
    adverbs: config.get("enableAdverbs", true),
    qualifyingWords: config.get("enableQualifyingWords", true),
    minimizingWords: config.get("enableMinimizingWords", true),
    conjunctionsAtStart: config.get("enableConjunctionsAtStart", true),
  };
}

/**
 * Analyzes the text document for problems.
 * @param doc text document to analyze
 * @param collection diagnostic collection
 */
export function refreshDiagnostics(
  doc: vscode.TextDocument,
  collection: vscode.DiagnosticCollection
): void {
  if (doc.languageId !== "markdown") {
    return;
  }
  const diagnostics: vscode.Diagnostic[] = [];
  const enabled = getEnabledRules();

  const sentences = getSentences(doc);
  sentences.forEach((sentence) => {
    if (enabled.complexWords) {
      diagnostics.push(...getComplexWords(sentence));
    }
    if (enabled.adverbs) {
      diagnostics.push(...getAdverbs(sentence));
    }
    if (enabled.qualifyingWords) {
      diagnostics.push(...getQualifyingWords(sentence));
    }
    if (enabled.minimizingWords) {
      diagnostics.push(...getMinimizingWords(sentence));
    }
    if (enabled.sentenceComplexity) {
      diagnostics.push(...getDifficultyWarning(sentence));
    }
    if (enabled.passiveVoice) {
      diagnostics.push(...getPassiveLanguage(sentence));
    }
    if (enabled.conjunctionsAtStart) {
      diagnostics.push(...getConjunctionAtStart(sentence));
    }
  });

  collection.set(doc.uri, diagnostics);
}

export function subscribeToDocumentChanges(
  context: vscode.ExtensionContext,
  collection: vscode.DiagnosticCollection
): void {
  if (vscode.window.activeTextEditor) {
    refreshDiagnostics(vscode.window.activeTextEditor.document, collection);
  }
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor) {
        refreshDiagnostics(editor.document, collection);
      }
    })
  );

  // Wait for a pause in typing before checking a document again, instead of
  // checking it on every keystroke. Each document has its own timer, so an
  // edit to one doesn't cancel a pending refresh of another.
  const pendingRefreshes = new Map<string, NodeJS.Timeout>();
  const cancelRefresh = (doc: vscode.TextDocument) => {
    const key = doc.uri.toString();
    clearTimeout(pendingRefreshes.get(key));
    pendingRefreshes.delete(key);
  };

  context.subscriptions.push(
    vscode.workspace.onDidChangeTextDocument(({ document }) => {
      cancelRefresh(document);
      if (document.languageId !== "markdown") {
        return;
      }
      pendingRefreshes.set(
        document.uri.toString(),
        setTimeout(() => {
          cancelRefresh(document);
          refreshDiagnostics(document, collection);
        }, REFRESH_DELAY_MS)
      );
    })
  );

  context.subscriptions.push(
    vscode.workspace.onDidCloseTextDocument((doc) => {
      cancelRefresh(doc);
      collection.delete(doc.uri);
    })
  );

  context.subscriptions.push({
    dispose: () => {
      pendingRefreshes.forEach((timer) => clearTimeout(timer));
      pendingRefreshes.clear();
    },
  });

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(CONFIGURATION_SECTION) && vscode.window.activeTextEditor) {
        refreshDiagnostics(vscode.window.activeTextEditor.document, collection);
      }
    })
  );
}
