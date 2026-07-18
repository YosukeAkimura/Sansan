import { z } from "zod";

export const signupSchema = z.object({
  tenantName: z.string().trim().min(1, "会社名を入力してください").max(100),
  name: z.string().trim().min(1, "氏名を入力してください").max(100),
  email: z.string().trim().toLowerCase().email("メールアドレスの形式が不正です"),
  password: z.string().min(8, "パスワードは8文字以上にしてください").max(200),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});
