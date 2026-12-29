import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkspaceStrip, WorkspaceSwitch } from "./workspace-switch";

const user = vi.hoisted(() => ({ space: "PM", canSwitchSpace: true, spaces: ["DEMO", "REAL", "PM"] }));
vi.mock("../auth/session", () => ({ useStaffUser: () => user, useSession: () => ({ applySignIn: () => {} }) }));

const drawn = () => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><WorkspaceSwitch /><WorkspaceStrip /></MemoryRouter></QueryClientProvider>);

describe("the PM workspace (29 Dec 2026)", () => {
  beforeEach(() => Object.assign(user, { space: "PM", canSwitchSpace: true }));

  it("is Real's in every word but its name", () => {
    const pm = drawn();
    expect(pm).toContain("You are in the PM workspace. Only data from the EFG SFTP feed.");
    user.space = "REAL";
    const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(words(drawn())).toBe(words(pm).replaceAll("PM workspace", "Real workspace"));
  });

  it("shows no switch to somebody with one workspace only", () => {
    user.canSwitchSpace = false;
    expect(drawn()).toBe("");
  });
});
