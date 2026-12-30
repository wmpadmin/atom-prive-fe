import { useStaffUser } from "../../auth/session";

/**
 * Whether the signed-in person is in the Real workspace, or in PM, which is the same but for its name (29 Dec
 * 2026). There a screen shows only what the banks' files and the Security master say: no demo benchmark or demo
 * caption is shown as if it were data (2 Dec 2026).
 */
export function useInReal() {
  return useStaffUser().space !== "DEMO";
}
