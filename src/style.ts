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
  IRREGULAR_PARTICIPLES,
  MINIMIZING_WORDS,
  NON_VERB_ED_WORDS,
  PASSIVE_PRE_WORDS,
  QUALIFYING_WORDS,
  QUESTION_WORDS,
} from "./constants";

// Built once, since compiling a regex for every word in every sentence is slow.
const COMPLEX_WORDS_REGEX = buildWordListRegex(Object.keys(COMPLEX_WORDS));
const ADVERBS_REGEX = buildWordListRegex(ADVERBS);
const QUALIFYING_WORDS_REGEX = buildWordListRegex(QUALIFYING_WORDS);
const MINIMIZING_WORDS_REGEX = buildWordListRegex(MINIMIZING_WORDS);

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
      const suggestions = COMPLEX_WORDS[word];
      const diagnostic = new vscode.Diagnostic(
        range,
        suggestions.length === 0
          ? "Complex. Omit it."
          : `Complex. Omit or replace with ${getSuggestions(suggestions)}.`,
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

export function getMinimizingWords(sentence: Sentence): vscode.Diagnostic[] {
  return findMatchesInSentence(sentence, MINIMIZING_WORDS_REGEX).map(
    ({ range }) =>
      new vscode.Diagnostic(
        range,
        "Minimizing. Omit it, since it may not be simple for the reader.",
        vscode.DiagnosticSeverity.Information
      )
  );
}

/**
 * Counts the words in some text. Inline code and link URLs are replaced with
 * runs of spaces, so repeated whitespace doesn't count as extra words.
 */
function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => word !== "").length;
}

export function calculateSentenceScore(sentence: Sentence): number {
  const sentenceText = sentence
    .map((l) => {
      return l.text;
    })
    .join(" ");
  const cleanText = sentenceText.replace(/[^a-z0-9. ]/gi, "") + ".";
  const wordCount = countWords(cleanText);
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
    const wordCount = countWords(sentence.map((l) => l.text).join(" "));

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

/** A word in a sentence, and where it is in the document. */
interface Word {
  text: string;
  range: vscode.Range;
  isFirstOnLine: boolean;
}

/** Splits a sentence into the words it contains, across all of its lines. */
function getWords(sentence: Sentence): Word[] {
  return sentence.flatMap((line) =>
    [...line.text.matchAll(/\S+/g)].map((match) => {
      const index = match.index ?? 0;
      const start = line.range.start.character + index;
      return {
        text: match[0],
        range: new vscode.Range(
          new vscode.Position(line.lineNumber, start),
          new vscode.Position(line.lineNumber, start + match[0].length)
        ),
        isFirstOnLine: index === 0,
      };
    })
  );
}

/**
 * Checks that nothing separates two consecutive words. A wider gap on the
 * same line, or one at the start of the next, may be inline code or a URL
 * that was replaced with spaces.
 */
function areAdjacent(word: Word, next: Word): boolean {
  if (word.range.end.line === next.range.start.line) {
    return next.range.start.character - word.range.end.character === 1;
  }
  return next.isFirstOnLine;
}

/** Lowercases a word and removes any punctuation around it. */
function normalizeWord(word: Word): string {
  return word.text.replace(/[^a-z0-9]/gi, "").toLowerCase();
}

function isPastParticiple(word: string): boolean {
  return (
    IRREGULAR_PARTICIPLES.has(word) ||
    (word.endsWith("ed") && !NON_VERB_ED_WORDS.has(word))
  );
}

export function getPassiveLanguage(sentence: Sentence): vscode.Diagnostic[] {
  const diagnostics: vscode.Diagnostic[] = [];
  const words = getWords(sentence);

  words.slice(0, -1).forEach((word, index) => {
    if (!PASSIVE_PRE_WORDS.has(word.text)) {
      return;
    }
    let previous = word;
    let next = words[index + 1];
    // Skip an adverb, like "automatically" in "is automatically created".
    if (
      /^[a-z]+ly$/i.test(next.text) &&
      areAdjacent(word, next) &&
      index + 2 < words.length
    ) {
      previous = next;
      next = words[index + 2];
    }
    // Ignore punctuation, so "closed." at the end of a sentence still counts.
    if (areAdjacent(previous, next) && isPastParticiple(normalizeWord(next))) {
      diagnostics.push(
        new vscode.Diagnostic(
          new vscode.Range(word.range.start, next.range.end),
          "Passive voice. Use active voice.",
          vscode.DiagnosticSeverity.Information
        )
      );
    }
  });

  return diagnostics;
}

/** Matches a question mark at the end, before any closing quotes or brackets. */
const QUESTION_END_REGEX = /\?[!?]*["'\u201D\u2019)\]*_]*\s*$/;

/**
 * Checks whether the first word of a sentence is only a conjunction in other
 * places, like the "For" in "For example" or the "How" in "How does it work?".
 */
function isOtherUseOfConjunction(sentence: Sentence, first: string): boolean {
  const text = sentence.map((line) => line.text).join(" ");
  return (
    /^for\s+(?:example|instance)\b/i.test(text) ||
    (QUESTION_WORDS.has(first.toLowerCase()) && QUESTION_END_REGEX.test(text))
  );
}

export function getConjunctionAtStart(sentence: Sentence): vscode.Diagnostic[] {
  const first = getFirstWordOfSentence(sentence);
  if (
    CONJUNCTIONS.has(first.toLowerCase()) &&
    !isOtherUseOfConjunction(sentence, first)
  ) {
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
