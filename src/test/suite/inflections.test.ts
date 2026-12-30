import assert from "assert";

import { inflectVerb, pluralize, VERB_FORMS } from "../../inflections";

suite("inflections.ts", () => {
  suite("inflectVerb", () => {
    const inflect = (verb: string) =>
      VERB_FORMS.map((form) => inflectVerb(verb, form));

    test("adds regular endings", () => {
      assert.deepEqual(inflect("obtain"), [
        ["obtains"],
        ["obtained"],
        ["obtaining"],
      ]);
    });

    test("drops a silent 'e'", () => {
      assert.deepEqual(inflect("use"), [["uses"], ["used"], ["using"]]);
      assert.deepEqual(inflect("agree"), [["agrees"], ["agreed"], ["agreeing"]]);
    });

    test("only changes a 'y' after a consonant", () => {
      assert.deepEqual(inflect("modify"), [
        ["modifies"],
        ["modified"],
        ["modifying"],
      ]);
      assert.deepEqual(inflect("employ"), [
        ["employs"],
        ["employed"],
        ["employing"],
      ]);
    });

    test("adds 'es' after a hissing sound", () => {
      ["possess", "finish", "watch"].forEach((verb) => {
        assert.deepEqual(inflectVerb(verb, "s"), [`${verb}es`]);
      });
    });

    test("uses irregular forms, including a separate past participle", () => {
      assert.deepEqual(inflect("give"), [
        ["gives"],
        ["gave", "given"],
        ["giving"],
      ]);
    });

    test("only changes the first word of a phrase", () => {
      assert.deepEqual(inflect("put in place"), [
        ["puts in place"],
        ["put in place"],
        ["putting in place"],
      ]);
    });
  });

  suite("pluralize", () => {
    test("makes a noun plural", () => {
      assert.equal(pluralize("requirement"), "requirements");
      assert.equal(pluralize("methodology"), "methodologies");
      assert.equal(pluralize("time period"), "time periods");
    });
  });
});
