import { describe, expect, it } from "vitest";
import { afterKeystroke } from "./override-keystroke";

describe("the keystroke held by Override what was saved?, made after Yes (15 Dec 2026)", () => {
  it("puts the typed letter where the caret was", () => {
    expect(afterKeystroke("Engineer", 8, 8, "insertText", "s")).toEqual({ value: "Engineers", caret: 9 });
    expect(afterKeystroke("Enginer", 5, 5, "insertText", "e")).toEqual({ value: "Engineer", caret: 6 });
  });

  it("types or pastes over the chosen text", () => {
    expect(afterKeystroke("Managing Director", 0, 8, "insertFromPaste", "Finance")).toEqual({ value: "Finance Director", caret: 7 });
  });

  it("deletes the character before or after the caret, or the chosen text", () => {
    expect(afterKeystroke("Director", 8, 8, "deleteContentBackward", null)).toEqual({ value: "Directo", caret: 7 });
    expect(afterKeystroke("Director", 0, 0, "deleteContentForward", null)).toEqual({ value: "irector", caret: 0 });
    expect(afterKeystroke("Managing Director", 8, 17, "deleteContentBackward", null)).toEqual({ value: "Managing", caret: 8 });
  });

  it("does nothing where there is nothing to delete, or for a move it doesn't know", () => {
    expect(afterKeystroke("Director", 0, 0, "deleteContentBackward", null)).toBeNull();
    expect(afterKeystroke("Director", 8, 8, "deleteContentForward", null)).toBeNull();
    expect(afterKeystroke("Director", 8, 8, "deleteWordBackward", null)).toBeNull();
    expect(afterKeystroke("Director", 8, 8, "insertText", null)).toBeNull();
  });

  it("keeps a caret past the end inside the text", () => {
    expect(afterKeystroke("Dubai", 99, 99, "insertText", "!")).toEqual({ value: "Dubai!", caret: 6 });
  });
});
