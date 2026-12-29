import * as vscode from "vscode";

import {
  buildWordListRegex,
  findMatchesInSentence,
  Sentence,
} from "./parsing";
import {
  ADVERBS,
  COMPLEX_WORDS,
  CONJUNCTIONS,
  NON_VERB_ED_WORDS,
  PASSIVE_PRE_WORDS,
  QUALIFYING_WORDS,
} from "./constants";

// Built once, since compiling a regex for every word in every sentence is slow.
const COMPLEX_WORDS_REGEX = buildWordListRegex(Object.keys(COMPLEX_WORDS));
const ADVERBS_REGEX = buildWordListRegex(ADVERBS);
const QUALIFYING_WORDS_REGEX = buildWordListRegex(QUALIFYING_WORDS);

export function getFirstWordOfSentence(sentence: Sentence): string {
  return sentence[0].text.split(" ")[0];
}

export function getSuggestions(suggestions: string[]): string {
  if (suggestions.length === 1) {
    return `'${suggestions[0]}'`;
  } else {
    const last = suggestions.slice(-1)[0];
    const remaining = suggestions.slice(0, -1);
    return `'${remaining.join("', '")}' or '${last}'`;
  }
}

export function getComplexWords(sentence: Sentence): vscode.Diagnostic[] {
  return findMatchesInSentence(sentence, COMPLEX_WORDS_REGEX).map(
    ({ text, range }) => {
      // Every key in COMPLEX_WORDS is lowercase.
      const word = text.toLowerCase();
      const diagnostic = new vscode.Diagnostic(
        range,
        `Complex. Omit or replace with ${getSuggestions(COMPLEX_WORDS[word])}.`,
        vscode.DiagnosticSeverity.Information
      );
      // Record which dictionary entry matched so a code action can look up
      // its suggested replacements without re-parsing the message text.
      diagnostic.code = word;
      diagnostic.source = "writing-style-checker";
      return diagnostic;
    }
  );
}

export function getAdverbs(sentence: Sentence): vscode.Diagnostic[] {
  return findMatchesInSentence(sentence, ADVERBS_REGEX).map(
    ({ range }) =>
      new vscode.Diagnostic(
        range,
        "Adverb. Use a forceful verb instead.",
        vscode.DiagnosticSeverity.Information
      )
  );
}

export function getQualifyingWords(sentence: Sentence): vscode.Diagnostic[] {
  return findMatchesInSentence(sentence, QUALIFYING_WORDS_REGEX).map(
    ({ range }) =>
      new vscode.Diagnostic(
        range,
        "Qualifier. Be bold, don't hedge.",
        vscode.DiagnosticSeverity.Information
      )
  );
}

export function calculateSentenceScore(sentence: Sentence): number {
  const sentenceText = sentence
    .map((l) => {
      return l.text;
    })
    .join(" ");
  const cleanText = sentenceText.replace(/[^a-z0-9. ]/gi, "") + ".";
  const wordCount = cleanText.split(" ").length;
  const letterCount = cleanText.split(" ").join("").length;

  if (wordCount === 0 || letterCount === 0) {
    return 0;
  } else {
    const score = Math.round(
      4.71 * (letterCount / wordCount) + 0.5 * wordCount - 21.43
    );
    return Math.max(0, score);
  }
}

export function getDifficultyWarning(sentence: Sentence): vscode.Diagnostic[] {
  const score = calculateSentenceScore(sentence);
  if (score <= 10) {
    return [];
  } else {
    const firstLine = sentence[0];
    const lastLine = sentence.slice(-1)[0];
    const sentenceRange = new vscode.Range(
      new vscode.Position(
        firstLine.lineNumber,
        firstLine.range.start.character
      ),
      new vscode.Position(lastLine.lineNumber, lastLine.range.end.character)
    );
    const wordCount = sentence.map((l) => {return l.text;}).join(" ").trim().split(" ").length;

    if (score > 14 && wordCount >= 15) {
      return [
        new vscode.Diagnostic(
          sentenceRange,
          "Very hard sentence. Shorten or split it.",
          vscode.DiagnosticSeverity.Warning
        ),
      ];
    }

    if (wordCount > 10) {
      return [
        new vscode.Diagnostic(
          sentenceRange,
          "Hard sentence. Shorten or split it.",
          vscode.DiagnosticSeverity.Information
        ),
      ];
    }

    return [];
    }
  }

export function getPassiveLanguage(sentence: Sentence): vscode.Diagnostic[] {
  const diagnostics: vscode.Diagnostic[] = [];
  sentence.forEach((line, lineIndex) => {
    const words = line.text.trim().split(" ");
    words.forEach((word, wordIndex) => {
      // Skip the last word of the sentence
      if (lineIndex === sentence.length - 1 && wordIndex === words.length - 1) {
        return;
      } else {
        if (PASSIVE_PRE_WORDS.has(word)) {
          const wordPosition = new vscode.Position(
            line.lineNumber,
            line.range.start.character + line.text.indexOf(word)
          );

          let nextWord: string;
          let nextWordPosition: vscode.Position;
          if (wordIndex === words.length - 1) {
            // first word of the next line
            nextWord = sentence[lineIndex + 1].text.split(" ")[0];
            nextWordPosition = new vscode.Position(
              line.lineNumber + 1,
              sentence[lineIndex + 1].range.start.character +
                sentence[lineIndex + 1].text.indexOf(nextWord) +
                nextWord.length
            );
          } else {
            nextWord = words[wordIndex + 1];
            nextWordPosition = new vscode.Position(
              line.lineNumber,
              line.range.start.character +
                line.text.indexOf(nextWord) +
                nextWord.length
            );
          }

          if (
            nextWord.replace(/[^a-z0-9.]/gi, "").endsWith("ed") &&
            !NON_VERB_ED_WORDS.has(
              nextWord.replace(/[^a-z0-9]/gi, "").toLowerCase()
            )
          ) {
            diagnostics.push(
              new vscode.Diagnostic(
                new vscode.Range(wordPosition, nextWordPosition),
                "Passive voice. Use active voice.",
                vscode.DiagnosticSeverity.Information
              )
            );
          }
        }
      }
    });
  });

  return diagnostics;
}

export function getConjunctionAtStart(sentence: Sentence): vscode.Diagnostic[] {
  const first = getFirstWordOfSentence(sentence);
  if (CONJUNCTIONS.has(first.toLowerCase())) {
    const range = new vscode.Range(
      new vscode.Position(
        sentence[0].lineNumber,
        sentence[0].range.start.character
      ),
      new vscode.Position(
        sentence[0].lineNumber,
        sentence[0].range.start.character + first.length
      )
    );

    return [
      new vscode.Diagnostic(
        range,
        "Don't start a sentence with a conjunction.",
        vscode.DiagnosticSeverity.Information
      ),
    ];
  } else {
    return [];
  }
}
