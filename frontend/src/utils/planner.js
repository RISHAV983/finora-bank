/** Monthly instalment for a loan. `years` and annual `ratePercent` as entered by the user. */
export function monthlyEmi(principal, ratePercent, years) {
  const months = Math.round(years * 12);
  if (principal <= 0 || months <= 0) return 0;
  const r = ratePercent / 12 / 100;
  if (r === 0) return principal / months;
  const growth = (1 + r) ** months;
  return (principal * r * growth) / (growth - 1);
}

/** Loan summary: monthly EMI, total payable and total interest, rounded to whole dollars. */
export function loanSummary(principal, ratePercent, years) {
  const emi = monthlyEmi(principal, ratePercent, years);
  const payable = emi * Math.round(years * 12);
  return {
    emi: Math.round(emi),
    payable: Math.round(payable),
    interest: Math.round(payable - principal),
    principal: Math.round(principal),
  };
}

/** Fixed deposit compounded quarterly. */
export function depositSummary(principal, ratePercent, years) {
  const maturity = principal * (1 + ratePercent / 400) ** (4 * years);
  return {
    maturity: Math.round(maturity),
    interest: Math.round(maturity - principal),
    principal: Math.round(principal),
  };
}
