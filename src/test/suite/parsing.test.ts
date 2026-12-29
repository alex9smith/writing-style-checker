import assert from "assert";
import * as vscode from "vscode";

import {
  COMPLETE_SENTENCE,
  getLine,
  getLinesForDocument,
  SENTENCE_WITH_NO_ENDS,
  SENTENCE_WITH_ONE_END,
  SENTENCE_WITH_TWO_ENDS,
} from ".";

import {
  buildWordListRegex,
  findMatchesInSentence,
  findSentenceEnds,
  getRangeOfWord,
  getSentences,
  splitLineByPositions,
  stripInlineCode,
  stripLinkUrls,
} from "../../parsing";

function buildDocument(lines: vscode.TextLine[]): vscode.TextDocument {
  const document: vscode.TextDocument = {
    uri: vscode.Uri.parse("file://"),
    fileName: "",
    isUntitled: false,
    languageId: "",
    version: 0,
    isDirty: false,
    isClosed: false,
    encoding: "utf8",
    save: function (): Thenable<boolean> {
      throw new Error("Function not implemented.");
    },
    eol: vscode.EndOfLine.LF,
    lineCount: lines.length,
    lineAt: function (line: number | vscode.Position): vscode.TextLine {
      if (typeof line === "number") {
        const thisLine = lines[line];
        return thisLine;
      } else {
        return lines[0];
      }
    },
    offsetAt: function (position: vscode.Position): number {
      throw new Error("Function not implemented.");
    },
    positionAt: function (offset: number): vscode.Position {
      throw new Error("Function not implemented.");
    },
    getText: function (range?: vscode.Range | undefined): string {
      throw new Error("Function not implemented.");
    },
    getWordRangeAtPosition: function (
      position: vscode.Position,
      regex?: RegExp | undefined
    ): vscode.Range | undefined {
      throw new Error("Function not implemented.");
    },
    validateRange: function (range: vscode.Range): vscode.Range {
      throw new Error("Function not implemented.");
    },
    validatePosition: function (position: vscode.Position): vscode.Position {
      throw new Error("Function not implemented.");
    },
  };
  return document;
}

suite("parsing.ts", () => {
  suite("findSentenceEnds", () => {
    suite("when there is no sentence end", () => {
      const line = getLine(SENTENCE_WITH_NO_ENDS);
      const ends = findSentenceEnds(line, 0);

      test("it returns an empty array", () => {
        assert.equal(ends.length, 0);
      });
    });

    suite("when there is one sentence end", () => {
      const line = getLine(SENTENCE_WITH_ONE_END);
      const ends = findSentenceEnds(line, 0);

      test("it returns an array with one end", () => {
        assert.equal(ends.length, 1);
      });

      test("it finds the end of the sentence", () => {
        assert.equal(ends[0].character, SENTENCE_WITH_ONE_END.indexOf("."));
      });
    });

    suite("when there is more than one sentence end", () => {
      const line = getLine(SENTENCE_WITH_TWO_ENDS);
      const ends = findSentenceEnds(line, 0);

      test("it finds all the ends", () => {
        assert.equal(ends.length, 2);
      });

      test("it finds the correct positions", () => {
        assert.equal(ends[0].character, SENTENCE_WITH_TWO_ENDS.indexOf("."));
        assert.equal(
          ends[1].character,
          SENTENCE_WITH_TWO_ENDS.indexOf(
            ".",
            SENTENCE_WITH_TWO_ENDS.indexOf(".") + 1
          )
        );
      });
    });

    suite("when the sentence ends with an exclamation mark", () => {
      const line = getLine("this is exciting!");
      const ends = findSentenceEnds(line, 0);

      test("it finds the end", () => {
        assert.equal(ends.length, 1);
        assert.equal(ends[0].character, line.text.indexOf("!"));
      });
    });

    suite("when the sentence ends with a question mark", () => {
      const line = getLine("is this a question?");
      const ends = findSentenceEnds(line, 0);

      test("it finds the end", () => {
        assert.equal(ends.length, 1);
        assert.equal(ends[0].character, line.text.indexOf("?"));
      });
    });

    suite("when a line mixes full stops, exclamation and question marks", () => {
      const line = getLine("Is this a question? Yes! It is.");
      const ends = findSentenceEnds(line, 0);

      test("it finds all three ends", () => {
        assert.equal(ends.length, 3);
        assert.equal(ends[0].character, line.text.indexOf("?"));
        assert.equal(ends[1].character, line.text.indexOf("!"));
        assert.equal(ends[2].character, line.text.indexOf("."));
      });
    });
  });

  suite("findSentenceEnds with punctuation that doesn't end a sentence", () => {
    const endsOf = (text: string) =>
      findSentenceEnds(getLine(text), 0).map((end) => end.character);

    test("ignores full stops inside numbers and domain names", () => {
      assert.deepEqual(endsOf("It costs 3.14 at example.com today"), []);
    });

    test("ignores common abbreviations", () => {
      assert.deepEqual(endsOf("Dr. Smith likes fruit, e.g. apples"), []);
    });

    test("doesn't mistake the end of a word for an abbreviation", () => {
      assert.deepEqual(endsOf("It took 10ms. Then it stopped"), [12]);
    });

    test("treats an ellipsis as a single end", () => {
      assert.deepEqual(endsOf("Wait... what"), [6]);
    });

    test("includes closing quotes, brackets and emphasis", () => {
      assert.deepEqual(endsOf('He said "stop." Then left'), [14]);
      assert.deepEqual(endsOf("(It works.) Then left"), [10]);
      assert.deepEqual(endsOf("**Stop.** Then leave"), [8]);
    });
  });

  suite("splitLineByPosition", () => {
    suite("when positions is empty", () => {
      const positions: vscode.Position[] = [];
      const line = getLine(SENTENCE_WITH_NO_ENDS);
      const split = splitLineByPositions(line, positions);
      test("it returns the line unchanged", () => {
        assert.equal(split.length, 1);
        assert.equal(split[0], line);
      });
    });

    suite("when there is one position to split on", () => {
      const line = getLine(SENTENCE_WITH_ONE_END);
      const positions = findSentenceEnds(line, 0);
      const split = splitLineByPositions(line, positions);

      test("returns two lines", () => {
        assert.equal(split.length, 2);
      });

      test("the first line starts at character 0", () => {
        assert.equal(split[0].range.start.character, 0);
      });

      test("the second line starts in the correct place", () => {
        assert.equal(
          split[1].range.start.character,
          SENTENCE_WITH_ONE_END.indexOf(".") + 1
        );
      });

      test("the lines don't overlap", () => {
        assert(split[0].range.end.character < split[1].range.start.character);
      });
    });

    suite("when there is more than one position", () => {
      const line = getLine(SENTENCE_WITH_TWO_ENDS);
      const positions = findSentenceEnds(line, 0);
      const split = splitLineByPositions(line, positions);

      test("it returns the right number of lines", () => {
        assert.equal(split.length, 3);
      });

      test("none of the lines overlap", () => {
        assert(split[0].range.end.character < split[1].range.start.character);
        assert(split[1].range.end.character < split[2].range.start.character);
      });

      test("all the lines are the same line from the document", () => {
        assert(
          split.every((l) => {
            return l.lineNumber === line.lineNumber;
          })
        );
      });

      test("each split line contains the correct text", () => {
        assert.equal(split[0].text, "this is a line.");
        assert.equal(split[1].text, " It has a sentence end in it.");
        assert.equal(split[2].text, " It also has another");
      });

      test("each split line's range matches its text position in the original line", () => {
        split.forEach((l) => {
          assert.equal(
            SENTENCE_WITH_TWO_ENDS.substring(
              l.range.start.character,
              l.range.end.character
            ),
            l.text.endsWith(".") ? l.text.slice(0, -1) : l.text
          );
        });
      });
    });

    suite("when the line doesn't start at character 0", () => {
      const line = getLine("One. Two");
      const [, second] = splitLineByPositions(line, findSentenceEnds(line, 0));

      test("it treats positions as offsets in the original line", () => {
        const split = splitLineByPositions(second, [new vscode.Position(0, 5)]);
        assert.deepEqual(
          split.map((l) => [l.text, l.range.start.character]),
          [
            [" T", 4],
            ["wo", 6],
          ]
        );
      });
    });

    suite("when a line contains thousands of sentences", () => {
      const line = getLine("One. ".repeat(20000).trim());

      test("it splits all of them", () => {
        const split = splitLineByPositions(line, findSentenceEnds(line, 0));
        assert.equal(split.length, 20000);
      });
    });
  });

  suite("getRangeOfWord", () => {
    const line = getLine("hello there");
    const range = getRangeOfWord(line, "there");

    test("keeps the line number", () => {
      assert.equal(range.start.line, line.lineNumber);
    });

    test("doesn't span multiple lines", () => {
      assert.equal(range.start.line, range.end.line);
    });

    test("finds the start of the word", () => {
      assert.equal(range.start.character, 6);
    });

    test("finds the end of the word", () => {
      assert.equal(range.end.character, 11);
    });
  });

  suite("findMatchesInSentence", () => {
    test("prefers the longest phrase when several start at the same place", () => {
      const matches = findMatchesInSentence(
        [getLine("we did it in order to win")],
        buildWordListRegex(["in", "in order", "in order to"])
      );
      assert.deepEqual(
        matches.map((m) => m.text),
        ["in order to"]
      );
    });

    test("escapes special characters in the word list", () => {
      const matches = findMatchesInSentence(
        [getLine("axb a.b")],
        buildWordListRegex(["a.b"])
      );
      assert.equal(matches.length, 1);
      assert.equal(matches[0].range.start.character, 4);
    });

    test("gives the same matches when a regex is reused", () => {
      const regex = buildWordListRegex(["word"]);
      const sentence = [getLine("a word and a word")];
      assert.equal(findMatchesInSentence(sentence, regex).length, 2);
      assert.equal(findMatchesInSentence(sentence, regex).length, 2);
    });
  });

  suite("stripInlineCode", () => {
    suite("when the line has no backticks", () => {
      const line = getLine("This is a plain sentence.");

      test("returns the line unchanged", () => {
        assert.equal(stripInlineCode(line), line);
      });
    });

    suite("when the line has one inline code span", () => {
      const line = getLine("Call the `doSomething()` function.");
      const stripped = stripInlineCode(line);

      test("blanks out the contents of the code span", () => {
        assert.equal(stripped.text, "Call the                 function.");
      });

      test("keeps the same length as the original line", () => {
        assert.equal(stripped.text.length, line.text.length);
      });

      test("keeps the line number and range", () => {
        assert.equal(stripped.lineNumber, line.lineNumber);
        assert.equal(stripped.range.start.character, line.range.start.character);
        assert.equal(stripped.range.end.character, line.range.end.character);
      });
    });

    suite("when the line has more than one inline code span", () => {
      const line = getLine("Use `a.b` and then `c.d` to finish.");
      const stripped = stripInlineCode(line);

      test("blanks out both spans", () => {
        assert.equal(stripped.text, "Use       and then       to finish.");
      });
    });

    suite("when the line has an unmatched backtick", () => {
      const line = getLine("This has a stray ` backtick with no pair.");

      test("leaves the line unchanged", () => {
        assert.equal(stripInlineCode(line).text, line.text);
      });
    });
  });

  suite("stripLinkUrls", () => {
    suite("when the line has no links", () => {
      const line = getLine("This is a plain sentence.");

      test("returns the line unchanged", () => {
        assert.equal(stripLinkUrls(line), line);
      });
    });

    suite("when the line has one link", () => {
      const line = getLine("Read the [docs](https://example.com/docs) for more.");
      const stripped = stripLinkUrls(line);

      test("blanks out the URL but keeps the link text", () => {
        assert.equal(
          stripped.text,
          "Read the [docs]                           for more."
        );
      });

      test("keeps the same length as the original line", () => {
        assert.equal(stripped.text.length, line.text.length);
      });

      test("keeps the line number and range", () => {
        assert.equal(stripped.lineNumber, line.lineNumber);
        assert.equal(stripped.range.start.character, line.range.start.character);
        assert.equal(stripped.range.end.character, line.range.end.character);
      });
    });

    suite("when the line has more than one link", () => {
      const line = getLine(
        "See [this](https://a.com) and [that](https://b.com) link."
      );
      const stripped = stripLinkUrls(line);

      test("blanks out both URLs", () => {
        assert.equal(
          stripped.text,
          "See [this]                and [that]                link."
        );
      });
    });

    suite("when the line has parentheses that aren't a link URL", () => {
      const line = getLine("This has (a parenthetical) but no link.");

      test("leaves the line unchanged", () => {
        assert.equal(stripLinkUrls(line).text, line.text);
      });
    });

    suite("when the line has an unclosed link", () => {
      const line = getLine("This is a broken [link](url with no closing paren.");

      test("leaves the line unchanged", () => {
        assert.equal(stripLinkUrls(line).text, line.text);
      });
    });
  });

  suite("getSentences", () => {
    suite("when each line is a complete sentence", () => {
      const lines = getLinesForDocument([
        getLine(COMPLETE_SENTENCE),
        getLine(COMPLETE_SENTENCE),
        getLine(COMPLETE_SENTENCE),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("returns the same number of sentences as lines", () => {
        assert.equal(sentences.length, lines.length);
      });

      test("each sentence contains a single line", () => {
        const sentenceLineCounts = sentences.map((s) => {
          return s.length;
        });
        assert(
          sentenceLineCounts.every((c) => {
            return c === 1;
          })
        );
      });

      test("each sentence has a different line number", () => {
        const sentenceLineNumbers = sentences.flat().map((s) => {
          return s.lineNumber;
        });

        assert.equal(
          new Set(sentenceLineNumbers).size,
          sentenceLineNumbers.length
        );
      });
    });

    suite("when there are two sentences in a single line", () => {
      const lines = getLinesForDocument([
        getLine(`${COMPLETE_SENTENCE} ${COMPLETE_SENTENCE}`),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("returns two sentences", () => {
        assert.equal(sentences.length, 2);
      });

      test("they have the same line number", () => {
        const sentenceLineNumbers = sentences.flat().map((s) => {
          return s.lineNumber;
        });
        assert.equal(new Set(sentenceLineNumbers).size, 1);
      });

      test("they don't overlap", () => {
        const first = sentences.flat()[0];
        const second = sentences.flat()[1];

        assert(first.range.end.character < second.range.start.character);
      });
    });

    suite("when a single sentence spans two lines", () => {
      const lines = getLinesForDocument([
        getLine(SENTENCE_WITH_NO_ENDS),
        getLine("the end of the sentence."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("returns one sentence", () => {
        assert.equal(sentences.length, 1);
      });

      test("the sentence has two lines", () => {
        assert.equal(sentences[0].length, 2);
      });

      suite("and another sentence starts on the same line", () => {
        const lines = getLinesForDocument([
          getLine(SENTENCE_WITH_NO_ENDS),
          getLine("the end of the sentence. And the start of another"),
          getLine("which finishes here."),
        ]);
        const document = buildDocument(lines);
        const sentences = getSentences(document);

        test("returns two sentences", () => {
          assert.equal(sentences.length, 2);
        });

        test("each sentence spans two different lines", () => {
          sentences.forEach((s) => {
            assert.equal(s.length, 2);
            assert(s[0].lineNumber !== s[1].lineNumber);
          });
        });
      });
    });

    suite("when there is a code block in the document", () => {
      const lines = getLinesForDocument([
        getLine("This is a sentence."),
        getLine("```bash"),
        getLine("ls -la ."),
        getLine("```"),
        getLine("This is another sentence."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("doesn't include the code block in sentences", () => {
        assert.equal(sentences.length, 2);
      });

      suite(
        "when the line before the code block doesn't end in a full stop",
        () => {
          const lines = getLinesForDocument([
            getLine("This is a code block:"),
            getLine("```bash"),
            getLine("ls -la ."),
            getLine("```"),
            getLine("This is another sentence."),
          ]);
          const document = buildDocument(lines);
          const sentences = getSentences(document);

          test("ends the sentence at the start of the code block", () => {
            assert.equal(sentences.length, 2);
          });
        }
      );
    });

    suite("when there is an inline code span in a sentence", () => {
      const lines = getLinesForDocument([
        getLine("Call the `a.b.c()` method to finish."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("doesn't split the sentence on full stops inside the code span", () => {
        assert.equal(sentences.length, 1);
      });

      test("the sentence still ends at the real full stop", () => {
        assert.equal(sentences[0][0].range.end.character, lines[0].text.length);
      });
    });

    suite("when a line is entirely an inline code span", () => {
      const lines = getLinesForDocument([
        getLine("This is a sentence."),
        getLine("`entirely.code.here`"),
        getLine("This is another sentence."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("treats the code-only line like a blank line", () => {
        assert.equal(sentences.length, 2);
      });
    });

    suite("when there is a heading in the document", () => {
      const lines = getLinesForDocument([
        getLine("This is a sentence."),
        getLine("## A Heading"),
        getLine("This is another sentence."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("doesn't include the heading in the sentences", () => {
        assert.equal(sentences.length, 2);
      });

      test("neither sentence contains the heading's line", () => {
        const lineNumbers = sentences.flat().map((l) => l.lineNumber);
        assert(!lineNumbers.includes(1));
      });
    });

    suite("when a heading has a level-1 through level-6 marker", () => {
      test("excludes a level-1 heading", () => {
        const lines = getLinesForDocument([
          getLine("# Top Level Heading"),
          getLine("This is a sentence."),
        ]);
        const sentences = getSentences(buildDocument(lines));
        assert.equal(sentences.length, 1);
        assert.equal(sentences[0][0].lineNumber, 1);
      });

      test("excludes a level-6 heading", () => {
        const lines = getLinesForDocument([
          getLine("###### Deeply Nested Heading"),
          getLine("This is a sentence."),
        ]);
        const sentences = getSentences(buildDocument(lines));
        assert.equal(sentences.length, 1);
        assert.equal(sentences[0][0].lineNumber, 1);
      });
    });

    suite("when a line starts with '#' but isn't a heading", () => {
      const lines = getLinesForDocument([
        getLine("#hashtag is not a heading."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("still treats it as a normal sentence", () => {
        assert.equal(sentences.length, 1);
        assert.equal(sentences[0][0].lineNumber, 0);
      });
    });

    suite("when there is a markdown link in a sentence", () => {
      const lines = getLinesForDocument([
        getLine("Read the [docs](https://example.com/a.b.c) for more."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("doesn't split the sentence on full stops inside the URL", () => {
        assert.equal(sentences.length, 1);
      });

      test("keeps the link text as part of the sentence", () => {
        assert(sentences[0][0].text.includes("[docs]"));
      });
    });

    suite("when there is an empty line in the document", () => {
      const lines = getLinesForDocument([
        getLine("This is a sentence without a full stop"),
        getLine(""),
        getLine("This is another sentence."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("ends a sentence on an empty line", () => {
        assert.equal(sentences.length, 2);
        assert.equal(sentences[0].length, 1);
        assert.equal(sentences[0][0].lineNumber, 0);
        assert.equal(sentences[1][0].lineNumber, 2);
      });
    });

    suite("when there is a bulleted list in the document", () => {
      const lines = getLinesForDocument([
        getLine("This is a list:"),
        getLine(" - list item 1"),
        getLine(" - list item 2"),
        getLine("This is another sentence."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("ends the sentence at the start of the list", () => {
        assert.equal(sentences.length, 4);
      });
    });

    suite("when markdown affects where sentences start and end", () => {
      const textOf = (...lines: string[]) =>
        getSentences(
          buildDocument(getLinesForDocument(lines.map((l) => getLine(l))))
        ).map((sentence) => sentence.map((line) => line.text));

      test("splits a line that contains a spaced hyphen", () => {
        assert.deepEqual(textOf("We ran - twice - a test. It failed."), [
          ["We ran - twice - a test."],
          ["It failed."],
        ]);
      });

      test("treats every kind of list item as separate", () => {
        assert.deepEqual(
          textOf("- one", "* two", "+ three", "1. four", "2) five"),
          [["- one"], ["* two"], ["+ three"], ["1. four"], ["2) five"]]
        );
      });

      test("splits a list item that contains several sentences", () => {
        assert.deepEqual(textOf("1. Open it. Then edit", "Next line"), [
          ["1. Open it."],
          ["Then edit"],
          ["Next line"],
        ]);
      });

      test("ignores trailing whitespace after a sentence", () => {
        assert.deepEqual(textOf("One line.  ", "Another line."), [
          ["One line."],
          ["Another line."],
        ]);
      });

      test("ignores indented and tilde code blocks", () => {
        assert.deepEqual(
          textOf("  ```js", "  code", "  ```", "~~~", "```", "~~~", "Text."),
          [["Text."]]
        );
      });

      test("ignores a code block that starts in a list item", () => {
        assert.deepEqual(textOf("- ```js", "  code", "  ```", "Text."), [
          ["Text."],
        ]);
      });

      test("doesn't treat an inline code span as a code block", () => {
        assert.deepEqual(textOf("```code``` first.", "Second."), [
          ["first."],
          ["Second."],
        ]);
      });

      test("ignores front matter at the start of the document", () => {
        assert.deepEqual(textOf("---", "title: A title", "---", "Text."), [
          ["Text."],
        ]);
      });

      test("keeps the text after a rule that isn't front matter", () => {
        assert.deepEqual(textOf("---", "", "Text."), [["---"], ["Text."]]);
      });
    });

    suite("when a sentence starts part way through a line", () => {
      const sentences = getSentences(
        buildDocument([getLine("We tested it. But it failed.")])
      );

      test("its range starts at its first word", () => {
        assert.equal(sentences[1][0].text, "But it failed.");
        assert.equal(sentences[1][0].range.start.character, 14);
      });
    });

    suite("when a sentence ends with an exclamation mark", () => {
      const lines = getLinesForDocument([getLine("This is exciting!")]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("returns one sentence", () => {
        assert.equal(sentences.length, 1);
      });
    });

    suite("when a sentence ends with a question mark", () => {
      const lines = getLinesForDocument([getLine("Is this a question?")]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("returns one sentence", () => {
        assert.equal(sentences.length, 1);
      });
    });

    suite("when different sentence endings are mixed in one line", () => {
      const lines = getLinesForDocument([
        getLine("Is this a question? Yes! It certainly is."),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("returns three sentences", () => {
        assert.equal(sentences.length, 3);
      });

      test("none of the sentences overlap", () => {
        const flat = sentences.flat();
        assert(flat[0].range.end.character < flat[1].range.start.character);
        assert(flat[1].range.end.character < flat[2].range.start.character);
      });
    });

    suite("when the document ends without a sentence-ending character", () => {
      const lines = getLinesForDocument([
        getLine("This is a complete sentence."),
        getLine("This last sentence has no full stop"),
      ]);
      const document = buildDocument(lines);
      const sentences = getSentences(document);

      test("still includes the last sentence", () => {
        assert.equal(sentences.length, 2);
        assert.equal(sentences[1][0].lineNumber, 1);
      });
    });

    suite(
      "when the document ends mid-sentence across multiple lines",
      () => {
        const lines = getLinesForDocument([
          getLine("This sentence starts here"),
          getLine("and carries on to the last line"),
        ]);
        const document = buildDocument(lines);
        const sentences = getSentences(document);

        test("returns one sentence containing both lines", () => {
          assert.equal(sentences.length, 1);
          assert.equal(sentences[0].length, 2);
        });
      }
    );
  });
});
