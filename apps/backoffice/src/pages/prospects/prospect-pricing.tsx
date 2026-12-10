/**
 * A prospect's Pricing tab (9 Dec 2026, mockup approved): empty for now. Who sees it, and later who enters the pricing,
 * is the permission matrix's Pricing line under Prospective Clients.
 */
export function ProspectPricing({ prospectName }: { prospectName: string }) {
  return (
    <section className="min-h-40 rounded-2xl border border-line bg-white px-5 py-4" aria-labelledby="pricing-title">
      <h3 id="pricing-title" className="text-base font-bold">Pricing · {prospectName}</h3>
    </section>
  );
}
