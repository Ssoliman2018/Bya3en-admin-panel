'use client';

import { useState } from 'react';

import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';
import { Check, HandCoins, PackageOpen, Undo2 } from 'lucide-react';

import {
  REFUND_METHOD_AR,
  RETURN_REASON_AR,
  RETURN_STATUS_AR,
  RETURN_STATUS_TONE,
} from '../_lib/orders.constants';
import {
  approveReturnAction,
  receiveReturnAction,
  refundCancelledOrderAction,
  refundReturnAction,
  rejectReturnAction,
} from '../_lib/server/orders.actions';
import type {
  OrderAccess,
  OrderRow,
  ReturnRow,
} from '../_lib/server/orders.loader';

type Run = (action: () => Promise<unknown>, ok: string) => void;

const REF_RE = /^[A-Z0-9-]{6,40}$/;

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function when(iso: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ar-EG', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function Line({
  label,
  value,
  strong,
}: {
  label: string;
  value: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-3 py-0.5 text-[12.5px] ${strong ? 'font-extrabold' : ''}`}
    >
      <span className={strong ? '' : 'text-muted-foreground'}>{label}</span>
      <span className="num" data-numeric>
        {value}
      </span>
    </div>
  );
}

/** Reference + amount, the same check as confirming a customer payment. */
function RefundForm({
  due,
  to,
  pending,
  onSubmit,
}: {
  due: number;
  to: string;
  pending: boolean;
  onSubmit: (reference: string, amount: number) => void;
}) {
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');

  return (
    <div className="mt-3 space-y-2 border-t border-[#E2E0EE] pt-3">
      <p className="text-muted-foreground text-[12px] leading-5">
        حوّلي <b className="num text-[#0B0F2E]">{money(due)} جنيه</b> لـ{' '}
        <b className="text-[#0B0F2E]" dir="ltr">
          {to}
        </b>
        ، وبعدين اكتبي رقم العملية والمبلغ اللي اتحوّل.
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          dir="ltr"
          placeholder="رقم عملية التحويل"
          className="h-10 rounded-[10px]"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
        />
        <Input
          dir="ltr"
          inputMode="decimal"
          placeholder="المبلغ اللي اتحوّل"
          className="num h-10 rounded-[10px]"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <Button
        className="rounded-[10px] font-bold"
        disabled={pending}
        onClick={() => {
          const ref = reference.replace(/\s/g, '').toUpperCase();
          if (!REF_RE.test(ref)) {
            toast.error('رقم العملية لازم يكون من 6 لـ 40 حرف أو رقم');
            return;
          }
          const value = Number(amount);
          if (!Number.isFinite(value) || Math.abs(value - due) > 0.001) {
            toast.error(`المبلغ لازم يكون ${money(due)} جنيه بالظبط`);
            return;
          }
          onSubmit(ref, value);
        }}
      >
        <HandCoins className="size-4" />
        الفلوس اتحوّلت
      </Button>
    </div>
  );
}

function ReturnCard({
  ret,
  order,
  access,
  pending,
  run,
}: {
  ret: ReturnRow;
  order: OrderRow;
  access: OrderAccess;
  pending: boolean;
  run: Run;
}) {
  const [courier, setCourier] = useState(ret.pickup_courier ?? '');
  const [tracking, setTracking] = useState(ret.pickup_tracking ?? '');
  const [rejectReason, setRejectReason] = useState('');
  const [restock, setRestock] = useState(ret.reason === 'changed_mind');

  const names = new Map(order.order_items.map((i) => [i.id, i]));
  const canHandle =
    access.canEditOrders && ['requested', 'approved'].includes(ret.status);

  return (
    <div className="rounded-xl border border-[#E2E0EE] p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-extrabold" data-numeric>
          {ret.code}
        </span>
        <span className={`by-st ${RETURN_STATUS_TONE[ret.status]}`}>
          {RETURN_STATUS_AR[ret.status]}
        </span>
        <span
          className={`by-st ${ret.reason === 'changed_mind' ? 'violet' : 'amber'}`}
        >
          {RETURN_REASON_AR[ret.reason] ?? ret.reason}
        </span>
        <span className="text-muted-foreground ms-auto text-[11.5px]">
          {when(ret.requested_at)}
        </span>
      </div>

      {ret.details ? (
        <p className="mb-2 text-[12.5px] leading-5">«{ret.details}»</p>
      ) : null}

      <div className="mb-2 space-y-1">
        {ret.items.map((line) => {
          const item = names.get(line.order_item_id);
          return (
            <div
              key={line.order_item_id}
              className="flex items-center justify-between gap-3 text-[12.5px]"
            >
              <span className="min-w-0 truncate font-semibold">
                {item?.product_name_ar ?? 'منتج'}
                {item?.options_ar ? (
                  <span className="ms-1 text-[#5E00C7]">
                    · {item.options_ar}
                  </span>
                ) : null}
              </span>
              <span className="num shrink-0" data-numeric>
                {line.qty} × {money(line.unit_price_egp)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="border-t border-dashed border-[#E2E0EE] pt-2">
        <Line label="المنتجات" value={money(ret.items_egp)} />
        {ret.shipping_refund_egp > 0 ? (
          <Line label="الشحن بيرجع" value={money(ret.shipping_refund_egp)} />
        ) : null}
        {ret.service_fee_refund_egp > 0 ? (
          <Line
            label="رسوم الخدمة بترجع"
            value={money(ret.service_fee_refund_egp)}
          />
        ) : null}
        {ret.return_fee_egp > 0 ? (
          <Line
            label="شحن المرتجع على العميل"
            value={`− ${money(ret.return_fee_egp)}`}
          />
        ) : null}
        <Line
          label="يترد للعميل"
          value={`${money(ret.refund_egp)} EGP`}
          strong
        />
        <Line
          label={`على ${REFUND_METHOD_AR[ret.refund_method] ?? ret.refund_method}`}
          value={<span dir="ltr">{ret.refund_to}</span>}
        />
        {ret.pickup_tracking || ret.pickup_courier ? (
          <Line
            label="استلام المرتجع"
            value={`${ret.pickup_courier ?? ''} ${ret.pickup_tracking ?? ''}`.trim()}
          />
        ) : null}
        {ret.restocked != null ? (
          <Line
            label="المخزون"
            value={ret.restocked ? 'رجع المخزن' : 'ما رجعش المخزن'}
          />
        ) : null}
        {ret.reject_reason ? (
          <p className="by-note !mt-2 !mb-0">سبب الرفض: {ret.reject_reason}</p>
        ) : null}
        {ret.status === 'refunded' ? (
          <Line
            label="اتحوّل"
            value={`${ret.refund_reference ?? ''} · ${ret.refunded_by_name ?? '—'} · ${when(ret.refunded_at)}`}
          />
        ) : null}
      </div>

      {ret.status === 'requested' && access.canEditOrders ? (
        <div className="mt-3 space-y-2 border-t border-[#E2E0EE] pt-3">
          <p className="text-muted-foreground text-[12px] leading-5">
            لو موافقة، ابعتي مندوب يستلم المنتج من العميل. شركة الشحن ورقم
            البوليصة اختياريين دلوقتي.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              placeholder="شركة الشحن"
              className="h-10 rounded-[10px]"
              value={courier}
              onChange={(e) => setCourier(e.target.value)}
            />
            <Input
              dir="ltr"
              placeholder="رقم بوليصة الاستلام"
              className="h-10 rounded-[10px]"
              value={tracking}
              onChange={(e) => setTracking(e.target.value)}
            />
          </div>
          <Button
            className="rounded-[10px] font-bold"
            disabled={pending}
            onClick={() =>
              run(
                () =>
                  approveReturnAction({
                    returnId: ret.id,
                    courier: courier.trim() || undefined,
                    tracking: tracking.trim() || undefined,
                  }),
                `اتوافق على المرتجع ${ret.code}`,
              )
            }
          >
            <Check className="size-4" />
            وافقي على المرتجع
          </Button>
        </div>
      ) : null}

      {ret.status === 'approved' && access.canEditOrders ? (
        <div className="mt-3 space-y-2 border-t border-[#E2E0EE] pt-3">
          <label className="flex items-start gap-2 text-[12.5px] leading-5">
            <input
              type="checkbox"
              className="accent-primary mt-1 size-4"
              checked={restock}
              onChange={(e) => setRestock(e.target.checked)}
            />
            <span>
              المنتج سليم ويتباع تاني، رجّعيه المخزن
              <span className="text-muted-foreground block text-[11.5px]">
                شيلي العلامة لو فيه عيب أو متضرر.
              </span>
            </span>
          </label>
          <Button
            className="rounded-[10px] font-bold"
            disabled={pending}
            onClick={() =>
              run(
                () => receiveReturnAction({ returnId: ret.id, restock }),
                `المرتجع ${ret.code} وصل`,
              )
            }
          >
            <PackageOpen className="size-4" />
            المرتجع وصلنا
          </Button>
        </div>
      ) : null}

      {canHandle ? (
        <div className="mt-2 flex gap-2">
          <Input
            placeholder="سبب الرفض، مثلاً: المنتج مستعمل"
            className="h-10 flex-1 rounded-[10px]"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <Button
            variant="outline"
            className="h-10 rounded-[10px] font-bold"
            disabled={pending}
            onClick={() => {
              if (rejectReason.trim().length < 3) {
                toast.error('اكتبي السبب (3 حروف على الأقل)');
                return;
              }
              run(
                () =>
                  rejectReturnAction({
                    returnId: ret.id,
                    reason: rejectReason,
                  }),
                `اترفض المرتجع ${ret.code}`,
              );
            }}
          >
            ارفض
          </Button>
        </div>
      ) : null}

      {ret.status === 'received' && access.canConfirmPayment ? (
        <RefundForm
          due={ret.refund_egp}
          to={`${REFUND_METHOD_AR[ret.refund_method] ?? ''} ${ret.refund_to}`}
          pending={pending}
          onSubmit={(reference, amount) =>
            run(
              () => refundReturnAction({ returnId: ret.id, reference, amount }),
              `اتسجّل رد ${money(amount)} جنيه للمرتجع ${ret.code}`,
            )
          }
        />
      ) : null}
    </div>
  );
}

export function OrderReturnsSection({
  order,
  access,
  pending,
  run,
}: {
  order: OrderRow;
  access: OrderAccess;
  pending: boolean;
  run: Run;
}) {
  const returns = [...order.order_returns].reverse();
  const refundDue = order.payment_status === 'refund_due';

  if (returns.length === 0 && !refundDue && !order.refund_reference) {
    return null;
  }

  return (
    <section className="space-y-3">
      {refundDue || order.refund_reference ? (
        <div className="rounded-xl border border-[#F2C98B] bg-[#FFF8EC] p-3">
          <h3 className="mb-1 flex items-center gap-1.5 text-[13px] font-bold">
            <HandCoins className="size-4" />
            {refundDue
              ? 'الطلب اتلغى بعد الدفع: لازم الفلوس ترجع'
              : 'الفلوس رجعت'}
          </h3>
          {order.refund_reference ? (
            <Line
              label="اتحوّل"
              value={`${order.refund_reference} · ${order.refunded_by_name ?? '—'} · ${when(order.refunded_at)}`}
            />
          ) : (
            <p className="text-muted-foreground text-[12px] leading-5">
              رجّعي المبلغ كله على نفس الحساب اللي العميل حوّل منه (رقم عملية
              الدفع: <span dir="ltr">{order.payment_reference ?? '—'}</span>).
            </p>
          )}
          {refundDue && access.canConfirmPayment ? (
            <RefundForm
              due={order.total_egp}
              to="حساب العميل"
              pending={pending}
              onSubmit={(reference, amount) =>
                run(
                  () =>
                    refundCancelledOrderAction({
                      orderId: order.id,
                      reference,
                      amount,
                    }),
                  `اتسجّل رد فلوس الطلب ${order.code}`,
                )
              }
            />
          ) : null}
        </div>
      ) : null}

      {returns.length > 0 ? (
        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-bold">
            <Undo2 className="size-4" />
            المرتجعات
          </h3>
          <div className="space-y-3">
            {returns.map((ret) => (
              <ReturnCard
                key={ret.id}
                ret={ret}
                order={order}
                access={access}
                pending={pending}
                run={run}
              />
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
