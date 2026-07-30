# Change Log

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
