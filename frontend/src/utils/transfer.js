/**
 * When a transfer reaches the recipient, shown on the review and success steps.
 *
 * This is a display rule, not server data: the demo API records every transfer at once and no
 * money moves. It follows how real transfers usually behave: same-bank transfers land straight
 * away, transfers to another bank take up to one business day. Keep it in this one place so the
 * review and success steps always say the same thing.
 */
export const HOME_BANK = 'Finora Bank';

export function arrivalEstimate(bank) {
  const sameBank =
    String(bank || '')
      .trim()
      .toLowerCase() === HOME_BANK.toLowerCase();
  return sameBank ? 'Instantly' : 'Within 1 business day';
}
