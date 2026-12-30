export type Sentence = vscode.TextLine[];
import * as vscode from "vscode";

/**
 * Matches the punctuation that ends a sentence: one or more of `.`, `!` and
 * `?`, plus any closing quotes, brackets or emphasis markers. It has to be
 * followed by whitespace or the end of the line, so the full stops in "3.14"
 * and "example.com" don't count. Nor do the ones after common abbreviations
 * that are normally followed by the rest of the sentence.
 */
const SENTENCE_END_REGEX =
  /(?<!\b(?:[Ee]\.g|[Ii]\.e|vs|Mrs?|Ms|Dr))[.!?]+["'\u201D\u2019)\]*_]*(?=\s|$)/g;

/**
 * Finds the position of the last character of every sentence in a line,
 * including any closing quotes or brackets after the punctuation.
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
      const lastCharacter = match.index + match[0].length - 1;
      ends.push(new vscode.Position(line.lineNumber, offset + lastCharacter));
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
  const parts: vscode.TextLine[] = [];
  let partStart = lineStart;

  for (const { character } of positions) {
    parts.push(
      makeLine(
        line.lineNumber,
        line.text.substring(partStart - lineStart, character + 1 - lineStart),
        partStart,
        character
      )
    );
    partStart = character + 1;
  }

  const remainingText = line.text.substring(partStart - lineStart);
  if (remainingText !== "") {
    parts.push(
      makeLine(
        line.lineNumber,
        remainingText,
        partStart,
        line.range.end.character
      )
    );
  }

  return parts;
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
 * shorter one that starts at the same position. An apostrophe matches a
 * straight or a curly one.
 */
export function buildWordListRegex(words: Iterable<string>): RegExp {
  const alternatives = [...words]
    .sort((a, b) => b.length - a.length)
    .map((word) => escapeRegExp(word).replace(/'/g, "['\u2019]"));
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

/**
 * Matches the start of a fenced code block, which may be indented or be the
 * first thing in a list item. Text after a backtick fence can't contain
 * another backtick, otherwise it's an inline code span.
 */
const OPENING_FENCE_REGEX =
  /^\s*(?:(?:[-*+]|\d{1,9}[.)])\s+)?(`{3,}(?!.*`)|~{3,})/;

/** Returns the fence that opens a code block on this line, if there is one. */
function getOpeningFence(lineText: string): string | undefined {
  return OPENING_FENCE_REGEX.exec(lineText)?.[1];
}

/**
 * A code block is closed by a line containing only a fence of the same
 * character, at least as long as the one that opened it.
 */
function isClosingFence(lineText: string, openingFence: string): boolean {
  const text = lineText.trim();
  return (
    text.startsWith(openingFence) &&
    text.split("").every((character) => character === openingFence[0])
  );
}

/**
 * Returns the index of the first line after any YAML front matter, or 0 if
 * the document doesn't start with a complete front matter block.
 */
function skipFrontMatter(doc: vscode.TextDocument): number {
  if (doc.lineCount === 0 || doc.lineAt(0).text.trimEnd() !== "---") {
    return 0;
  }
  for (let lineIndex = 1; lineIndex < doc.lineCount; lineIndex++) {
    if (/^(?:---|\.\.\.)\s*$/.test(doc.lineAt(lineIndex).text)) {
      return lineIndex + 1;
    }
  }
  return 0;
}

function isBlankLine(lineText: string): boolean {
  return lineText.trim() === "";
}

/** Matches the marker of a list item, e.g. "- ", "* ", "+ " or "1. ". */
const LIST_MARKER_REGEX = /^\s*(?:[-*+]|\d{1,9}[.)])\s/;

/**
 * Removes leading whitespace from a line, moving the start of its range to
 * match.
 */
function trimLineStart(line: vscode.TextLine): vscode.TextLine {
  const text = line.text.trimStart();
  if (text === line.text) {
    return line;
  }
  return makeLine(
    line.lineNumber,
    text,
    line.range.start.character + line.text.length - text.length,
    line.range.end.character
  );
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

  /**
   * Add a line, ending a sentence at each of the given positions. Anything
   * after the last end carries on to the next line.
   */
  addLine(line: vscode.TextLine, ends: vscode.Position[]): void {
    const parts = splitLineByPositions(line, ends);

    if (parts.length === 1) {
      // Either there are no ends or the only one is at the end of the line.
      this.addPart(line);
    } else {
      parts.forEach((part, index) => {
        this.addPart(part);
        if (index < ends.length) {
          this.endCurrentSentence();
        }
      });
    }

    if (parts.length === ends.length) {
      this.endCurrentSentence();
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
    return this.sentences;
  }

  private addPart(part: vscode.TextLine): void {
    if (isBlankLine(part.text)) {
      return;
    }
    // A sentence starts at its first word, not the whitespace before it.
    this.current.push(this.current.length === 0 ? trimLineStart(part) : part);
  }
}

/**
 * Splits the document into sentences which are an array of `TextLine`s.
 * Sentences may span multiple lines and the first line of a sentence may
 * not start at character position 0. This function updates the `range` of
 * each `TextLine` to be correct.
 *
 * A sentence ends when it reaches a `.`, `!` or `?` followed by whitespace,
 * a blank line, a markdown heading, the start of a code block, the start or
 * end of a list item, or the end of the document. YAML front matter at the
 * start of the document is ignored.
 * @param doc text document to split into sentences
 */
export function getSentences(doc: vscode.TextDocument): Sentence[] {
  const builder = new SentenceBuilder();
  let codeBlockFence: string | undefined;

  for (let lineIndex = skipFrontMatter(doc); lineIndex < doc.lineCount; lineIndex++) {
    const rawLine = doc.lineAt(lineIndex);

    if (codeBlockFence) {
      if (isClosingFence(rawLine.text, codeBlockFence)) {
        codeBlockFence = undefined;
      }
      continue;
    }

    codeBlockFence = getOpeningFence(rawLine.text);
    if (codeBlockFence) {
      // Entering a code block ends whatever sentence was in progress.
      builder.endCurrentSentence();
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

    const listMarker = LIST_MARKER_REGEX.exec(line.text)?.[0];
    if (listMarker) {
      // A list item is separate from the lines around it. The full stop in a
      // marker like "1." doesn't end a sentence.
      builder.endCurrentSentence();
      builder.addLine(
        line,
        findSentenceEnds(line, 0).filter(
          (end) => end.character >= listMarker.length
        )
      );
      builder.endCurrentSentence();
      continue;
    }

    builder.addLine(line, findSentenceEnds(line, 0));
  }

  // The document may end mid-sentence (no trailing full stop, blank line,
  // etc). Flush whatever's left so it isn't silently dropped.
  return builder.finish();
}
