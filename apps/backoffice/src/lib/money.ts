/**
 * How a market value is written (2 Dec 2026, the user's "puri value lo, esa nhi kat do, upto 3 decimal tak to lo"): in
 * full, never shortened to K or M, to three decimals. Two places keep a short form: a chart's axis, whose ticks are
 * marks on a scale, and the total in a ring's centre (the user's "yaha sirf ese dikhao 12.6 ya 126.3"), with the full
 * figure on hover.
 */

/** A market value in full, to three decimals: "$1,480,730.022", or "XAU 12.500" for a currency with no symbol. */
export function fullMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 3, maximumFractionDigits: 3 })
      .format(amount);
  } catch {
    return `${currency} ${fullNumber(amount)}`;
  }
}

/** A ring's centre total, short: "$126.4M". */
export function shortMoney(amount: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency, notation: "compact", maximumFractionDigits: 1 })
      .format(amount);
  } catch {
    return `${currency} ${shortNumber(amount)}`;
  }
}

/** A ring's centre total, short, where the ring's label names the currency: "126.4M". */
export function shortNumber(amount: number) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(amount);
}

/** A number in full, to three decimals: "1,480,730.022". */
export function fullNumber(amount: number) {
  return amount.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}

/**
 * A price as its source gives it, never to fewer than three decimals: 744.5666 stays 744.5666, 228.52 is 228.520
 * (the user's choice, 2 Dec 2026).
 */
export function priceText(price: number, currency?: string | null) {
  const places = Math.min(10, Math.max(3, decimalsOf(price)));
  const text = price.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });
  return currency ? `${currency} ${text}` : text;
}

function decimalsOf(value: number) {
  const text = String(value);
  if (text.includes("e")) return 10;
  const point = text.indexOf(".");
  return point < 0 ? 0 : text.length - point - 1;
}

/**
 * A chart axis tick from a figure written in full: "$1,480,730.022" becomes "$1.5M", "12.5%" stays as it is. Only a
 * tick is ever shortened.
 */
export function tick(text: string) {
  const parts = /^([^\d]*?)([\d,]+(?:\.\d+)?)(.*)$/.exec(text);
  if (!parts) return text;
  const value = Number(parts[2]!.replace(/,/g, ""));
  if (!Number.isFinite(value)) return text;
  return `${parts[1]}${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value)}${parts[3]}`;
}
