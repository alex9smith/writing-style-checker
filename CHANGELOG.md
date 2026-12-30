# Change Log

## 2.6.0

- Flag minimizing words like "simply" and "obviously", which make something sound easier than it may be. Turn this off with the `writingStyleChecker.enableMinimizingWords` setting
- Flag complex words whatever their ending, such as "utilizes" and "utilized", and suggest replacements with the same ending
- Flag British spellings of complex words, such as "utilise"
- Flag passive voice with irregular verbs, such as "was written", and with an adverb before the verb, such as "is automatically created"
- Flag qualifying phrases typed with a curly apostrophe
- Fix quick fixes that replaced a word with "omit", "begin or start" or "or show"
- Fix false positives where "is indeed" was flagged as passive voice, and "For example" and questions like "How does it work?" were flagged for starting with a conjunction

## 2.5.0

- Require VS Code 1.125 or later
- Fix a crash that stopped a document from being checked if one line contained thousands of sentences

## 2.4.0

- Check documents much faster, and wait for a pause in typing instead of checking on every keystroke
- Only end a sentence at a `.`, `!` or `?` that's followed by whitespace or the end of the line, and ignore common abbreviations, so "3.14", "example.com", "e.g." and "..." no longer split a sentence
- Recognize `*`, `+` and numbered lists, split list items that contain several sentences, and no longer treat a line containing " - " as a list item
- Ignore YAML front matter, `~~~` code blocks and indented fenced code blocks
- Flag conjunctions at the start of every sentence, not just sentences at the start of a line
- Flag passive voice at the end of a sentence, such as "The door was closed."
- Fix the position of passive voice warnings when an earlier word contains the same letters, such as the "is" in "This is closed"
- Fix a false positive where a short sentence containing a long link or inline code was flagged as hard to read
- Only flag the longest phrase when one complex phrase contains another, so "readily apparent" is no longer flagged twice

## 2.3.0

- Find every occurrence of a complex word, adverb or qualifying word in a sentence, not just the first
- Curate the complex words list: remove an entry that wasn't actually complex, fix a couple of nonsensical suggested replacements, and fix a typo in one of the dictionary keys
- Remove four conjunctive adverbs ("alternatively", "consequently", "exclusively", "previously") from the adverbs list, since they're already handled by the complex words check with a real suggested replacement
- Add settings to turn off any of the six style rules individually
- Add a quick fix for complex words that replaces the flagged text with a suggested alternative

## 2.2.0

- Detect complex words, adverbs and qualifying words across whole sentences instead of one line at a time, so multi-word phrases split across a line break (e.g. "a number" at the end of one line, "of things" at the start of the next) are no longer missed
- Ignore markdown headings, so heading text is no longer analyzed as prose
- Ignore the URL part of markdown links, so a full stop or word inside a link's URL no longer affects sentence detection or triggers diagnostics
- Add explanations for each style rule to the README

## 2.1.0

- Curate the adverb list to remove words that aren't actually adverbs (names, nouns, adjectives, verbs and place names that happened to end in "-ly")
- Match complex words and qualifying words as whole words too, so words like "department" and "justice" are no longer flagged for containing "depart" or "just"
- Fix a false positive where words like "red", "naked" and "wicked" were flagged as passive voice for ending in "-ed"
- Ignore inline code spans (`` `like this` ``) when checking for style issues, so code identifiers and full stops inside code no longer trigger diagnostics or break sentence detection

## 2.0.0

- Refactor sentence parsing for clarity and fix two bugs: a sentence at the very end of a document with no trailing full stop, blank line, etc. was silently dropped, and splitting a line with two or more sentence ends could produce incorrect sentence text
- Recognize `!` and `?` as sentence endings, not just `.`
- Only flag adverbs that match as whole words, so words like "naturally" are no longer incorrectly flagged for containing "ally"
- Add a GitHub Action to run the test suite on push and pull request
- Update to Node.js 24 and upgrade all dependencies to their latest versions

## 1.2.0

- Change sentence classification. Hard sentences must now be more than 10 words long, and very hard sentences must be at least 15 words long.

## 1.1.0

- Only run against Markdown files
- Improve sentence end detection. Now finishes the current sentence when it finds an empty line, a bulleted list or the start of a code block

## 1.0.0

- Initial release
