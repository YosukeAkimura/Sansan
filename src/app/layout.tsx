import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Meishi Cloud — 法人向け名刺管理",
  description: "名刺をスキャンして組織の資産に。法人向け名刺管理・人脈可視化SaaS",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
