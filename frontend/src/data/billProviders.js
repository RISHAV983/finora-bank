/**
 * The bill providers you can pay, each with its one spending category. The category is the same
 * name Activity, Upcoming payments and the Spending summary use for that provider's payments,
 * and it says where the money went (Electricity, Internet...), never a generic "Bills".
 *
 * The backend's copy is backend/services/categories.py (it decides the category stored with each
 * payment); backend/test_categories.py fails if the two lists ever differ. Keep each entry's
 * `provider` and `category` keys in that order, with single-quoted values, so that test can read it.
 */
export const BILL_PROVIDERS = [
  { provider: 'Metro Energy', category: 'Electricity', amount: '124.80', customer: 'MET-2087' },
  { provider: 'CloudStream Internet', category: 'Internet', amount: '59.99', customer: 'CSI-2207' },
  { provider: 'Bright Mobile', category: 'Mobile', amount: '42.00', customer: 'BRM-6634' },
  { provider: 'ClearWater Utilities', category: 'Water', amount: '38.50', customer: 'CWU-1190' },
  {
    provider: 'HealthPlus Insurance',
    category: 'Insurance',
    amount: '112.00',
    customer: 'HPI-5518',
  },
];
