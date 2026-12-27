import { describe, expect, it } from "vitest";
import { isTrust, kindOfClient } from "./client-kind";

describe("kindOfClient", () => {
  it("names a trust Trust, sent as a mark on an entity or as its own type", () => {
    expect(kindOfClient({ clientType: "ENTITY", trust: true } as { clientType: string })).toBe("Trust");
    expect(kindOfClient({ clientType: "TRUST" })).toBe("Trust");
  });

  it("leaves an entity and an individual as they were", () => {
    expect(kindOfClient({ clientType: "ENTITY", trust: false } as { clientType: string })).toBe("Entity");
    expect(kindOfClient({ clientType: "ENTITY" })).toBe("Entity");
    expect(kindOfClient({ clientType: "INDIVIDUAL" })).toBe("Individual");
  });

  it("is no trust when there is nobody yet", () => {
    expect(isTrust(undefined)).toBe(false);
    expect(isTrust(null)).toBe(false);
  });
});
