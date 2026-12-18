import { z } from 'zod';

const optionalPositiveNumber = z.preprocess((value) => {
  if (value === '' || value == null) {
    return undefined;
  }

  return value;
}, z.coerce.number().positive().optional());

const optionalShippingType = z.preprocess(
  (value) => {
    if (value === '' || value == null) {
      return undefined;
    }

    return value;
  },
  z.enum(['standard', 'bulky']).optional(),
);

/** Weight, size and shipping type. Required before a product goes live. */
export const ProductShippingFields = {
  weightKg: optionalPositiveNumber,
  lengthCm: optionalPositiveNumber,
  widthCm: optionalPositiveNumber,
  heightCm: optionalPositiveNumber,
  shippingType: optionalShippingType,
};

export const SHIPPING_TYPE_LABELS = {
  standard: 'عادي',
  bulky: 'كبير',
} as const;

export const MISSING_SHIPPING_MESSAGE =
  'لازم الوزن والأبعاد ونوع الشحن قبل النشر';

type ShippingValues = {
  status?: string;
  weightKg?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  shippingType?: 'standard' | 'bulky';
};

function requireShippingWhenLive(value: ShippingValues, ctx: z.RefinementCtx) {
  if (value.status !== 'live') {
    return;
  }

  const missing: Array<[keyof ShippingValues, string]> = [
    ['weightKg', 'الوزن مطلوب قبل النشر'],
    ['lengthCm', 'الطول مطلوب قبل النشر'],
    ['widthCm', 'العرض مطلوب قبل النشر'],
    ['heightCm', 'الارتفاع مطلوب قبل النشر'],
    ['shippingType', 'نوع الشحن مطلوب قبل النشر'],
  ];

  for (const [key, message] of missing) {
    if (value[key] === undefined) {
      ctx.addIssue({ code: 'custom', path: [key], message });
    }
  }
}

const ProductBaseSchema = z.object({
  nameAr: z.string().trim().min(3, 'اسم المنتج قصير جدًا'),
  brand: z.string().trim().optional(),
  categoryId: z.string().min(1, 'اختاري قسم'),
  priceEgp: z.coerce.number().positive('السعر لازم يكون أكبر من صفر'),
  compareAtPriceEgp: optionalPositiveNumber,
  costEgp: z.coerce.number().positive('تكلفة بياعين مطلوبة'),
  stock: z.coerce.number().int().min(0),
  commissionRate: z.preprocess((value) => {
    if (value === '' || value == null) {
      return undefined;
    }

    return value;
  }, z.coerce.number().min(2.5).max(15).optional()),
  descriptionAr: z.string().trim().optional(),
  ...ProductShippingFields,
});

export const CreateBayya3eenProductSchema = ProductBaseSchema.extend({
  status: z.enum(['draft', 'live']).default('live'),
}).superRefine(requireShippingWhenLive);

export type CreateBayya3eenProductInput = z.infer<
  typeof CreateBayya3eenProductSchema
>;

export const UpdateBayya3eenProductSchema = ProductBaseSchema.extend({
  productId: z.string().uuid(),
  status: z.enum(['draft', 'live', 'hidden']),
}).superRefine(requireShippingWhenLive);

export type UpdateBayya3eenProductInput = z.infer<
  typeof UpdateBayya3eenProductSchema
>;

export const DISCOUNT_OUT_OF_RANGE_MESSAGE =
  'نسبة الخصم برّه حدود القسم، فالمنتج ما ينفعش يتنشر بيها';

export const UpdateProductDiscountSchema = z.object({
  productId: z.string().uuid(),
  discountPct: z.coerce
    .number()
    .gt(0, 'الخصم لازم يكون أكبر من صفر')
    .lt(100, 'الخصم لازم يكون أقل من 100%'),
});

export const UpdateProductShippingSchema = z.object({
  productId: z.string().uuid(),
  weightKg: z.coerce.number().positive('الوزن لازم يكون أكبر من صفر'),
  lengthCm: z.coerce.number().positive('الطول لازم يكون أكبر من صفر'),
  widthCm: z.coerce.number().positive('العرض لازم يكون أكبر من صفر'),
  heightCm: z.coerce.number().positive('الارتفاع لازم يكون أكبر من صفر'),
  shippingType: z.enum(['standard', 'bulky']),
});

export type UpdateProductShippingInput = z.infer<
  typeof UpdateProductShippingSchema
>;
