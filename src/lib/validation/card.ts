import { z } from "zod";

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

export const cardUpdateSchema = z.object({
  fullName: optionalTrimmed(100),
  fullNameReading: optionalTrimmed(100),
  companyName: optionalTrimmed(200),
  departmentName: optionalTrimmed(200),
  title: optionalTrimmed(100),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: "メールアドレスの形式が不正です",
    })
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  phone: optionalTrimmed(50),
  mobile: optionalTrimmed(50),
  fax: optionalTrimmed(50),
  postalCode: optionalTrimmed(20),
  address: optionalTrimmed(300),
  url: optionalTrimmed(300),
  memo: optionalTrimmed(2000),
  exchangedAt: z.coerce.date().nullable().optional(),
  exchangedContext: optionalTrimmed(200),
  visibility: z.enum(["PRIVATE", "TENANT"]).optional(),
  /** true でユーザー確認済み（CONFIRMED）にする */
  confirm: z.boolean().optional(),
});

export type CardUpdateInput = z.infer<typeof cardUpdateSchema>;

export const cardListQuerySchema = z.object({
  q: z.string().trim().max(200).optional(),
  status: z.enum(["PROCESSING", "NEEDS_REVIEW", "CONFIRMED"]).optional(),
  ownerId: z.string().optional(),
  visibility: z.enum(["PRIVATE", "TENANT"]).optional(),
  sort: z.enum(["createdAt", "updatedAt", "fullName", "companyName"]).default("createdAt"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const mergeSchema = z.object({
  sourceCardId: z.string().min(1),
  targetCardId: z.string().min(1),
  /** 指定した項目はマージ後この値で上書き（UIで「こちらを残す」を選んだ場合） */
  fieldOverrides: z
    .record(z.string(), z.string().nullable())
    .optional(),
});

export const uploadVisibilitySchema = z.enum(["PRIVATE", "TENANT"]).default("PRIVATE");

export const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10MB
export const MAX_FILES_PER_UPLOAD = 20;
