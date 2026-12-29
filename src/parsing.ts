export type Sentence = vscode.TextLine[];
import * as vscode from "vscode";

/** Punctuation marks that terminate a sentence. */
const SENTENCE_END_REGEX = /[.!?]/g;

/**
 * Finds the positions of every sentence-ending punctuation mark (`.`, `!` or
 * `?`) in a line.
 * @param line the line to search
 * @param offset the character offset to add to each position, used when
 * searching a substring of the original line
 */
export function findSentenceEnds(
  line: vscode.TextLine,
  offset: number
): vscode.Position[] {
  if (!line) {
    return [];
  }

  const ends: vscode.Position[] = [];
  const matches = line.text.matchAll(SENTENCE_END_REGEX);
  for (const match of matches) {
    if (match.index !== undefined) {
      ends.push(new vscode.Position(line.lineNumber, offset + match.index));
    }
  }
  return ends;
}

function makeLine(
  lineNumber: number,
  text: string,
  startCharacter: number,
  endCharacter: number
): vscode.TextLine {
  const range = new vscode.Range(
    new vscode.Position(lineNumber, startCharacter),
    new vscode.Position(lineNumber, endCharacter)
  );
  return {
    lineNumber,
    text,
    range,
    rangeIncludingLineBreak: range,
    firstNonWhitespaceCharacterIndex: 0,
    isEmptyOrWhitespace: false,
  };
}

/**
 * Splits a line into multiple lines at the given positions. Each position
 * marks a sentence-ending character, so the split happens immediately after
 * it. Positions are absolute character offsets within the original line.
 * @param line the line to split
 * @param positions positions to split the line on, in ascending order
 */
export function splitLineByPositions(
  line: vscode.TextLine,
  positions: vscode.Position[]
): vscode.TextLine[] {
  if (positions.length === 0) {
    return [line];
  }

  const lineStart = line.range.start.character;
  const splitPoint = positions[0].character;
  const relativeSplitPoint = splitPoint - lineStart;

  const firstLine = makeLine(
    line.lineNumber,
    line.text.substring(0, relativeSplitPoint + 1),
    lineStart,
    splitPoint
  );

  const remainingText = line.text.substring(relativeSplitPoint + 1);
  if (remainingText === "") {
    return [firstLine];
  }

  const remainingLine = makeLine(
    line.lineNumber,
    remainingText,
    splitPoint + 1,
    line.range.end.character
  );

  return [
    firstLine,
    ...splitLineByPositions(remainingLine, positions.slice(1)),
  ];
}

export function getRangeOfWord(
  line: vscode.TextLine,
  word: string
): vscode.Range {
  const index = line.text.indexOf(word);
  return new vscode.Range(
    new vscode.Position(line.lineNumber, index),
    new vscode.Position(line.lineNumber, index + word.length)
  );
}

/**
 * Escapes a string for safe use inside a regular expression.
 */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Builds a single regex that matches any of the given words or phrases as a
 * whole word, ignoring case. Longer phrases come first, so they win over a
 * shorter one that starts at the same position.
 */
export function buildWordListRegex(words: Iterable<string>): RegExp {
  const alternatives = [...words]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  return new RegExp(`\\b(?:${alternatives.join("|")})\\b`, "gi");
}

/** Some text found in a sentence, and where it is in the document. */
export interface SentenceMatch {
  text: string;
  range: vscode.Range;
}

/**
 * Finds every match of a global regex across a whole sentence, which may
 * span multiple lines. Lines are joined with a single space (matching how
 * sentence text is joined elsewhere, e.g. in calculateSentenceScore) so that
 * a phrase split across a line break, like "a number" at the end of one line
 * and "of things" at the start of the next, is still found as "a number of".
 *
 * Matches are returned in the order they appear and never overlap.
 */
export function findMatchesInSentence(
  sentence: Sentence,
  regex: RegExp
): SentenceMatch[] {
  const joiner = " ";
  const sentenceText = sentence.map((line) => line.text).join(joiner);

  // For each line, the offset in `sentenceText` where that line's text
  // starts, and the line's own TextLine (for lineNumber/range mapping).
  let offset = 0;
  const lineStarts = sentence.map((line) => {
    const lineStart = { offset, line };
    offset += line.text.length + joiner.length;
    return lineStart;
  });

  const matches: SentenceMatch[] = [];
  for (const match of sentenceText.matchAll(regex)) {
    if (match.index === undefined) {
      continue;
    }
    const text = match[0];
    const start = toDocumentPosition(lineStarts, match.index);
    const end = toDocumentPosition(lineStarts, match.index + text.length);
    if (start && end) {
      matches.push({ text, range: new vscode.Range(start, end) });
    }
  }

  return matches;
}

/**
 * Converts an offset into the joined sentence text (as built by
 * findMatchesInSentence) back into a real document position, using
 * the per-line offsets recorded while joining.
 */
function toDocumentPosition(
  lineStarts: { offset: number; line: vscode.TextLine }[],
  sentenceOffset: number
): vscode.Position | undefined {
  // Find the last line whose start offset is at or before sentenceOffset.
  let match: { offset: number; line: vscode.TextLine } | undefined;
  for (const entry of lineStarts) {
    if (entry.offset <= sentenceOffset) {
      match = entry;
    } else {
      break;
    }
  }
  if (!match) {
    return undefined;
  }

  const characterInLine = sentenceOffset - match.offset;
  return new vscode.Position(
    match.line.lineNumber,
    match.line.range.start.character + characterInLine
  );
}

function isCodeBlockFence(lineText: string): boolean {
  return lineText.startsWith("```");
}

function isBlankLine(lineText: string): boolean {
  return lineText.trim() === "";
}

function isBulletedListItem(lineText: string): boolean {
  return /\s*?-\s/.test(lineText);
}

/** Matches a markdown heading, e.g. "# Heading" or "### Subheading". */
const HEADING_REGEX = /^#{1,6}\s/;

function isHeadingLine(lineText: string): boolean {
  return HEADING_REGEX.test(lineText);
}

/** Matches a single backtick-delimited inline code span, e.g. `` `code` ``. */
const INLINE_CODE_REGEX = /`[^`]*`/g;

/**
 * Returns a copy of `line` with the contents of any inline code spans
 * (`` `like this` ``) replaced with spaces, so that words inside code
 * aren't picked up by style checks. Replacing with same-length whitespace
 * keeps every other character at the same position, so ranges elsewhere on
 * the line stay correct.
 *
 * A stray unmatched backtick (no closing backtick on the line) is left
 * alone rather than blanking out the rest of the line.
 */
export function stripInlineCode(line: vscode.TextLine): vscode.TextLine {
  if (!line.text.includes("`")) {
    return line;
  }

  const strippedText = line.text.replace(INLINE_CODE_REGEX, (match) =>
    " ".repeat(match.length)
  );

  if (strippedText === line.text) {
    return line;
  }

  return makeLine(
    line.lineNumber,
    strippedText,
    line.range.start.character,
    line.range.end.character
  );
}

/**
 * Matches the URL part of a markdown link, e.g. the "(https://example.com)"
 * in "[link text](https://example.com)". The link text itself (in the
 * square brackets) is left alone, since it's still prose that's worth
 * checking, but the URL is not.
 */
const LINK_URL_REGEX = /(?<=\])\([^)]*\)/g;

/**
 * Returns a copy of `line` with the URL part of any markdown links
 * (`[text](url)`) replaced with spaces, so that a URL's contents aren't
 * picked up by style checks. The link text itself is left untouched.
 * Replacing with same-length whitespace keeps every other character on the
 * line at the same position.
 */
export function stripLinkUrls(line: vscode.TextLine): vscode.TextLine {
  if (!line.text.includes("](")) {
    return line;
  }

  const strippedText = line.text.replace(LINK_URL_REGEX, (match) =>
    " ".repeat(match.length)
  );

  if (strippedText === line.text) {
    return line;
  }

  return makeLine(
    line.lineNumber,
    strippedText,
    line.range.start.character,
    line.range.end.character
  );
}

/**
 * Tracks the sentence currently being built up across lines and flushes it
 * to the finished `sentences` list whenever a sentence (or several) ends.
 */
class SentenceBuilder {
  private sentences: Sentence[] = [];
  private current: Sentence = [];

  /** Add a line that doesn't end any sentence to the current sentence. */
  addLine(line: vscode.TextLine): void {
    this.current.push(line);
  }

  /** Add a line that is a complete sentence in its own right. */
  addStandaloneSentence(line: vscode.TextLine): void {
    this.endCurrentSentence();
    this.sentences.push([line]);
  }

  /**
   * Given a line, split it into the parts of sentences it contains and
   * distribute them: anything before the first end completes the current
   * sentence, everything fully contained between ends becomes its own
   * sentence, and anything after the last end starts the next sentence.
   */
  addLineWithEnds(line: vscode.TextLine, ends: vscode.Position[]): void {
    const parts = splitLineByPositions(line, ends);

    if (parts.length === 1) {
      // The only sentence end is at the very end of the line.
      this.current.push(line);
      this.endCurrentSentence();
      return;
    }

    // The first part completes whatever sentence was already in progress.
    const first = parts.shift();
    if (first) {
      this.current.push(first);
    }
    this.endCurrentSentence();

    // The last part may be a complete sentence, or may carry on to the next
    // line if it doesn't end in sentence-ending punctuation itself.
    const lastPartEndsHere =
      parts.length > 0 &&
      findSentenceEnds(parts[parts.length - 1], 0).length > 0;

    if (!lastPartEndsHere) {
      const last = parts.pop();
      parts.forEach((part) => this.sentences.push([part]));
      if (last) {
        this.current.push(last);
      }
    } else {
      parts.forEach((part) => this.sentences.push([part]));
    }
  }

  /** Push the in-progress sentence (if any) and start a new one. */
  endCurrentSentence(): void {
    if (this.current.length !== 0) {
      this.sentences.push(this.current);
      this.current = [];
    }
  }

  finish(): Sentence[] {
    this.endCurrentSentence();
    return this.sentences
      .filter((sentence) => sentence.length !== 0)
      .map((sentence) => sentence.filter((line) => line && line.text.length !== 0));
  }
}

/**
 * Splits the document into sentences which are an array of `TextLine`s.
 * Sentences may span multiple lines and the first line of a sentence may
 * not start at character position 0. This function updates the `range` of
 * each `TextLine` to be correct.
 *
 * A sentence ends when it reaches a `.`, `!` or `?`, a blank line, a
 * markdown heading, or the start of a code block or bulleted list, or the
 * end of the document.
 * @param doc text document to split into sentences
 */
export function getSentences(doc: vscode.TextDocument): Sentence[] {
  const builder = new SentenceBuilder();
  let inCodeBlock = false;

  for (let lineIndex = 0; lineIndex < doc.lineCount; lineIndex++) {
    const rawLine = doc.lineAt(lineIndex);

    if (isCodeBlockFence(rawLine.text)) {
      inCodeBlock = !inCodeBlock;
      if (inCodeBlock) {
        // Entering a code block ends whatever sentence was in progress.
        builder.endCurrentSentence();
      }
      continue;
    }

    if (inCodeBlock) {
      continue;
    }

    if (isHeadingLine(rawLine.text)) {
      // A heading is a title, not prose, so exclude it entirely. It also
      // ends whatever sentence was in progress.
      builder.endCurrentSentence();
      continue;
    }

    const line = stripLinkUrls(stripInlineCode(rawLine));

    if (isBlankLine(line.text)) {
      // A blank line always ends the current sentence.
      builder.endCurrentSentence();
      continue;
    }

    if (isBulletedListItem(line.text)) {
      // Treat each line in a bulleted list as its own sentence.
      builder.addStandaloneSentence(line);
      continue;
    }

    const ends = findSentenceEnds(line, 0);
    if (ends.length === 0) {
      builder.addLine(line);
    } else {
      builder.addLineWithEnds(line, ends);
    }
  }

  // The document may end mid-sentence (no trailing full stop, blank line,
  // etc). Flush whatever's left so it isn't silently dropped.
  return builder.finish();
}
