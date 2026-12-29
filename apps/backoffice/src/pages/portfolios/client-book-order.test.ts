import { describe, expect, it } from "vitest";

import { latestFirst } from "./client-book-order";

const client = (name: string, latestAt: string | null) => ({ name, latestAt });

describe("the Client Book's order", () => {
  it("puts the client last given or last opened first, whatever they hold", () => {
    const sent = [client("Biggest", "2026-11-02T06:51:43.841859Z"), client("Opened", "2026-12-29T10:33:24.1Z"), client("Given", "2026-12-29T10:26:25Z")];
    expect(latestFirst(sent).map((one) => one.name)).toEqual(["Opened", "Given", "Biggest"]);
  });

  it("keeps the order sent for those with neither, below the rest, and leaves the list it was given alone", () => {
    const sent = [client("Big", null), client("Small", null), client("Given", "2026-12-01T00:00:00Z")];
    expect(latestFirst(sent).map((one) => one.name)).toEqual(["Given", "Big", "Small"]);
    expect(sent.map((one) => one.name)).toEqual(["Big", "Small", "Given"]);
  });
});
