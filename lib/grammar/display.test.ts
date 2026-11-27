import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { grammarTitle } from "./display";

describe("grammarTitle", () => {
  it("removes the syllabus sense digit from a title", () => {
    assert.equal(grammarTitle("都1"), "都");
    assert.equal(grammarTitle("和2"), "和");
    assert.equal(grammarTitle("再1"), "再");
    assert.equal(grammarTitle("还1、也"), "还、也");
    assert.equal(grammarTitle("和1、对"), "和、对");
  });

  it("leaves titles without a sense digit alone", () => {
    assert.equal(grammarTitle("把、被"), "把、被");
    assert.equal(grammarTitle("小—、第—"), "小—、第—");
  });

  it("never returns an empty string", () => {
    assert.equal(grammarTitle("1"), "1");
  });
});
