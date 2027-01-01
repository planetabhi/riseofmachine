export const PRICE_GROUPS = ['Free', 'Freemium', 'Open-source', 'Paid'] as const;
export type PriceGroup = (typeof PRICE_GROUPS)[number];

// Groups free-text pricing tags; null when a tag doesn't state a price model (e.g. "Beta").
export function priceGroup(tag: string | undefined): PriceGroup | null {
    const value = tag?.trim() ?? '';
    const exact = PRICE_GROUPS.find((g) => g === value);
    if (exact) return exact;
    if (/^from \$0(?![\d.])/i.test(value)) return 'Freemium';
    if (/\$\s?\d/.test(value) || /pay.as.you.go/i.test(value)) return 'Paid';
    return null;
}
