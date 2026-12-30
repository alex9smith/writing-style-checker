import assert from "assert";
import * as vscode from "vscode";

import { getLine, getLinesForDocument } from ".";
import {
  calculateSentenceScore,
  getAdverbs,
  getComplexWords,
  getConjunctionAtStart,
  getDifficultyWarning,
  getFirstWordOfSentence,
  getMinimizingWords,
  getPassiveLanguage,
  getQualifyingWords,
  getSuggestions,
} from "../../style";
import { COMPLEX_WORDS } from "../../constants";
import { stripInlineCode, stripLinkUrls } from "../../parsing";

const SIMPLE_SENTENCE = "This is a simple sentence";
const HARD_SENTENCE =
  "The extension highlights lengthy, complex sentences and common errors; if you see a hard sentence, shorten or split it.";
const VERY_HARD_SENTENCE =
  "If you see a very hard highlight, your sentence is so dense and complicated that your readers will get lost trying to follow its meandering, splitting logic — try editing this sentence to remove the highlight.";

suite("style.ts", () => {
  suite("getFirstWordOfSentence", () => {
    const sentence = [getLine(SIMPLE_SENTENCE)];
    const first = getFirstWordOfSentence(sentence);

    test("returns the first word", () => {
      assert.equal(first, "This");
    });
  });

  suite("getSuggestions", () => {
    suite("when there is one suggestion", () => {
      test("returns the suggestion", () => {
        const suggestions = ["suggestion"];
        assert.equal(getSuggestions(suggestions), "'suggestion'");
      });
    });

    suite("when there are two suggestions", () => {
      test("separates them with 'or'", () => {
        const suggestions = ["suggestion1", "suggestion2"];
        assert.equal(
          getSuggestions(suggestions),
          "'suggestion1' or 'suggestion2'"
        );
      });
    });

    suite("when there are more than two suggestions", () => {
      test("separates them with commas apart from the last one", () => {
        const suggestions = ["suggestion1", "suggestion2", "suggestion3"];
        assert.equal(
          getSuggestions(suggestions),
          "'suggestion1', 'suggestion2' or 'suggestion3'"
        );
      });
    });
  });

  suite("getComplexWords", () => {
    suite("when there are no complex words", () => {
      test("returns an empty array", () => {
        const sentence = [getLine("hello there")];
        const diagnostics = getComplexWords(sentence);
        assert.equal(diagnostics.length, 0);
      });
    });

    suite("when there is one complex word", () => {
      const sentence = [getLine("here's a number of words")];
      const diagnostics = getComplexWords(sentence);

      test("returns an array with one element", () => {
        assert.equal(diagnostics.length, 1);
      });

      test("includes a message", () => {
        assert(diagnostics[0].message.startsWith("Complex. Omit or replace"));
      });

      test("suggests replacements", () => {
        assert(diagnostics[0].message.includes("'many' or 'some'"));
      });

      test("has the correct position", () => {
        assert.equal(diagnostics[0].range.start.character, 7);
        assert.equal(diagnostics[0].range.end.character, 18);
      });
    });

    suite("when there are two complex words", () => {
      const sentence = [
        getLine(
          "a line with a number of words that at this time are too complex"
        ),
      ];
      const diagnostics = getComplexWords(sentence);

      test("returns an array with two elements", () => {
        assert.equal(diagnostics.length, 2);
      });

      test("has correct positions for both", () => {
        assert.equal(diagnostics[0].range.start.character, 12);
        assert.equal(diagnostics[1].range.start.character, 35);
      });
    });

    suite("when a complex phrase contains a shorter complex word", () => {
      test("only flags the longer phrase", () => {
        const diagnostics = getComplexWords([
          getLine("The cause was readily apparent."),
        ]);
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].code, "readily apparent");
      });
    });

    suite("when the same complex word appears twice in a sentence", () => {
      const sentence = [
        getLine("Utilize the tool, then utilize the other tool too."),
      ];
      const diagnostics = getComplexWords(sentence);

      test("flags both occurrences", () => {
        assert.equal(diagnostics.length, 2);
      });

      test("has correct positions for both", () => {
        assert.equal(
          diagnostics[0].range.start.character,
          sentence[0].text.indexOf("Utilize")
        );
        assert.equal(
          diagnostics[1].range.start.character,
          sentence[0].text.indexOf("utilize", sentence[0].text.indexOf("Utilize") + 1)
        );
      });
    });

    suite("when a complex phrase spans two lines", () => {
      const sentence = getLinesForDocument([
        getLine("This uses a number"),
        getLine("of words to explain something simple."),
      ]);
      const diagnostics = getComplexWords(sentence);

      test("still finds the phrase split across the line break", () => {
        assert.equal(diagnostics.length, 1);
      });

      test("the diagnostic starts on the first line", () => {
        assert.equal(diagnostics[0].range.start.line, 0);
        assert.equal(diagnostics[0].range.start.character, sentence[0].text.indexOf("a number"));
      });

      test("the diagnostic ends on the second line", () => {
        assert.equal(diagnostics[0].range.end.line, 1);
        assert.equal(diagnostics[0].range.end.character, "of".length);
      });
    });

    suite("when a word contains a complex word as a substring", () => {
      test("does not flag 'department' for containing 'depart'", () => {
        assert.equal(
          getComplexWords([getLine("She works in the department")]).length,
          0
        );
      });

      test("does not flag 'employee' for containing 'employ'", () => {
        assert.equal(
          getComplexWords([getLine("The employee arrived early")]).length,
          0
        );
      });

      test("does not flag 'possession' for containing 'possess'", () => {
        assert.equal(
          getComplexWords([getLine("It was in her possession")]).length,
          0
        );
      });

      test("does not double-flag 'requirement' for also containing 'require'", () => {
        const diagnostics = getComplexWords([getLine("This is a requirement")]);
        assert.equal(diagnostics.length, 1);
      });
    });

    suite("when a complex word appears inside an inline code span", () => {
      test("does not flag it once the code span is stripped", () => {
        const sentence = [
          stripInlineCode(getLine("Call `utilize()` to do the work.")),
        ];
        assert.equal(getComplexWords(sentence).length, 0);
      });

      test("would otherwise be flagged if the code span weren't stripped", () => {
        const sentence = [getLine("Call `utilize()` to do the work.")];
        assert.equal(getComplexWords(sentence).length, 1);
      });
    });

    suite("when a word has British and American spellings", () => {
      test("suggests the same replacements for both", () => {
        [
          ["authorise", "authorize"],
          ["endeavour", "endeavor"],
          ["finalise", "finalize"],
          ["is authorised to", "is authorized to"],
          ["minimise", "minimize"],
          ["prioritise", "prioritize"],
          ["strategise", "strategize"],
          ["utilisation", "utilization"],
          ["utilise", "utilize"],
        ].forEach(([british, american]) => {
          const [diagnostic, ...others] = getComplexWords([getLine(british)]);
          assert.equal(others.length, 0, british);
          assert.equal(diagnostic?.code, british);
          assert.deepEqual(COMPLEX_WORDS[british], COMPLEX_WORDS[american]);
        });
      });

      test("has a British spelling for every American one", () => {
        Object.keys(COMPLEX_WORDS)
          .filter((word) => /iz(?:e|ed|ation)\b/.test(word))
          .forEach((word) => {
            const british = word.replace(/iz(?=e|ed|ation)/, "is");
            assert(british in COMPLEX_WORDS, british);
          });
      });
    });

    suite("when a word has a different ending", () => {
      test("suggests replacements with the same ending", () => {
        [
          ["It utilizes memory.", "'uses'"],
          ["We utilised memory.", "'used'"],
          ["Try utilizing memory.", "'using'"],
          ["We obtained a key.", "'got'"],
          ["They bestowed it.", "'gave', 'given' or 'awarded'"],
          ["It complies with the rules.", "'follows'"],
          ["Read the requirements.", "'needs' or 'rules'"],
          ["We track purchases.", "'buys' or 'sales'"],
        ].forEach(([text, suggestions]) => {
          assert.deepEqual(
            getComplexWords([getLine(text)]).map((d) => d.message),
            [`Complex. Omit or replace with ${suggestions}.`],
            text
          );
        });
      });

      test("leaves out suggestions that can't have that ending", () => {
        assert.deepEqual(COMPLEX_WORDS["requires"], ["needs"]);
        assert.deepEqual(COMPLEX_WORDS["accompanies"], ["goes with"]);
        assert.deepEqual(COMPLEX_WORDS["purchased"], ["bought"]);
      });

      test("keeps the entries written out by hand", () => {
        assert.deepEqual(COMPLEX_WORDS["require"], ["must", "need"]);
        assert.deepEqual(COMPLEX_WORDS["impacted"], [
          "affected",
          "harmed",
          "changed",
        ]);
      });
    });

    suite("data quality fixes", () => {
      test("does not flag 'aircraft' as a complex word", () => {
        assert.equal(
          getComplexWords([getLine("The aircraft landed safely.")]).length,
          0
        );
      });

      test("suggests omitting 'aforementioned', not replacing it", () => {
        const diagnostics = getComplexWords([
          getLine("The aforementioned rules apply."),
        ]);
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].message, "Complex. Omit it.");
      });

      test("doesn't suggest the unrelated word 'tool' for 'implement'", () => {
        const diagnostics = getComplexWords([
          getLine("We will implement the change."),
        ]);
        assert.equal(diagnostics.length, 1);
        assert(!diagnostics[0].message.includes("'tool'"));
      });

      test("suggests 'begin' and 'start' separately for 'commence'", () => {
        const diagnostics = getComplexWords([getLine("Work will commence.")]);
        assert.equal(diagnostics.length, 1);
        assert.equal(
          diagnostics[0].message,
          "Complex. Omit or replace with 'begin' or 'start'."
        );
      });

      test("only has replacements that can be used as they are", () => {
        Object.entries(COMPLEX_WORDS).forEach(([word, suggestions]) => {
          suggestions.forEach((suggestion) => {
            assert.notEqual(suggestion, "omit", word);
            assert(!/\bor\b.+|.+\bor\b/.test(suggestion), word);
          });
        });
      });

      test("matches 'in some instances' without a trailing space in the phrase", () => {
        const diagnostics = getComplexWords([
          getLine("In some instances this happens."),
        ]);
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].message, "Complex. Omit or replace with 'sometimes'.");
      });

      test("suggests a real replacement word for 'null and void', not a full sentence", () => {
        const diagnostics = getComplexWords([
          getLine("The contract is null and void."),
        ]);
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].message, "Complex. Omit or replace with 'void'.");
      });

      test("suggests a neutral replacement for 'took advantage of', not 'preyed on'", () => {
        const diagnostics = getComplexWords([
          getLine("She took advantage of the discount."),
        ]);
        assert.equal(diagnostics.length, 1);
        assert(!diagnostics[0].message.includes("preyed on"));
      });
    });
  });

  suite("getAdverbs", () => {
    suite("when there are no adverbs", () => {
      test("returns an empty array", () => {
        assert.equal(getAdverbs([getLine("hello there")]).length, 0);
      });
    });
    suite("when there is one adverb", () => {
      const sentence = [getLine("line with the adverb unfortunately")];
      const diagnostics = getAdverbs(sentence);

      test("returns an array with one element", () => {
        assert.equal(diagnostics.length, 1);
      });

      test("includes a message", () => {
        assert.equal(
          diagnostics[0].message,
          "Adverb. Use a forceful verb instead."
        );
      });

      test("has the correct position", () => {
        assert.equal(diagnostics[0].range.start.character, 21);
        assert.equal(diagnostics[0].range.end.character, 34);
      });
    });

    suite("when the same adverb appears twice in a sentence", () => {
      const sentence = [
        getLine("She usually arrives late, but he usually arrives early."),
      ];
      const diagnostics = getAdverbs(sentence);

      test("flags both occurrences of 'usually'", () => {
        const usuallyDiagnostics = diagnostics.filter(
          (d) => d.message === "Adverb. Use a forceful verb instead."
        );
        assert(usuallyDiagnostics.length >= 2);
      });

      test("has correct positions for both occurrences", () => {
        const first = sentence[0].text.indexOf("usually");
        const second = sentence[0].text.indexOf("usually", first + 1);
        const startCharacters = diagnostics.map((d) => d.range.start.character);
        assert(startCharacters.includes(first));
        assert(startCharacters.includes(second));
      });
    });

    suite("when a word contains an adverb as a substring", () => {
      test("does not flag 'naturally' for containing 'ally'", () => {
        assert.equal(getAdverbs([getLine("She spoke naturally")]).length, 0);
      });

      test("does not flag 'really' for containing 'ally'", () => {
        assert.equal(getAdverbs([getLine("It was really good")]).length, 0);
      });

      test("does not flag 'ballyhoo' for containing 'ally'", () => {
        assert.equal(
          getAdverbs([getLine("There was a lot of ballyhoo")]).length,
          0
        );
      });
    });

    suite("when the line contains a whole-word adverb next to a similar longer word", () => {
      const sentence = [getLine("She spoke naturally and usually made sense")];
      const diagnostics = getAdverbs(sentence);

      test("only flags the whole-word adverb, not 'naturally'", () => {
        assert.equal(diagnostics.length, 1);
        assert.equal(
          diagnostics[0].range.start.character,
          sentence[0].text.indexOf("usually")
        );
      });
    });

    suite("when the line contains words that end in '-ly' but aren't adverbs", () => {
      test("does not flag names ending in '-ly'", () => {
        assert.equal(
          getAdverbs([getLine("Sally and Kelly went to the shop")]).length,
          0
        );
      });

      test("does not flag nouns ending in '-ly'", () => {
        assert.equal(
          getAdverbs([getLine("My family ate jelly at the assembly")]).length,
          0
        );
      });

      test("does not flag adjectives ending in '-ly'", () => {
        assert.equal(
          getAdverbs([getLine("The friendly, silly, ugly dog was lonely")]).length,
          0
        );
      });

      test("does not flag verbs ending in '-ly'", () => {
        assert.equal(
          getAdverbs([
            getLine("Please reply and apply to comply with the rules"),
          ]).length,
          0
        );
      });

      test("does not flag place names ending in '-ly'", () => {
        assert.equal(getAdverbs([getLine("We visited Italy in July")]).length, 0);
      });

      test("does not flag conjunctive adverbs, since they're already covered by getComplexWords", () => {
        assert.equal(
          getAdverbs([getLine("Consequently, the plan changed.")]).length,
          0
        );
        assert.equal(
          getAdverbs([getLine("Alternatively, we could wait.")]).length,
          0
        );
        assert.equal(
          getAdverbs([getLine("This is exclusively for members.")]).length,
          0
        );
        assert.equal(
          getAdverbs([getLine("Previously, this worked differently.")]).length,
          0
        );
      });
    });

    suite("when an adverb appears inside an inline code span", () => {
      test("does not flag it once the code span is stripped", () => {
        const sentence = [
          stripInlineCode(
            getLine("Set the flag to `only` allow one connection.")
          ),
        ];
        assert.equal(getAdverbs(sentence).length, 0);
      });

      test("would otherwise be flagged if the code span weren't stripped", () => {
        const sentence = [
          getLine("Set the flag to `only` allow one connection."),
        ];
        assert.equal(getAdverbs(sentence).length, 1);
      });
    });
  });

  suite("getQualifyingWords", () => {
    suite("when there are no qualifying words", () => {
      test("returns an empty array", () => {
        assert.equal(getQualifyingWords([getLine("hello there")]).length, 0);
      });
    });
    suite("when there is one qualifying word", () => {
      const sentence = [getLine("line with the qualifier perhaps")];
      const diagnostics = getQualifyingWords(sentence);

      test("returns an array with one element", () => {
        assert.equal(diagnostics.length, 1);
      });

      test("includes a message", () => {
        assert.equal(
          diagnostics[0].message,
          "Qualifier. Be bold, don't hedge."
        );
      });

      test("has the correct position", () => {
        assert.equal(diagnostics[0].range.start.character, 24);
        assert.equal(diagnostics[0].range.end.character, 31);
      });
    });

    suite("when the same qualifying word appears twice in a sentence", () => {
      const sentence = [
        getLine("Maybe we should go, or maybe we should stay."),
      ];
      const diagnostics = getQualifyingWords(sentence);

      test("flags both occurrences", () => {
        assert.equal(diagnostics.length, 2);
      });

      test("has correct positions for both", () => {
        const first = sentence[0].text.toLowerCase().indexOf("maybe");
        const second = sentence[0].text.toLowerCase().indexOf("maybe", first + 1);
        assert.equal(diagnostics[0].range.start.character, first);
        assert.equal(diagnostics[1].range.start.character, second);
      });
    });

    suite("when a qualifying phrase spans two lines", () => {
      const sentence = getLinesForDocument([
        getLine("I don't"),
        getLine("believe this will work."),
      ]);
      const diagnostics = getQualifyingWords(sentence);

      test("still finds the phrase split across the line break", () => {
        assert.equal(diagnostics.length, 1);
      });

      test("the diagnostic spans both lines", () => {
        assert.equal(diagnostics[0].range.start.line, 0);
        assert.equal(diagnostics[0].range.end.line, 1);
      });
    });

    suite("when a word contains a qualifying word as a substring", () => {
      test("flags a phrase with a straight or curly apostrophe", () => {
        ["I don't think it works.", "I don\u2019t think it works."].forEach(
          (text) => {
            const diagnostics = getQualifyingWords([getLine(text)]);
            assert.equal(diagnostics.length, 1, text);
            assert.equal(diagnostics[0].range.end.character, 13);
          }
        );
      });

      test("does not flag 'justice' for containing 'just'", () => {
        assert.equal(
          getQualifyingWords([getLine("We seek justice for everyone")]).length,
          0
        );
      });

      test("does not flag 'adjust' for containing 'just'", () => {
        assert.equal(
          getQualifyingWords([getLine("Please adjust the settings")]).length,
          0
        );
      });

      test("does not flag 'justify' for containing 'just'", () => {
        assert.equal(
          getQualifyingWords([getLine("You don't need to justify it")]).length,
          0
        );
      });
    });

    suite("when the line contains a whole-word qualifier next to a similar longer word", () => {
      const sentence = [
        getLine("It was just an adjustment, not an injustice"),
      ];
      const diagnostics = getQualifyingWords(sentence);

      test("only flags the whole-word qualifier, not 'adjustment' or 'injustice'", () => {
        assert.equal(diagnostics.length, 1);
        assert.equal(
          diagnostics[0].range.start.character,
          sentence[0].text.indexOf("just")
        );
      });
    });

    suite("when a qualifying word appears inside an inline code span", () => {
      test("does not flag it once the code span is stripped", () => {
        const sentence = [
          stripInlineCode(getLine("Run the `maybe` flag before deploying.")),
        ];
        assert.equal(getQualifyingWords(sentence).length, 0);
      });

      test("would otherwise be flagged if the code span weren't stripped", () => {
        const sentence = [getLine("Run the `maybe` flag before deploying.")];
        assert.equal(getQualifyingWords(sentence).length, 1);
      });
    });
  });

  suite("calculateSentenceScore", () => {
    test("scores an empty sentence 0", () => {
      assert.equal(calculateSentenceScore([getLine("")]), 0);
    });

    test("scores a simple sentence below 10", () => {
      assert(calculateSentenceScore([getLine(SIMPLE_SENTENCE)]) < 10);
    });

    test("scores a hard sentence above 10 and less than or equal to 14", () => {
      const score = calculateSentenceScore([getLine(HARD_SENTENCE)]);
      assert(10 < score);
      assert(score <= 14);
    });

    test("scores a very hard sentence above 14", () => {
      const score = calculateSentenceScore([getLine(VERY_HARD_SENTENCE)]);
      assert(14 < score);
    });
  });

  suite("getDifficultyWarning", () => {
    suite("for a simple sentence", () => {
      const diagnostics = getDifficultyWarning([getLine(SIMPLE_SENTENCE)]);

      test("does not return a diagnostic", () => {
        assert.equal(diagnostics.length, 0);
      });
    });

    suite("for a short sentence with a long URL", () => {
      const sentence = [
        stripLinkUrls(
          getLine(
            "See [the docs](https://example.com/a/very/long/path/to/some/page) now."
          )
        ),
      ];

      test("does not return a diagnostic", () => {
        assert.equal(getDifficultyWarning(sentence).length, 0);
      });
    });

    suite("for a hard sentence", () => {
      const diagnostics = getDifficultyWarning([getLine(HARD_SENTENCE)]);

      test("returns an information diagnostic", () => {
        assert.equal(diagnostics.length, 1);
        assert.equal(
          diagnostics[0].severity,
          vscode.DiagnosticSeverity.Information
        );
      });
    });

    suite("for a very hard sentence", () => {
      const diagnostics = getDifficultyWarning([getLine(VERY_HARD_SENTENCE)]);

      test("returns a warning diagnostic", () => {
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].severity, vscode.DiagnosticSeverity.Warning);
      });
    });

  });

  suite("getPassiveLanguage", () => {
    suite("when there is no passive language in a sentence", () => {
      test("returns an empty array", () => {
        const sentence = [getLine(SIMPLE_SENTENCE)];
        const diagnostics = getPassiveLanguage(sentence);

        assert.equal(diagnostics.length, 0);
      });
    });

    suite("when there is one use of passive language", () => {
      const sentence = [
        getLine("This sentence should be marked for passive language."),
      ];
      const diagnostics = getPassiveLanguage(sentence);

      test("returns one diagnostic", () => {
        assert.equal(diagnostics.length, 1);
      });

      test("the diagnostic has the correct range", () => {
        assert.equal(diagnostics[0].range.start.line, sentence[0].lineNumber);
        assert.equal(diagnostics[0].range.start.character, 21);
        assert.equal(diagnostics[0].range.end.character, 30);
      });
    });

    suite("when an earlier word contains the passive words", () => {
      const diagnostics = getPassiveLanguage([getLine("This is closed now")]);

      test("the diagnostic starts at the whole word", () => {
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].range.start.character, 5);
        assert.equal(diagnostics[0].range.end.character, 14);
      });
    });

    suite("when passive language ends the sentence", () => {
      test("flags it whatever the punctuation", () => {
        [
          "The door was closed.",
          "The door was closed!",
          "Was it known to be closed?",
          "The door was closed...",
          "(The door was closed.)",
        ].forEach((text) => {
          assert.equal(getPassiveLanguage([getLine(text)]).length, 1, text);
        });
      });

      test("still ignores words that aren't verbs", () => {
        assert.equal(getPassiveLanguage([getLine("The car is red.")]).length, 0);
      });
    });

    suite("when the verb is irregular", () => {
      test("flags it", () => {
        [
          "The file was written by the tool.",
          "The app is built with npm.",
          "The emails were sent.",
        ].forEach((text) => {
          assert.equal(getPassiveLanguage([getLine(text)]).length, 1, text);
        });
      });

      test("does not flag adjectives that look the same", () => {
        ["The link is broken.", "The file is gone."].forEach((text) => {
          assert.equal(getPassiveLanguage([getLine(text)]).length, 0, text);
        });
      });
    });

    suite("when there's an adverb before the verb", () => {
      test("flags the whole phrase", () => {
        const diagnostics = getPassiveLanguage([
          getLine("The file is automatically created."),
        ]);
        assert.equal(diagnostics.length, 1);
        assert.equal(diagnostics[0].range.start.character, 9);
        assert.equal(diagnostics[0].range.end.character, 34);
      });

      test("flags irregular verbs too", () => {
        const sentence = [getLine("It was recently rewritten in Go.")];
        assert.equal(getPassiveLanguage(sentence).length, 1);
      });

      test("does not flag it without a verb after the adverb", () => {
        ["It is really red.", "It is friendly.", "It is, sadly, closed."].forEach(
          (text) => {
            assert.equal(getPassiveLanguage([getLine(text)]).length, 0, text);
          }
        );
      });

      test("does not flag it when inline code separates the words", () => {
        const sentence = [
          stripInlineCode(getLine("The type is usually `Foo` based on that")),
        ];
        assert.equal(getPassiveLanguage(sentence).length, 0);
      });
    });

    suite("when inline code separates the words", () => {
      test("returns an empty array", () => {
        const sentence = [
          stripInlineCode(getLine("The type is `Foo` based on that")),
        ];
        assert.equal(getPassiveLanguage(sentence).length, 0);
      });
    });

    suite("when passive language spans two lines", () => {
      const sentence = getLinesForDocument([
        getLine("This sentence should be "),
        getLine("marked for passive language."),
      ]);
      const diagnostics = getPassiveLanguage(sentence);

      test("returns one diagnostic", () => {
        assert.equal(diagnostics.length, 1);
      });

      test("the diagnostic range spans two lines", () => {
        assert.equal(diagnostics[0].range.start.line, 0);
        assert.equal(diagnostics[0].range.start.character, 21);
        assert.equal(diagnostics[0].range.end.line, 1);
        assert.equal(diagnostics[0].range.end.character, 6);
      });
    });

    suite("when there's two uses of passive language", () => {
      const sentence = getLinesForDocument([
        getLine("This sentence should be marked for passive language."),
        getLine("This sentence also should be marked for passive language."),
      ]);
      const diagnostics = getPassiveLanguage(sentence);

      test("returns two diagnostics", () => {
        assert.equal(diagnostics.length, 2);
      });

      test("the diagnostics are in the correct place", () => {
        assert.equal(diagnostics[0].range.start.line, 0);
        assert.equal(diagnostics[0].range.start.character, 21);
        assert.equal(diagnostics[1].range.start.line, 1);
        assert.equal(diagnostics[1].range.start.character, 26);
      });
    });

    suite("when a word after a passive pre-word ends in '-ed' but isn't a verb", () => {
      test("does not flag 'is red' as passive voice", () => {
        const sentence = [getLine("The car is red")];
        assert.equal(getPassiveLanguage(sentence).length, 0);
      });

      test("does not flag 'is indeed' as passive voice", () => {
        const sentence = [getLine("This is indeed a simple sentence")];
        assert.equal(getPassiveLanguage(sentence).length, 0);
      });

      test("does not flag 'was naked' as passive voice", () => {
        const sentence = [getLine("The room was naked")];
        assert.equal(getPassiveLanguage(sentence).length, 0);
      });

      test("does not flag 'were wicked' as passive voice", () => {
        const sentence = [getLine("Their plans were wicked")];
        assert.equal(getPassiveLanguage(sentence).length, 0);
      });

      test("still flags genuine passive voice in the same sentence", () => {
        const sentence = [
          getLine("The wall is red and this sentence should be marked for passive language."),
        ];
        const diagnostics = getPassiveLanguage(sentence);
        assert.equal(diagnostics.length, 1);
      });
    });
  });

  suite("getMinimizingWords", () => {
    test("returns an empty array when there aren't any", () => {
      assert.equal(getMinimizingWords([getLine(SIMPLE_SENTENCE)]).length, 0);
    });

    test("flags every minimizing word and phrase", () => {
      const diagnostics = getMinimizingWords([
        getLine("Of course, you can simply run it."),
      ]);
      assert.deepEqual(
        diagnostics.map(({ range }) => [
          range.start.character,
          range.end.character,
        ]),
        [
          [0, 9],
          [19, 25],
        ]
      );
      assert.equal(
        diagnostics[0].message,
        "Minimizing. Omit it, since it may not be simple for the reader."
      );
    });

    test("only flags whole words", () => {
      const sentence = [getLine("It fails uneasily and unclearly.")];
      assert.equal(getMinimizingWords(sentence).length, 0);
    });
  });

  suite("getConjunctionAtStart", () => {
    suite("when the first word isn't used as a conjunction", () => {
      test("does not flag 'for example' or 'for instance'", () => {
        ["For example, run the tests.", "For instance, this one."].forEach(
          (text) => {
            assert.equal(getConjunctionAtStart([getLine(text)]).length, 0, text);
          }
        );
      });

      test("does not flag 'for example' split across two lines", () => {
        const sentence = getLinesForDocument([
          getLine("For"),
          getLine("example, run the tests."),
        ]);
        assert.equal(getConjunctionAtStart(sentence).length, 0);
      });

      test("does not flag questions", () => {
        [
          "How does it work?",
          "Why use this?",
          "Where is the config file?",
          "Which version do I need?",
          "**How does it work?**",
          "How does it work?)",
        ].forEach((text) => {
          assert.equal(getConjunctionAtStart([getLine(text)]).length, 0, text);
        });
      });

      test("still flags conjunctions in other sentences", () => {
        [
          "For we tested it.",
          "Which is why it failed.",
          "But how does it work?",
        ].forEach((text) => {
          assert.equal(getConjunctionAtStart([getLine(text)]).length, 1, text);
        });
      });
    });

    suite("when there isn't a conjunction at the start of the sentence", () => {
      test("returns an empty array", () => {
        const sentence = [getLine(SIMPLE_SENTENCE)];
        const diagnostics = getConjunctionAtStart(sentence);
        assert.equal(diagnostics.length, 0);
      });

      suite("when a sentence starts with a conjunction", () => {
        const sentence = [
          getLine("And a sentence that starts with a conjunction."),
        ];
        const diagnostics = getConjunctionAtStart(sentence);

        test("returns one diagnostic", () => {
          assert.equal(diagnostics.length, 1);
          assert.equal(
            diagnostics[0].message,
            "Don't start a sentence with a conjunction."
          );
        });

        test("the diagnostic has the right range", () => {
          assert.equal(diagnostics[0].range.start.line, 0);
          assert.equal(diagnostics[0].range.start.character, 0);
          assert.equal(diagnostics[0].range.end.line, 0);
          assert.equal(diagnostics[0].range.end.character, 3);
        });

        suite("when there is another conjunction in the sentence", () => {
          const sentence = [
            getLine(
              "And a sentence that starts with a conjunction and has another in it."
            ),
          ];
          const diagnostics = getConjunctionAtStart(sentence);

          test("still returns one diagnostic", () => {
            assert.equal(diagnostics.length, 1);
          });
        });
      });
    });
  });
});
