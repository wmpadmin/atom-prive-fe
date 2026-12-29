import type { ManagerToEmail } from "@atomprive/api-client/backoffice";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RebalanceEmailDialog } from "./rebalance-email-dialog";
import { emptyRecommendations, managerFor, type RebalanceEmail } from "./rebalance-lines";

const priya = { id: "1", name: "Priya", email: "priya@example.com" };
const jane = { id: "2", name: "Jane Miller", email: "jane@example.com" };
const started = emptyRecommendations("Vikram Family", "Priya").email;
const internal: RebalanceEmail = { ...started, audience: "INTERNAL" };

const drawn = (email: RebalanceEmail, managers: ManagerToEmail[]) => renderToStaticMarkup(
  <RebalanceEmailDialog clientName="Vikram Family" currency="USD" model="Moderate" lines={[]} outside={[]} email={email} managers={managers} from="Test Manager"
    onChange={() => undefined} onClose={() => undefined} />);

describe("whom a recommendation email is written to", () => {
  it("is picked from the client's relationship managers when it is internal", () => {
    const page = drawn(internal, [jane, priya]);
    expect(page).toMatch(/<option value="2"[^>]*>Jane Miller<\/option><option value="1"[^>]*>Priya<\/option>/);
    expect(page).not.toContain("RM email");
  });

  it("is typed for the client, and where no manager has an address", () => {
    expect(drawn(started, [priya])).toContain('placeholder="Client email"');
    expect(drawn(internal, [])).toContain('placeholder="RM email"');
  });

  it("starts with whoever it greets, then whoever was picked", () => {
    expect(managerFor(internal, [jane, priya])).toBe(priya);
    expect(managerFor({ ...internal, to: { CLIENT: "", INTERNAL: jane.email } }, [jane, priya])).toBe(jane);
    expect(managerFor({ ...internal, greeting: { CLIENT: "", INTERNAL: "Team" } }, [jane, priya])).toBe(jane);
    expect(managerFor(internal, [])).toBeNull();
  });
});
