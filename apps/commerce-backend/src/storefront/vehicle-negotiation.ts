export const vehicleOffer = Object.freeze({
  title: "2022 Alder Touring",
  listingMinor: 2_850_000,
  dealerFeeMinor: 45_000,
  deliveryMinor: 75_000,
  taxAndTitleMinor: 160_000,
  demoBudgetMinor: 2_950_000,
});

const steps = [
  { bid: 2_590_000, counter: 2_770_000 },
  { bid: 2_650_000, counter: 2_700_000 },
  { bid: 2_670_000, counter: 2_670_000 },
];

export function negotiateVehicle(budgetMinor: number) {
  if (!Number.isSafeInteger(budgetMinor) || budgetMinor <= 0 || budgetMinor > 10_000_000) {
    throw new Error("Enter an all-in budget between $0.01 and $100,000.");
  }
  const fees = vehicleOffer.dealerFeeMinor + vehicleOffer.deliveryMinor + vehicleOffer.taxAndTitleMinor;
  const ceiling = budgetMinor - fees;
  const rounds: { bidMinor: number; dealerMinor: number; dealerTotalMinor: number; accepted: boolean }[] = [];
  for (const step of steps) {
    const bidMinor = Math.min(ceiling, step.bid);
    if (bidMinor <= 0 || rounds.at(-1)?.bidMinor === bidMinor) break;
    const accepted = bidMinor >= step.counter;
    const dealerMinor = accepted ? bidMinor : step.counter;
    rounds.push({ bidMinor, dealerMinor, dealerTotalMinor: dealerMinor + fees, accepted });
    if (accepted) return { rounds, agreement: { priceMinor: dealerMinor, totalMinor: dealerMinor + fees } };
  }
  return { rounds, agreement: null };
}

export function vehicleDemoProduct() {
  const id = process.env.RIFARE_DEMO_VEHICLE_PRODUCT_ID;
  return process.env.RIFARE_COMMERCE_PROFILE === "staging-medusa" && id && /^prod_[A-Za-z0-9]+$/.test(id) ? id : undefined;
}
