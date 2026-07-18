import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

// デモデータ投入: npm run db:seed
// ログイン: admin@example.com / password123（管理者）
//           member@example.com / password123（メンバー）

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("password123", 10);

  const tenant = await prisma.tenant.upsert({
    where: { slug: "demo" },
    update: {},
    create: { name: "デモ株式会社", slug: "demo" },
  });

  const admin = await prisma.user.upsert({
    where: { email: "admin@example.com" },
    update: {},
    create: {
      tenantId: tenant.id,
      email: "admin@example.com",
      name: "管理 太郎",
      role: "ADMIN",
      passwordHash,
    },
  });

  const member = await prisma.user.upsert({
    where: { email: "member@example.com" },
    update: {},
    create: {
      tenantId: tenant.id,
      email: "member@example.com",
      name: "営業 花子",
      role: "MEMBER",
      passwordHash,
    },
  });

  const existingCards = await prisma.businessCard.count({ where: { tenantId: tenant.id } });
  if (existingCards > 0) {
    console.log("名刺データは投入済みのためスキップしました");
    return;
  }

  const cards = [
    {
      ownerId: admin.id,
      visibility: "TENANT" as const,
      fullName: "山田 太郎",
      companyName: "株式会社アクメ",
      departmentName: "営業部",
      title: "部長",
      email: "taro.yamada@acme.example.com",
      phone: "03-1111-2222",
      address: "東京都千代田区丸の内1-1-1",
      exchangedContext: "IT EXPO 2026",
    },
    {
      // ↑と重複するデータ（メール一致）— 重複検出のデモ用
      ownerId: member.id,
      visibility: "TENANT" as const,
      fullName: "山田太郎",
      companyName: "アクメ株式会社",
      title: "営業部長",
      email: "taro.yamada@acme.example.com",
      mobile: "090-1111-2222",
    },
    {
      ownerId: member.id,
      visibility: "TENANT" as const,
      fullName: "佐藤 花子",
      companyName: "サンプル商事株式会社",
      departmentName: "購買部",
      title: "課長",
      email: "hanako.sato@sample.example.com",
      phone: "06-3333-4444",
      address: "大阪府大阪市北区梅田2-2-2",
    },
    {
      ownerId: member.id,
      visibility: "PRIVATE" as const,
      fullName: "鈴木 一郎",
      companyName: "テック合同会社",
      title: "CTO",
      email: "ichiro@tech.example.com",
      mobile: "080-5555-6666",
      url: "https://tech.example.com",
    },
    {
      ownerId: admin.id,
      visibility: "PRIVATE" as const,
      fullName: "高橋 次郎",
      companyName: "株式会社グローバル物産",
      departmentName: "海外事業部",
      title: "マネージャー",
      email: "jiro.takahashi@global.example.com",
      phone: "045-777-8888",
    },
  ];

  for (const data of cards) {
    await prisma.businessCard.create({
      data: {
        tenantId: tenant.id,
        status: "CONFIRMED",
        fieldConfidence: {},
        ...data,
      },
    });
  }

  // 重複候補の検出（seed 実行時に同期的に走らせる）
  const { detectDuplicatesForCard } = await import("../src/lib/duplicates/detector");
  const allCards = await prisma.businessCard.findMany({
    where: { tenantId: tenant.id },
    select: { id: true },
  });
  for (const c of allCards) {
    await detectDuplicatesForCard(c.id);
  }

  console.log("シードデータを投入しました:");
  console.log("  管理者: admin@example.com / password123");
  console.log("  メンバー: member@example.com / password123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
