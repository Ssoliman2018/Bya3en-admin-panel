/** Server error codes (database functions, Supabase Auth) → Arabic. Same words as the app. */
const MESSAGES: Record<string, string> = {
  invalid_credentials: 'البريد أو كلمة السر مش مظبوطين',
  email_not_confirmed: 'لسه ما أكّدتش بريدك. افتح لينك التأكيد اللي وصلك',
  user_already_exists: 'البريد ده عليه حساب. سجّل دخول',
  email_exists: 'البريد ده عليه حساب. سجّل دخول',
  weak_password: 'كلمة السر ضعيفة. خليها 8 حروف على الأقل',
  over_email_send_rate_limit: 'استنى دقيقة وجرّب تاني',
  over_request_rate_limit: 'محاولات كتير. استنى شوية وجرّب تاني',
  too_many_addresses: 'وصلت لأقصى عدد عناوين (10)',
  governorate_unavailable: 'التوصيل للمحافظة دي مش متاح دلوقتي',
  invalid_qty: 'الكمية لازم تكون من 1 لـ 20',
  invalid_option: 'اللون أو المقاس اللي اخترته مش متاح',
  product_unavailable: 'المنتج ده مبقاش متاح',
  out_of_stock: 'الكمية المطلوبة مش موجودة',
  missing_shipping_data: 'المنتج ده لسه مش جاهز للشحن',
  not_signed_in: 'سجّل دخول الأول',
  profile_required: 'كمّل اسمك ورقم موبايلك الأول',
  payment_method_unavailable: 'طريقة الدفع دي مش متاحة دلوقتي',
  address_not_found: 'اختار عنوان التوصيل',
  too_many_unpaid: 'عندك طلبات لسه مستنية الدفع. ادفعها أو الغيها الأول',
  price_changed: 'السعر اتغيّر. راجع الإجمالي الجديد وأكّد تاني',
  invalid_reference: 'رقم العملية لازم يكون من 6 لـ 40 حرف أو رقم',
  order_not_found: 'الطلب مش موجود',
  payment_not_awaited: 'الطلب ده مش مستني دفع',
  payment_window_closed: 'مهلة الدفع خلصت والطلب اتلغى',
  reference_used: 'رقم العملية ده اتسجّل قبل كده',
};

type ErrorLike =
  | { code?: string; message?: string; error_code?: string }
  | null
  | undefined;

export function errorCode(error: unknown) {
  const e = error as ErrorLike;
  return e?.message ?? e?.code ?? '';
}

export function errorText(error: unknown, fallback = 'حصلت مشكلة. جرّب تاني') {
  const e = error as ErrorLike;
  for (const key of [e?.message, e?.code, e?.error_code]) {
    if (key && MESSAGES[key]) return MESSAGES[key];
  }
  if (e?.message && /network|fetch/i.test(e.message))
    return 'مفيش إنترنت. اتأكد من الاتصال وجرّب تاني';
  if (e?.message && /check constraint|violates/i.test(e.message))
    return 'راجع البيانات اللي كتبتها';
  return fallback;
}

export const PHONE_RE = /^01[0125][0-9]{8}$/;

export function normalizePhone(value: string) {
  return value
    .replace(/[\s-]/g, '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

export const METHOD_AR: Record<string, string> = {
  instapay: 'إنستاباي',
  wallet: 'محفظة موبايل (فودافون كاش وغيرها)',
};

export function orderStage(status: string, paymentStatus: string) {
  if (status === 'cancelled') {
    if (paymentStatus === 'expired')
      return { label: 'اتلغى · الدفع ما وصلش في المعاد', tone: 'red' };
    if (paymentStatus === 'refund_due')
      return { label: 'اتلغى · فلوسك هترجعلك', tone: 'red' };
    return { label: 'اتلغى', tone: 'red' };
  }
  if (paymentStatus === 'awaiting')
    return { label: 'مستني التحويل', tone: 'orange' };
  if (paymentStatus === 'submitted')
    return { label: 'بنراجع التحويل', tone: 'violet' };
  const map: Record<string, string> = {
    new: 'جديد',
    confirmed: 'الدفع اتأكد',
    processing: 'بيتجهز',
    shipped: 'في الطريق',
    delivered: 'اتسلّم',
    returned: 'مرتجع',
    refunded: 'الفلوس رجعت',
  };
  return {
    label: map[status] ?? status,
    tone: status === 'delivered' ? 'green' : 'violet',
  };
}
