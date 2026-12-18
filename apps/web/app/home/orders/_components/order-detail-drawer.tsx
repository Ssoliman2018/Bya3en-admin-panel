'use client';

import { useState, useTransition } from 'react';

import Link from 'next/link';

import { Button } from '@kit/ui/button';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from '@kit/ui/drawer';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';
import { Check, PackageCheck, Printer, Truck, X } from 'lucide-react';

import pathsConfig from '~/config/paths.config';

import {
  CANCEL_REASON_AR,
  FULFILMENT_STEPS,
  ORDER_STATUS_AR,
  PAYMENT_AR,
  PAYMENT_STATUS_AR,
  PAYMENT_STATUS_TONE,
} from '../_lib/orders.constants';
import {
  advanceOrderAction,
  cancelOrderAction,
  confirmPaymentAction,
  rejectPaymentAction,
} from '../_lib/server/orders.actions';
import type { OrderAccess, OrderRow } from '../_lib/server/orders.loader';
import { OrderReturnsSection } from './order-returns-section';
import { OrderStatusPill } from './order-status-pill';

const REF_RE = /^[A-Z0-9-]{6,40}$/;

function money(n: number) {
  return n.toLocaleString('en-EG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function when(iso: string | null) {
  return iso
    ? new Date(iso).toLocaleString('ar-EG', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '—';
}

function groupItems(order: OrderRow) {
  const groups = new Map<
    string,
    {
      key: string;
      label: string;
      isBayya3een: boolean;
      items: OrderRow['order_items'];
    }
  >();

  for (const item of order.order_items) {
    const key = item.merchant_id ?? 'bayya3een';
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(item);
      continue;
    }

    groups.set(key, {
      key,
      label: item.merchants?.store_name ?? 'بياعين ماركت',
      isBayya3een: !item.merchant_id,
      items: [item],
    });
  }

  return [...groups.values()];
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-[13px]">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold" data-numeric>
        {value}
      </span>
    </div>
  );
}

export function OrderDetailDrawer({
  order,
  access,
  open,
  onOpenChange,
  onChanged,
}: {
  order: OrderRow | null;
  access: OrderAccess;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [courier, setCourier] = useState('');
  const [tracking, setTracking] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  if (!order) {
    return null;
  }

  const current = order;
  const groups = groupItems(current);
  const stepIdx = FULFILMENT_STEPS.indexOf(current.status);
  const awaitingPayment = ['awaiting', 'submitted', 'expired'].includes(
    current.payment_status,
  );
  const canCancel =
    access.canEditOrders &&
    ['new', 'confirmed', 'processing'].includes(current.status);
  const canPrint =
    current.payment_status === 'paid' &&
    ['confirmed', 'processing', 'shipped'].includes(current.status);
  const address = current.shipping_address;

  function run(action: () => Promise<unknown>, ok: string) {
    startTransition(async () => {
      try {
        await action();
        toast.success(ok);
        setReference('');
        setAmount('');
        setRejectReason('');
        setCancelReason('');
        setCancelling(false);
        onChanged?.();
        onOpenChange(false);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل الإجراء');
      }
    });
  }

  function confirmPayment() {
    const ref = reference.replace(/\s/g, '').toUpperCase();
    if (!REF_RE.test(ref)) {
      toast.error('رقم العملية لازم يكون من 6 لـ 40 حرف أو رقم');
      return;
    }
    if (!(Number(amount) > 0)) {
      toast.error('اكتبي المبلغ اللي وصل فعلاً');
      return;
    }
    run(
      () =>
        confirmPaymentAction({
          orderId: current.id,
          reference: ref,
          amount: Number(amount),
        }),
      `اتأكد دفع الطلب ${current.code}`,
    );
  }

  function needReason(text: string) {
    if (text.trim().length < 3) {
      toast.error('اكتبي السبب (3 حروف على الأقل)');
      return false;
    }
    return true;
  }

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      direction="left"
      shouldScaleBackground={false}
    >
      <DrawerContent
        dir="rtl"
        className="!h-full !w-full !max-w-[min(560px,100vw)] rounded-none border-[#E2E0EE] bg-white data-[vaul-drawer-direction=left]:rounded-e-2xl"
      >
        <DrawerHeader className="border-border flex-row items-center gap-3 border-b px-5 py-4 text-right md:text-right">
          <div className="min-w-0 flex-1">
            <DrawerTitle className="text-[18px] font-extrabold">
              طلب <span data-numeric>{current.code}</span>
            </DrawerTitle>
            <DrawerDescription className="mt-1 text-[12.5px]">
              {current.customer_name} · {current.governorate} ·{' '}
              {when(current.created_at)}
            </DrawerDescription>
          </div>
          <DrawerClose className="bg-muted hover:bg-muted/80 inline-flex size-9 shrink-0 items-center justify-center rounded-full transition-colors">
            <X className="size-4" />
          </DrawerClose>
        </DrawerHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <OrderStatusPill status={current.status} />
            <span
              className={`by-st ${PAYMENT_STATUS_TONE[current.payment_status] ?? 'violet'}`}
            >
              {PAYMENT_STATUS_AR[current.payment_status] ??
                current.payment_status}
            </span>
            <span className="by-st violet">
              {PAYMENT_AR[current.payment_method] ?? current.payment_method}
            </span>
            {current.cancel_reason ? (
              <span className="by-st red">
                {CANCEL_REASON_AR[current.cancel_reason] ??
                  current.cancel_reason}
              </span>
            ) : null}
          </div>

          {/* ── payment ── */}
          <section className="rounded-xl border border-[#E2E0EE] p-3">
            <h3 className="mb-2 text-[13px] font-bold">الدفع</h3>
            <Row label="المطلوب" value={`${money(current.total_egp)} EGP`} />
            {current.payment_reference ? (
              <Row
                label={
                  current.payment_status === 'paid'
                    ? 'رقم العملية'
                    : 'رقم العملية اللي العميل بعته'
                }
                value={current.payment_reference}
              />
            ) : null}
            {current.payment_submitted_at ? (
              <Row
                label="العميل بعته"
                value={when(current.payment_submitted_at)}
              />
            ) : null}
            {current.payment_status === 'awaiting' && current.payment_due_at ? (
              <Row
                label="آخر معاد للتحويل"
                value={when(current.payment_due_at)}
              />
            ) : null}
            {current.payment_status === 'paid' ? (
              <Row
                label="أكّده"
                value={`${current.payment_confirmed_by_name ?? '—'} · ${when(current.payment_confirmed_at)}`}
              />
            ) : null}
            {current.payment_rejected_reason &&
            current.payment_status !== 'paid' ? (
              <p className="by-note !mt-2 !mb-0">
                آخر رفض: {current.payment_rejected_reason}
              </p>
            ) : null}

            {awaitingPayment && access.canConfirmPayment ? (
              <div className="mt-3 space-y-2 border-t border-[#E2E0EE] pt-3">
                <p className="text-muted-foreground text-[12px] leading-5">
                  افتحي تطبيق البنك أو المحفظة، ولاقي التحويل، واكتبي رقمه
                  والمبلغ اللي وصل زي ما هما هناك.
                  {current.payment_status === 'expired'
                    ? ' الطلب ده كان اتلغى عشان المهلة خلصت؛ التأكيد هيرجّعه لو المنتجات لسه في المخزون.'
                    : ''}
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input
                    dir="ltr"
                    placeholder="رقم العملية"
                    className="h-10 rounded-[10px]"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                  <Input
                    dir="ltr"
                    inputMode="decimal"
                    placeholder="المبلغ اللي وصل"
                    className="num h-10 rounded-[10px]"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
                <Button
                  className="rounded-[10px] font-bold"
                  disabled={pending}
                  onClick={confirmPayment}
                >
                  <Check className="size-4" />
                  أكّد الدفع
                </Button>

                {current.payment_status === 'submitted' ? (
                  <div className="flex gap-2 pt-1">
                    <Input
                      placeholder="سبب الرفض، مثلاً: التحويل ما وصلش"
                      className="h-10 flex-1 rounded-[10px]"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                    />
                    <Button
                      variant="outline"
                      className="h-10 rounded-[10px] font-bold"
                      disabled={pending}
                      onClick={() =>
                        needReason(rejectReason) &&
                        run(
                          () =>
                            rejectPaymentAction({
                              orderId: current.id,
                              reason: rejectReason,
                            }),
                          'اترفض رقم العملية، والعميل خد مهلة جديدة',
                        )
                      }
                    >
                      ارفض
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>

          <OrderReturnsSection
            order={current}
            access={access}
            pending={pending}
            run={run}
          />

          {/* ── money ── */}
          <section className="rounded-xl border border-[#E2E0EE] p-3">
            <h3 className="mb-2 text-[13px] font-bold">الحساب</h3>
            <Row
              label="المنتجات"
              value={money(current.subtotal_egp + current.discount_egp)}
            />
            {current.discount_egp > 0 ? (
              <Row
                label="خصم الشراء المباشر"
                value={`− ${money(current.discount_egp)}`}
              />
            ) : null}
            <Row
              label={
                current.charged_weight_kg
                  ? `الشحن (${current.charged_weight_kg} كجم)`
                  : 'الشحن'
              }
              value={money(current.shipping_fee_egp)}
            />
            {current.service_fee_egp > 0 ? (
              <Row label="رسوم الخدمة" value={money(current.service_fee_egp)} />
            ) : null}
            <Row label="الإجمالي" value={`${money(current.total_egp)} EGP`} />
          </section>

          {/* ── address ── */}
          {address ? (
            <section className="rounded-xl border border-[#E2E0EE] p-3 text-[13px] leading-6">
              <h3 className="mb-1 text-[13px] font-bold">عنوان التوصيل</h3>
              <div className="font-semibold">
                {address.recipient_name} ·{' '}
                <span data-numeric dir="ltr">
                  {address.phone}
                </span>
              </div>
              <div>
                {[
                  address.governorate_ar,
                  address.area,
                  address.street,
                  address.building && `عمارة ${address.building}`,
                  address.floor && `دور ${address.floor}`,
                  address.apartment && `شقة ${address.apartment}`,
                ]
                  .filter(Boolean)
                  .join('، ')}
              </div>
              {address.landmark ? (
                <div className="text-muted-foreground">
                  علامة مميزة: {address.landmark}
                </div>
              ) : null}
              {current.notes ? (
                <div className="text-muted-foreground">
                  ملاحظة العميل: {current.notes}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* ── items ── */}
          <div>
            <h3 className="mb-2 text-[13px] font-bold">
              مسؤولية التجهيز حسب التاجر
            </h3>
            <div className="space-y-3">
              {groups.map((group) => (
                <div
                  key={group.key}
                  className="rounded-xl border border-[#E2E0EE] p-3"
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span
                      className={group.isBayya3een ? 'by-own by' : 'by-own mr'}
                    >
                      {group.isBayya3een ? 'بياعين' : group.label}
                    </span>
                    {current.status === 'confirmed' && !group.isBayya3een ? (
                      group.items.every((i) =>
                        [
                          'processing',
                          'cancelled',
                          'returned',
                          'refunded',
                        ].includes(i.status),
                      ) ? (
                        <span className="text-[12px] font-semibold text-[#0A6B37]">
                          التاجر جهّز الجزء بتاعه
                        </span>
                      ) : (
                        <span className="text-[12px] font-semibold text-[#8A4B00]">
                          مستني التاجر يجهّز
                        </span>
                      )
                    ) : null}
                  </div>
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-3 py-1"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-[13px] font-semibold">
                            {item.product_name_ar}
                          </div>
                          {item.options_ar ? (
                            <div className="text-[12px] font-semibold text-[#5E00C7]">
                              {item.options_ar}
                            </div>
                          ) : null}
                          <div
                            className="text-muted-foreground text-[12px]"
                            data-numeric
                          >
                            {item.qty} × {money(item.unit_price_egp)}
                            {item.list_price_egp != null &&
                            item.list_price_egp !== item.unit_price_egp ? (
                              <s className="ms-2">
                                {money(item.list_price_egp)}
                              </s>
                            ) : null}
                          </div>
                        </div>
                        <OrderStatusPill status={item.status} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ── stages ── */}
          <div>
            <h3 className="mb-2 text-[13px] font-bold">مراحل الطلب</h3>
            <ol className="space-y-2">
              {FULFILMENT_STEPS.map((step, index) => {
                const done = stepIdx >= 0 && index <= stepIdx;
                return (
                  <li
                    key={step}
                    className="flex items-center gap-2 text-[12.5px] font-semibold"
                  >
                    <span
                      className={
                        done
                          ? 'bg-primary size-2.5 rounded-full'
                          : 'size-2.5 rounded-full bg-[#E2E0EE]'
                      }
                    />
                    <span
                      className={done ? 'text-[#0B0F2E]' : 'text-[#8B90B0]'}
                    >
                      {ORDER_STATUS_AR[step]}
                    </span>
                    {step === 'shipped' && current.tracking_number ? (
                      <span
                        className="text-muted-foreground font-medium"
                        data-numeric
                      >
                        · {current.courier_name} {current.tracking_number}
                      </span>
                    ) : null}
                  </li>
                );
              })}
              {stepIdx < 0 ? (
                <li className="flex items-center gap-2 text-[12.5px] font-semibold text-[#B3261E]">
                  <span className="size-2.5 rounded-full bg-[#B3261E]" />
                  {ORDER_STATUS_AR[current.status]}
                </li>
              ) : null}
            </ol>
          </div>

          {/* ── history ── */}
          {current.order_events.length > 0 ? (
            <div>
              <h3 className="mb-2 text-[13px] font-bold">سجل الطلب</h3>
              <ol className="space-y-2 border-s-2 border-[#E2E0EE] ps-3">
                {current.order_events.map((e) => (
                  <li key={e.id} className="text-[12.5px] leading-5">
                    <div className="font-semibold">
                      {ORDER_STATUS_AR[e.status]} ·{' '}
                      {PAYMENT_STATUS_AR[e.payment_status] ?? e.payment_status}
                    </div>
                    <div className="text-muted-foreground">
                      {e.actor_name} · {when(e.at)}
                      {e.note ? ` · ${e.note}` : ''}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          {cancelling ? (
            <div className="space-y-2 rounded-xl border border-[#F3A9A3] bg-[#FDF5F4] p-3">
              <p className="text-[12.5px] leading-5">
                المخزون هيرجع.
                {current.payment_status === 'paid'
                  ? ' الطلب مدفوع، فهيتعلّم "مستحق رد فلوس" لحد ما الفلوس ترجع للعميل.'
                  : ''}
              </p>
              <Input
                placeholder="سبب الإلغاء"
                className="h-10 rounded-[10px] bg-white"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
          ) : null}

          {current.status === 'processing' && access.canEditOrders ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Input
                placeholder="شركة الشحن"
                className="h-10 rounded-[10px]"
                value={courier}
                onChange={(e) => setCourier(e.target.value)}
              />
              <Input
                dir="ltr"
                placeholder="رقم البوليصة"
                className="h-10 rounded-[10px]"
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
              />
            </div>
          ) : null}
        </div>

        <DrawerFooter className="border-border flex-row flex-wrap justify-start gap-2 border-t px-5 py-4">
          {access.canEditOrders && current.status === 'confirmed' ? (
            <Button
              className="rounded-[10px] font-bold"
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    advanceOrderAction({
                      orderId: current.id,
                      to: 'processing',
                    }),
                  `الطلب ${current.code} بقى قيد التجهيز`,
                )
              }
            >
              <PackageCheck className="size-4" />
              ابدأ التجهيز
            </Button>
          ) : null}
          {access.canEditOrders && current.status === 'processing' ? (
            <Button
              className="rounded-[10px] font-bold"
              disabled={pending}
              onClick={() => {
                if (!courier.trim() || !tracking.trim()) {
                  toast.error('اكتبي شركة الشحن ورقم البوليصة');
                  return;
                }
                run(
                  () =>
                    advanceOrderAction({
                      orderId: current.id,
                      to: 'shipped',
                      courier,
                      tracking,
                    }),
                  `الطلب ${current.code} اتشحن`,
                );
              }}
            >
              <Truck className="size-4" />
              اتشحن
            </Button>
          ) : null}
          {access.canEditOrders && current.status === 'shipped' ? (
            <Button
              className="rounded-[10px] font-bold"
              disabled={pending}
              onClick={() =>
                run(
                  () =>
                    advanceOrderAction({
                      orderId: current.id,
                      to: 'delivered',
                    }),
                  `الطلب ${current.code} اتسلّم`,
                )
              }
            >
              <Check className="size-4" />
              اتسلّم
            </Button>
          ) : null}
          {canPrint ? (
            <Button
              nativeButton={false}
              variant="outline"
              className="rounded-[10px] font-bold"
              render={
                <Link
                  href={`${pathsConfig.app.orders}/${current.id}/waybill`}
                  target="_blank"
                />
              }
            >
              <Printer className="size-4" />
              بوليصة الشحن
            </Button>
          ) : null}
          {canCancel ? (
            <Button
              variant="outline"
              className="rounded-[10px] border-[#F3A9A3] font-bold text-[#B3261E] hover:bg-[#FDE7E5]"
              disabled={pending}
              onClick={() => {
                if (!cancelling) {
                  setCancelling(true);
                  return;
                }
                if (!needReason(cancelReason)) return;
                run(
                  () =>
                    cancelOrderAction({
                      orderId: current.id,
                      reason: cancelReason,
                    }),
                  `الطلب ${current.code} اتلغى`,
                );
              }}
            >
              {cancelling ? 'أكّدي الإلغاء' : 'إلغاء الطلب'}
            </Button>
          ) : null}
          {!access.canEditOrders && !access.canConfirmPayment ? (
            <span className="text-muted-foreground text-sm">
              إنتي شايفة الطلب بس. التعديل لأدوار الطلبات.
            </span>
          ) : null}
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
