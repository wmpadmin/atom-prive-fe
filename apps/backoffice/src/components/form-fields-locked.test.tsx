import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TextField } from "./form-fields";

describe("a box the agreement fills (13 Dec 2026)", () => {
  it("shows its answer and can't be typed into", () => {
    const drawn = (locked: boolean) => renderToStaticMarkup(
      <TextField id="holders[0].residentialAddress.line1" label="Address Line 1" value="Villa 12" onChange={() => {}}
        field={() => ({ onBlur: () => {}, locked })} />);
    expect(drawn(true)).toContain('value="Villa 12"');
    expect(drawn(true)).toMatch(/<input[^>]*\sdisabled=""/);
    expect(drawn(false)).not.toMatch(/<input[^>]*\sdisabled=""/);
  });
});
