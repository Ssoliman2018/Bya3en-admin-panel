'use client';

import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { NativeSelect, NativeSelectOption } from '@kit/ui/native-select';

import { SHIPPING_TYPE_LABELS } from '../_lib/schema/create-product.schema';

export type ShippingValues = {
  weight_kg?: number | string | null;
  length_cm?: number | string | null;
  width_cm?: number | string | null;
  height_cm?: number | string | null;
  shipping_type?: 'standard' | 'bulky' | null;
};

/** True when every shipping value needed to publish is filled in. */
export function hasShippingData(product: ShippingValues | null | undefined) {
  return Boolean(
    product &&
    product.weight_kg != null &&
    product.length_cm != null &&
    product.width_cm != null &&
    product.height_cm != null &&
    product.shipping_type != null,
  );
}

function optionalNumber(value: FormDataEntryValue | null) {
  const text = String(value ?? '').trim();
  return text ? Number(text) : undefined;
}

/** Reads the shipping inputs rendered by <ShippingFields /> from a form. */
export function readShippingFields(formData: FormData) {
  const type = String(formData.get('shippingType') ?? '');

  return {
    weightKg: optionalNumber(formData.get('weightKg')),
    lengthCm: optionalNumber(formData.get('lengthCm')),
    widthCm: optionalNumber(formData.get('widthCm')),
    heightCm: optionalNumber(formData.get('heightCm')),
    shippingType: type === 'standard' || type === 'bulky' ? type : undefined,
  } as const;
}

function value(n: number | string | null | undefined) {
  return n == null ? undefined : Number(n);
}

export function ShippingFields({
  product,
  required,
}: {
  product?: ShippingValues | null;
  /** Required when the product will be live after saving. */
  required: boolean;
}) {
  const dims = [
    ['lengthCm', 'الطول (سم)', product?.length_cm],
    ['widthCm', 'العرض (سم)', product?.width_cm],
    ['heightCm', 'الارتفاع (سم)', product?.height_cm],
  ] as const;

  return (
    <fieldset className="border-border grid gap-3 rounded-xl border p-3">
      <legend className="px-1 text-[12.5px] font-bold">
        الشحن {required ? '(مطلوب للنشر)' : ''}
      </legend>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="weightKg" className="text-[12.5px] font-bold">
            الوزن بعد التغليف (كجم)
          </Label>
          <Input
            id="weightKg"
            name="weightKg"
            type="number"
            min={0.001}
            max={1000}
            step="0.001"
            required={required}
            className="h-10 rounded-[10px]"
            defaultValue={value(product?.weight_kg)}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="shippingType" className="text-[12.5px] font-bold">
            نوع الشحن
          </Label>
          <NativeSelect
            id="shippingType"
            name="shippingType"
            required={required}
            className="h-10 w-full rounded-[10px]"
            defaultValue={product?.shipping_type ?? ''}
          >
            <NativeSelectOption value="">اختاري</NativeSelectOption>
            <NativeSelectOption value="standard">
              {SHIPPING_TYPE_LABELS.standard}
            </NativeSelectOption>
            <NativeSelectOption value="bulky">
              {SHIPPING_TYPE_LABELS.bulky}
            </NativeSelectOption>
          </NativeSelect>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {dims.map(([name, label, current]) => (
          <div key={name} className="grid gap-2">
            <Label htmlFor={name} className="text-[12.5px] font-bold">
              {label}
            </Label>
            <Input
              id={name}
              name={name}
              type="number"
              min={0.1}
              max={1000}
              step="0.1"
              required={required}
              className="h-10 rounded-[10px]"
              defaultValue={value(current)}
            />
          </div>
        ))}
      </div>

      <p className="text-muted-foreground text-[11px]">
        سعر الشحن بيتحسب بالوزن والحجم والمحافظة. لو التاجر كتبهم غلط بيتحمّل
        الفرق.
      </p>
    </fieldset>
  );
}
