export const ORDER_STATUSES = [
  'new',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
  'refunded',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

// 'payment' = transfer number sent, waiting for an employee to check it.
// 'returns' = a return request still in progress.
// 'refunds' = money owed back: a paid order that was cancelled, or a return
// that arrived and waits for the transfer.
export type OrderFilter =
  | 'all'
  | 'payment'
  | 'returns'
  | 'refunds'
  | OrderStatus;

export const PAYMENT_STATUSES = [
  'awaiting',
  'submitted',
  'paid',
  'expired',
  'cancelled',
  'refund_due',
  'refunded',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_AR: Record<PaymentStatus, string> = {
  awaiting: 'مستني التحويل',
  submitted: 'مستني المراجعة',
  paid: 'مدفوع',
  expired: 'انتهت مهلة الدفع',
  cancelled: 'اتلغى قبل الدفع',
  refund_due: 'مستحق رد فلوس',
  refunded: 'الفلوس رجعت',
};

export const PAYMENT_STATUS_TONE: Record<PaymentStatus, string> = {
  awaiting: 'amber',
  submitted: 'violet',
  paid: 'green',
  expired: 'red',
  cancelled: 'red',
  refund_due: 'amber',
  refunded: 'blue',
};

export const CANCEL_REASON_AR: Record<string, string> = {
  payment_timeout: 'الدفع ما وصلش في المهلة',
  customer: 'العميل لغاه',
  admin: 'الإدارة لغته',
};

export const ORDER_STATUS_AR: Record<OrderStatus, string> = {
  new: 'جديد',
  confirmed: 'مؤكّد',
  processing: 'قيد التجهيز',
  shipped: 'اتشحن',
  delivered: 'اتسلّم',
  cancelled: 'ملغي',
  returned: 'مرتجع',
  refunded: 'اترد المبلغ',
};

export const ORDER_STATUS_TONE: Record<OrderStatus, string> = {
  new: 'amber',
  confirmed: 'blue',
  processing: 'violet',
  shipped: 'blue',
  delivered: 'green',
  cancelled: 'red',
  returned: 'red',
  refunded: 'red',
};

export const PAYMENT_AR: Record<string, string> = {
  cod: 'عند الاستلام',
  card: 'كارت',
  wallet: 'محفظة',
  instapay: 'إنستاباي',
};

export const FULFILMENT_STEPS: OrderStatus[] = [
  'new',
  'confirmed',
  'processing',
  'shipped',
  'delivered',
];

export const RETURN_STATUSES = [
  'requested',
  'approved',
  'received',
  'refunded',
  'rejected',
  'cancelled',
] as const;

export type ReturnStatus = (typeof RETURN_STATUSES)[number];

export const OPEN_RETURN_STATUSES: ReturnStatus[] = [
  'requested',
  'approved',
  'received',
];

export const RETURN_STATUS_AR: Record<ReturnStatus, string> = {
  requested: 'طلب جديد',
  approved: 'اتوافق عليه · مستني يوصل',
  received: 'وصل · مستني رد الفلوس',
  refunded: 'الفلوس رجعت',
  rejected: 'اترفض',
  cancelled: 'العميل لغاه',
};

export const RETURN_STATUS_TONE: Record<ReturnStatus, string> = {
  requested: 'amber',
  approved: 'violet',
  received: 'amber',
  refunded: 'blue',
  rejected: 'red',
  cancelled: 'red',
};

export const RETURN_REASON_AR: Record<string, string> = {
  changed_mind: 'العميل غيّر رأيه',
  defective: 'فيه عيب',
  wrong_item: 'وصله منتج غلط',
  damaged: 'وصل مكسور أو متضرر',
};

export const REFUND_METHOD_AR: Record<string, string> = {
  instapay: 'إنستاباي',
  wallet: 'محفظة',
};
