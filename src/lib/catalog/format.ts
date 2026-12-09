const priceFormatters = new Map<string, Intl.NumberFormat>();

/** "₹1,999.00" / "49.50" (no currency known) / null (no price). Safe on client and server. */
export function formatPrice(price: number | null, currency: string | null): string | null {
  if (price === null) return null;
  if (!currency) return price.toFixed(2);
  let f = priceFormatters.get(currency);
  if (!f) {
    try {
      f = new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 2 });
    } catch {
      return `${price.toFixed(2)} ${currency}`;
    }
    priceFormatters.set(currency, f);
  }
  return f.format(price);
}
