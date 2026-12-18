export const EXPENSE_CATEGORIES = [
  'salaries',
  'servers',
  'messages',
  'transfer_fees',
  'marketing',
  'rent',
  'shipping',
  'other',
  'stock',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const EXPENSE_CATEGORY_AR: Record<ExpenseCategory, string> = {
  salaries: 'مرتبات',
  servers: 'سيرفرات وبرامج',
  messages: 'رسائل وإيميلات',
  transfer_fees: 'رسوم تحويل وبنوك',
  marketing: 'تسويق وإعلانات',
  rent: 'إيجار ومكتب',
  shipping: 'شحن على بياعين',
  other: 'مصاريف تانية',
  stock: 'شراء بضاعة لمنتجات بياعين',
};

export const PAID_FROM_AR: Record<string, string> = {
  instapay: 'حساب إنستاباي',
  wallet: 'المحفظة',
};

/** Monthly CSV exports: /home/finance/export/<kind>?m=yyyy-mm */
export const EXPORTS = {
  ledger: 'دفتر الفلوس',
  orders: 'الطلبات',
  settlements: 'تسويات التجار',
  withdrawals: 'سحوبات البيّاعين',
  expenses: 'المصاريف',
  pnl: 'الأرباح والخسائر',
} as const;

export type ExportKind = keyof typeof EXPORTS;
