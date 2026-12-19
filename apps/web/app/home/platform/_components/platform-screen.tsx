'use client';

import { useState, useTransition } from 'react';

import { useRouter } from 'next/navigation';

import { MapPin, Percent, Timer, Truck, Wallet } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import { AdminPageHeader } from '../../_components/admin-page-header';
import {
  saveGovernorateAction,
  savePaymentAccountsAction,
  savePlatformSettingsAction,
} from '../_lib/server/platform.actions';
import type {
  Governorate,
  loadPlatformSettings,
  PaymentAccounts,
  PlatformSettings,
} from '../_lib/server/platform.loader';

type Data = Awaited<ReturnType<typeof loadPlatformSettings>>;
type Run = (action: () => Promise<unknown>, ok: string) => void;

type SettingKey = {
  [K in keyof PlatformSettings]: PlatformSettings[K] extends number ? K : never;
}[keyof PlatformSettings];

const GROUPS: Array<{
  title: string;
  fields: Array<[SettingKey, string, string]>;
}> = [
  {
    title: 'الرسوم والدفع',
    fields: [
      ['service_fee_pct', 'رسوم الخدمة على المشتري', '%'],
      ['payment_hold_hours', 'حجز المخزون لحد تأكيد الدفع', 'ساعة'],
      ['manual_payment_confirm_orders', 'تأكيد الدفع يدوي لأول', 'طلب'],
      ['max_unpaid_orders', 'أقصى طلبات مستنية دفع للعميل', 'طلب'],
    ],
  },
  {
    title: 'الشحن',
    fields: [
      [
        'volumetric_divisor',
        'الوزن الحجمي = الطول × العرض × الارتفاع ÷',
        'سم³/كجم',
      ],
    ],
  },
  {
    title: 'الإرجاع والعمولة',
    fields: [
      ['return_window_days', 'مدة الإرجاع بعد التسليم', 'يوم'],
      [
        'return_shipping_fee_egp',
        'شحن المرتجع لو العميل غيّر رأيه (بيتخصم من فلوسه)',
        'جنيه',
      ],
      [
        'commission_release_extra_days',
        'العمولة تتاح بعد مدة الإرجاع بـ',
        'يوم',
      ],
    ],
  },
  {
    title: 'التجار',
    fields: [
      ['merchant_docs_grace_days', 'مهلة باقي المستندات', 'يوم'],
      ['merchant_free_trial_count', 'فترة مجانية لأول', 'تاجر'],
      ['merchant_free_trial_months', 'مدة الفترة المجانية', 'شهر'],
    ],
  },
];

function SettingsCard({
  initial,
  canEdit,
  pending,
  run,
}: {
  initial: PlatformSettings;
  canEdit: boolean;
  pending: boolean;
  run: Run;
}) {
  const [v, setV] = useState(initial);
  const dirty = GROUPS.some((g) =>
    g.fields.some(([key]) => v[key] !== initial[key]),
  );

  return (
    <div className="by-card space-y-5">
      <div>
        <h2 className="text-[15px] font-bold">الرسوم والمدد</h2>
        <p className="text-muted-foreground mt-1 text-[12.5px]">
          أي تغيير بيتطبق على الطلبات والعمليات الجديدة بس، وبيتسجّل في سجل
          العمليات باسمك.
        </p>
      </div>

      {GROUPS.map((group) => (
        <fieldset key={group.title} className="grid gap-3">
          <legend className="mb-2 text-[13px] font-bold">{group.title}</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {group.fields.map(([key, label, unit]) => (
              <div key={key} className="grid gap-1.5">
                <Label htmlFor={key} className="text-[12px]">
                  {label}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id={key}
                    type="number"
                    step={key === 'service_fee_pct' ? '0.01' : '1'}
                    min={0}
                    disabled={!canEdit}
                    className="num h-10 rounded-[10px]"
                    value={v[key]}
                    onChange={(e) =>
                      setV((prev) => ({
                        ...prev,
                        [key]: Number(e.target.value),
                      }))
                    }
                  />
                  <span className="text-muted-foreground shrink-0 text-[12px]">
                    {unit}
                  </span>
                </div>
              </div>
            ))}
          </div>
          {group.title === 'الإرجاع والعمولة' ? (
            <p className="by-note !mb-0">
              عمولة البيّاع بتتاح بعد{' '}
              <b className="num">
                {v.return_window_days + v.commission_release_extra_days}
              </b>{' '}
              يوم من التسليم. الرقم ده بيظهر كمان في محرك العمولات.
            </p>
          ) : null}
        </fieldset>
      ))}

      <Button
        className="rounded-[10px] font-bold"
        disabled={!canEdit || pending || !dirty}
        onClick={() =>
          run(
            () =>
              savePlatformSettingsAction({
                serviceFeePct: v.service_fee_pct,
                paymentHoldHours: v.payment_hold_hours,
                manualPaymentConfirmOrders: v.manual_payment_confirm_orders,
                returnWindowDays: v.return_window_days,
                returnShippingFeeEgp: v.return_shipping_fee_egp,
                commissionReleaseExtraDays: v.commission_release_extra_days,
                merchantDocsGraceDays: v.merchant_docs_grace_days,
                merchantFreeTrialCount: v.merchant_free_trial_count,
                merchantFreeTrialMonths: v.merchant_free_trial_months,
                volumetricDivisor: v.volumetric_divisor,
                maxUnpaidOrders: v.max_unpaid_orders,
              }),
            'اتحفظت الإعدادات',
          )
        }
      >
        احفظ الإعدادات
      </Button>
    </div>
  );
}

function PaymentAccountsCard({
  initial,
  canEdit,
  pending,
  run,
}: {
  initial: PaymentAccounts;
  canEdit: boolean;
  pending: boolean;
  run: Run;
}) {
  const [v, setV] = useState(initial);
  const dirty =
    v.instapay_address !== initial.instapay_address ||
    v.wallet_number !== initial.wallet_number;
  const fields: Array<[keyof PaymentAccounts, string, string]> = [
    ['instapay_address', 'عنوان إنستاباي', 'مثال: bayya3een@instapay'],
    ['wallet_number', 'رقم المحفظة', '01xxxxxxxxx'],
  ];

  return (
    <div className="by-card space-y-4">
      <div>
        <h2 className="text-[15px] font-bold">حسابات استلام الفلوس</h2>
        <p className="text-muted-foreground mt-1 text-[12.5px] leading-6">
          العميل بيحوّل على الحساب ده بعد ما يطلب، ويكتب رقم العملية في التطبيق.
          الطريقة اللي خانتها فاضية ما بتظهرش للعميل، ولو الاتنين فاضيين محدش
          يقدر يطلب.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([key, label, placeholder]) => (
          <div key={key} className="grid gap-1.5">
            <Label htmlFor={key} className="text-[12px]">
              {label}
            </Label>
            <Input
              id={key}
              dir="ltr"
              placeholder={placeholder}
              disabled={!canEdit}
              className="h-10 rounded-[10px]"
              value={v[key]}
              onChange={(e) =>
                setV((prev) => ({ ...prev, [key]: e.target.value }))
              }
            />
          </div>
        ))}
      </div>
      <Button
        className="rounded-[10px] font-bold"
        disabled={!canEdit || pending || !dirty}
        onClick={() => {
          const wallet = v.wallet_number.replace(/\s/g, '');
          const instapay = v.instapay_address.trim();

          if (wallet && !/^01[0125][0-9]{8}$/.test(wallet)) {
            toast.error('رقم المحفظة لازم يكون موبايل مصري 11 رقم');
            return;
          }
          if (instapay && (instapay.length < 3 || instapay.length > 80)) {
            toast.error('عنوان إنستاباي من 3 لـ 80 حرف');
            return;
          }

          run(
            () =>
              savePaymentAccountsAction({
                instapayAddress: v.instapay_address,
                walletNumber: v.wallet_number,
              }),
            'اتحفظت حسابات الدفع',
          );
        }}
      >
        احفظ الحسابات
      </Button>
    </div>
  );
}

const GOV_FIELDS = [
  ['delivery_days_min', 'أقل مدة (يوم)'],
  ['delivery_days_max', 'أطول مدة (يوم)'],
  ['shipping_base_egp', 'شحن لحد 1 كجم'],
  ['shipping_extra_kg_egp', 'كل كجم زيادة'],
  ['bulky_surcharge_egp', 'زيادة الشحن الكبير'],
] as const;

type GovField = (typeof GOV_FIELDS)[number][0];

function GovernorateRow({
  gov,
  canEdit,
  pending,
  run,
}: {
  gov: Governorate;
  canEdit: boolean;
  pending: boolean;
  run: Run;
}) {
  const [open, setOpen] = useState(gov.is_open);
  const [v, setV] = useState<Record<GovField, string>>(
    () =>
      Object.fromEntries(
        GOV_FIELDS.map(([key]) => [
          key,
          gov[key] == null ? '' : String(gov[key]),
        ]),
      ) as Record<GovField, string>,
  );

  const dirty =
    open !== gov.is_open ||
    GOV_FIELDS.some(
      ([key]) => v[key] !== (gov[key] == null ? '' : String(gov[key])),
    );
  const toNumber = (text: string) => (text.trim() === '' ? null : Number(text));

  return (
    <TableRow className={open ? undefined : 'opacity-60'}>
      <TableCell className="font-semibold">{gov.name_ar}</TableCell>
      <TableCell>
        <label className="inline-flex items-center gap-2 text-[12.5px]">
          <input
            type="checkbox"
            checked={open}
            disabled={!canEdit}
            onChange={(e) => setOpen(e.target.checked)}
          />
          {open ? 'مفتوحة' : 'مقفولة'}
        </label>
      </TableCell>
      {GOV_FIELDS.map(([key]) => (
        <TableCell key={key}>
          <input
            className="by-cell-input"
            style={{ width: 72 }}
            inputMode="decimal"
            placeholder="—"
            disabled={!canEdit}
            value={v[key]}
            onChange={(e) =>
              setV((prev) => ({ ...prev, [key]: e.target.value }))
            }
          />
        </TableCell>
      ))}
      <TableCell>
        <Button
          size="sm"
          className="h-8 rounded-lg text-[12px] font-bold"
          disabled={!canEdit || pending || !dirty}
          onClick={() =>
            run(
              () =>
                saveGovernorateAction({
                  id: gov.id,
                  isOpen: open,
                  deliveryDaysMin: toNumber(v.delivery_days_min),
                  deliveryDaysMax: toNumber(v.delivery_days_max),
                  shippingBaseEgp: toNumber(v.shipping_base_egp),
                  shippingExtraKgEgp: toNumber(v.shipping_extra_kg_egp),
                  bulkySurchargeEgp: toNumber(v.bulky_surcharge_egp),
                }),
              `اتحفظت ${gov.name_ar}`,
            )
          }
        >
          احفظ
        </Button>
      </TableCell>
    </TableRow>
  );
}

export function PlatformScreen({ data }: { data: Data }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const run: Run = (action, ok) => {
    startTransition(async () => {
      try {
        await action();
        toast.success(ok);
        router.refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل الحفظ');
      }
    });
  };

  const openCount = data.governorates.filter((g) => g.is_open).length;
  const unpriced = data.governorates.filter(
    (g) => g.is_open && g.shipping_base_egp == null,
  ).length;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="إعدادات المنصة"
        description="أرقام الشغل اللي بتتغيّر من غير مطوّر: الرسوم والمدد والمحافظات. تقسيم الخصم لكل قسم في محرك العمولات."
        stats={[
          {
            label: 'رسوم الخدمة',
            value: `${data.settings.service_fee_pct}%`,
            icon: <Percent className="size-3.5" />,
          },
          {
            label: 'العمولة تتاح بعد',
            value:
              data.settings.return_window_days +
              data.settings.commission_release_extra_days,
            icon: <Timer className="size-3.5" />,
            hint: 'يوم من التسليم',
          },
          {
            label: 'محافظات مفتوحة',
            value: openCount,
            icon: <MapPin className="size-3.5" />,
            hint: `من ${data.governorates.length}`,
          },
          {
            label: 'مفتوحة من غير سعر شحن',
            value: unpriced,
            icon: <Truck className="size-3.5" />,
          },
          {
            label: 'طرق دفع شغّالة',
            value: [
              data.payment.instapay_address,
              data.payment.wallet_number,
            ].filter(Boolean).length,
            icon: <Wallet className="size-3.5" />,
            hint: 'من 2',
          },
        ]}
      />

      {!data.canEdit ? (
        <div className="by-note">
          إنتي شايفة الإعدادات بس. التعديل للـ Super Admin.
        </div>
      ) : null}

      <SettingsCard
        initial={data.settings}
        canEdit={data.canEdit}
        pending={pending}
        run={run}
      />

      <PaymentAccountsCard
        initial={data.payment}
        canEdit={data.canEdit}
        pending={pending}
        run={run}
      />

      <div className="by-card space-y-4">
        <div>
          <h2 className="text-[15px] font-bold">المحافظات والشحن</h2>
          <p className="text-muted-foreground mt-1 text-[12.5px] leading-6">
            المحافظة المقفولة ما بتظهرش للعميل وقت الطلب. أسعار الشحن ومدده
            بتيجي من عقد شركة الشحن: سعر لحد 1 كجم، وزيادة لكل كجم بعده، وزيادة
            مرة واحدة لو في الطلب منتج كبير. كل الأسعار بالجنيه.
          </p>
        </div>
        <div className="border-border overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
                <TableHead className="text-right font-bold">المحافظة</TableHead>
                <TableHead className="text-right font-bold">الحالة</TableHead>
                {GOV_FIELDS.map(([key, label]) => (
                  <TableHead key={key} className="text-right font-bold">
                    {label}
                  </TableHead>
                ))}
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.governorates.map((gov) => (
                <GovernorateRow
                  key={gov.id}
                  gov={gov}
                  canEdit={data.canEdit}
                  pending={pending}
                  run={run}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
