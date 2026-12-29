import { createContext, use } from "react";
import type { ChartKind } from "./chart-kinds";

/** The colours a card's chart is drawn in: the app's own, or green, amber and red. */
export type Palette = "theme" | "traffic";

/**
 * What the reader set for one card through Add card, handed to the card itself: their own name and line for it, the
 * colours of its chart, and — in Add card's preview only — the chart type being tried before it is saved.
 */
export type CardSettings = {
  /** Their own name for the card, or null for the card's own. */
  title: string | null;
  /** A line of their own under the title, or null for the card's own. */
  note: string | null;
  palette: Palette;
  /** A chart type being previewed, not yet saved. */
  chart?: ChartKind | null;
  /** Drawn in Customize view's preview: the card's own switcher stays off, since the window sets the type. */
  preview?: boolean;
};

export const CardSettingsContext = createContext<CardSettings | null>(null);

/** The reader's settings for the card being drawn; null outside a screen of cards. */
export function useCardSettings() {
  return use(CardSettingsContext);
}

/** The card's title as the reader set it, or as the card has it, and the line under it: the reader's own, else the card's few with a count or a period. */
export function useCardLabel<Lead = string>(title: string, lead?: Lead) {
  const own = use(CardSettingsContext);
  return { title: own?.title ?? title, lead: own?.note ?? lead };
}
