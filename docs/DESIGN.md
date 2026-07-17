# Sansan風 名刺管理SaaS — 設計ドキュメント（レビュー用）

MVP設計の第1弾。DBスキーマ（ER図 + Prisma schema）、ディレクトリ構成、API設計を提示する。
レビュー承認後に Phase 1 の実装に着手する。

---

## 1. 設計方針（要件からの主要な判断）

| 論点 | 判断 | 理由 |
|---|---|---|
| マルチテナント | 全テーブルに `tenantId` を持つ行レベル分離（共有DB・共有スキーマ） | MVPとして最速。全クエリをテナントスコープ付きヘルパー経由に強制し、後のRLS/スキーマ分離移行も可能 |
| 名刺の実体 | `BusinessCard` に抽出項目（氏名・会社名等）を直接持たせる。正規化した `Company` は別テーブルで名寄せ用に紐付け | 名刺は「その時点の印刷内容のスナップショット」なので raw 値を保持し、名寄せは参照リンクで表現（Sansanと同じ思想） |
| OCR | `OcrProvider` インターフェース + `OcrJob` テーブル（生結果・マッピング結果・項目別信頼度を JSON 保持） | プロバイダー差し替え要件。生JSONを残すことで再マッピングや精度検証が可能 |
| 認証 | メール+パスワード（セッションCookie）。`AuthIdentity` テーブルで将来の SSO(SAML/OAuth) プロバイダーを追加可能に | パスワードは User 直下でなく認証手段の1つとしてモデル化 |
| 権限 | `UserRole`（ADMIN / MEMBER / VIEWER）+ 名刺単位の `visibility`（PRIVATE / TENANT） | Phase 4 の RBAC 詳細化の土台。enum 追加で拡張 |
| 検索 | PostgreSQL 全文検索。`search_text` (tsvector, GENERATED COLUMN) + GIN、ファジーマッチは pg_trgm | Prisma からは raw SQL migration で管理。`SearchService` インターフェースの背後に置き Meilisearch 等へ移行可能に |
| 画像 | `StorageService` インターフェース（ローカルディスク / S3互換）。DB には storageKey のみ | 画像バイナリをDBに入れない。配信は署名付きURL or ストリームAPI |
| 削除 | 名刺は論理削除（`deletedAt`）、マージは `mergedIntoId` で追跡 | 個人情報を扱うため誤削除復旧と監査性を優先 |
| 監査 | `ActivityLog` を最初から用意し、書き込み系操作はサービス層で必ず記録 | 要件（後付けは大変） |

---

## 2. ER図

```mermaid
erDiagram
    Tenant ||--o{ Department : has
    Tenant ||--o{ User : has
    Tenant ||--o{ BusinessCard : has
    Tenant ||--o{ Company : has
    Tenant ||--o{ Tag : has
    Tenant ||--o{ ActivityLog : has

    Department ||--o{ Department : "parent-child"
    Department ||--o{ User : belongs

    User ||--o{ AuthIdentity : "auth methods"
    User ||--o{ BusinessCard : owns
    User ||--o{ ContactEvent : records

    Company ||--o{ BusinessCard : "normalized link"
    Company ||--o{ CompanyAlias : aliases

    BusinessCard ||--o{ CardImage : images
    BusinessCard ||--o{ OcrJob : "ocr runs"
    BusinessCard ||--o{ CardTag : tagged
    BusinessCard ||--o{ ContactEvent : "contact history"
    BusinessCard ||--o{ DuplicateCandidate : "dup pair (A/B)"

    Tag ||--o{ CardTag : used
```

---

## 3. Prisma schema（全文）

```prisma
// prisma/schema.prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ---------- Enums ----------

enum UserRole {
  ADMIN   // テナント管理者：ユーザー管理・全名刺閲覧・設定
  MEMBER  // 一般：名刺の登録・編集・自分/共有名刺の閲覧
  VIEWER  // 閲覧のみ（Phase 4 で詳細化）
}

enum UserStatus {
  ACTIVE
  INVITED
  SUSPENDED
}

enum CardVisibility {
  PRIVATE // 所有者と ADMIN のみ
  TENANT  // テナント内全員に共有
}

enum CardStatus {
  PROCESSING   // アップロード直後、OCR実行中
  NEEDS_REVIEW // OCR完了、確認待ち（低信頼項目あり得る）
  CONFIRMED    // ユーザー確認済み
}

enum OcrJobStatus {
  PENDING
  PROCESSING
  COMPLETED
  FAILED
}

enum CardImageSide {
  FRONT
  BACK
}

enum DuplicateStatus {
  PENDING   // 検出済み・未対応
  MERGED    // マージ済み
  DISMISSED // 「別人」と判断
}

enum ContactEventType {
  EXCHANGE // 名刺交換（初対面）
  MEETING
  CALL
  EMAIL
  EVENT    // 展示会・セミナー等
  OTHER
}

// ---------- テナント / 組織 ----------

model Tenant {
  id        String   @id @default(cuid())
  name      String
  slug      String   @unique // URL識別子（例: acme）
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  users        User[]
  departments  Department[]
  cards        BusinessCard[]
  companies    Company[]
  tags         Tag[]
  activityLogs ActivityLog[]
}

model Department {
  id       String  @id @default(cuid())
  tenantId String
  name     String
  parentId String? // 部署階層（自己参照）

  tenant   Tenant       @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  parent   Department?  @relation("DeptTree", fields: [parentId], references: [id], onDelete: SetNull)
  children Department[] @relation("DeptTree")
  users    User[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([tenantId, parentId, name])
  @@index([tenantId])
}

model User {
  id           String     @id @default(cuid())
  tenantId     String
  departmentId String?
  email        String     @unique // ログインIDなのでグローバル一意
  name         String
  role         UserRole   @default(MEMBER)
  status       UserStatus @default(ACTIVE)
  passwordHash String? // SSOのみのユーザーは null（将来）

  tenant       Tenant         @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  department   Department?    @relation(fields: [departmentId], references: [id], onDelete: SetNull)
  identities   AuthIdentity[]
  ownedCards   BusinessCard[] @relation("CardOwner")
  contactEvents ContactEvent[]
  activityLogs ActivityLog[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([tenantId])
  @@index([tenantId, departmentId])
}

// 将来の SSO(SAML/OAuth) 用。password 認証もここに寄せられる設計だが、
// MVP では passwordHash を User に置き、外部IdP連携時にレコードを追加する。
model AuthIdentity {
  id             String  @id @default(cuid())
  userId         String
  provider       String  // "google" | "saml:<idp-id>" など
  providerUserId String  // IdP側のユーザーID (sub)
  metadata       Json?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  createdAt DateTime @default(now())

  @@unique([provider, providerUserId])
  @@index([userId])
}

// ---------- 会社（名寄せ用の正規化エンティティ） ----------

model Company {
  id             String  @id @default(cuid())
  tenantId       String
  name           String  // 表示名（代表名）
  nameNormalized String  // 正規化名（法人格除去・全半角統一・小文字化）: 名寄せキー
  domain         String? // メールドメイン（名寄せの補助キー）
  industry       String?
  url            String?
  address        String?
  memo           String?

  tenant  Tenant         @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  cards   BusinessCard[]
  aliases CompanyAlias[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@unique([tenantId, nameNormalized])
  @@index([tenantId, domain])
}

// 表記ゆれ（「(株)アクメ」「アクメ株式会社」など）を吸収するエイリアス
model CompanyAlias {
  id             String @id @default(cuid())
  companyId      String
  tenantId       String
  nameNormalized String

  company Company @relation(fields: [companyId], references: [id], onDelete: Cascade)

  @@unique([tenantId, nameNormalized])
  @@index([companyId])
}

// ---------- 名刺 ----------

model BusinessCard {
  id       String @id @default(cuid())
  tenantId String
  ownerId  String // 名刺交換した本人（アップロードした所有者）

  companyId String? // 名寄せ後の Company への参照（null = 未名寄せ）

  visibility CardVisibility @default(PRIVATE)
  status     CardStatus     @default(PROCESSING)

  // ---- OCR抽出項目（名刺に印刷されたスナップショット値） ----
  fullName        String?
  fullNameReading String? // ふりがな
  companyName     String? // 印字どおりの会社名（正規化前）
  departmentName  String?
  title           String? // 役職
  email           String?
  phone           String?
  mobile          String?
  fax             String?
  postalCode      String?
  address         String?
  url             String?
  rawText         String? // OCR全文（検索・再マッピング用）

  // 項目別信頼度 { fullName: 0.98, email: 0.42, ... } — 低信頼ハイライト用
  fieldConfidence Json?

  // ---- 接点情報 ----
  exchangedAt      DateTime? // 名刺交換日
  exchangedContext String?   // 初対面の場（展示会名など）
  lastContactedAt  DateTime? // 最終接触日（ContactEvent から更新）
  memo             String?

  // ---- ライフサイクル ----
  deletedAt    DateTime? // 論理削除
  mergedIntoId String?   // マージで統合された場合の統合先

  tenant     Tenant    @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  owner      User      @relation("CardOwner", fields: [ownerId], references: [id])
  company    Company?  @relation(fields: [companyId], references: [id], onDelete: SetNull)
  mergedInto BusinessCard?  @relation("CardMerge", fields: [mergedIntoId], references: [id], onDelete: SetNull)
  mergedFrom BusinessCard[] @relation("CardMerge")

  images        CardImage[]
  ocrJobs       OcrJob[]
  tags          CardTag[]
  contactEvents ContactEvent[]
  dupAsA        DuplicateCandidate[] @relation("DupCardA")
  dupAsB        DuplicateCandidate[] @relation("DupCardB")

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  // search_text tsvector GENERATED COLUMN + GIN index は raw SQL migration で追加
  @@index([tenantId, ownerId])
  @@index([tenantId, companyId])
  @@index([tenantId, status])
  @@index([tenantId, deletedAt, visibility])
  @@index([tenantId, email])
}

model CardImage {
  id         String        @id @default(cuid())
  cardId     String
  tenantId   String
  side       CardImageSide @default(FRONT)
  storageKey String        // StorageService 上のキー（例: {tenantId}/cards/{cardId}/{uuid}.jpg）
  mimeType   String
  sizeBytes  Int
  width      Int?
  height     Int?

  card BusinessCard @relation(fields: [cardId], references: [id], onDelete: Cascade)

  createdAt DateTime @default(now())

  @@index([cardId])
  @@index([tenantId])
}

model OcrJob {
  id       String       @id @default(cuid())
  tenantId String
  cardId   String
  provider String       // "tesseract" | "google-vision" | "mock"
  status   OcrJobStatus @default(PENDING)

  rawResult    Json?   // プロバイダーの生レスポンス
  mappedResult Json?   // 項目マッピング結果（信頼度込み）
  error        String?

  startedAt   DateTime?
  completedAt DateTime?
  createdAt   DateTime  @default(now())

  card BusinessCard @relation(fields: [cardId], references: [id], onDelete: Cascade)

  @@index([tenantId, status])
  @@index([cardId])
}

// ---------- タグ / 接点履歴 ----------

model Tag {
  id       String  @id @default(cuid())
  tenantId String
  name     String
  color    String?

  tenant Tenant    @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  cards  CardTag[]

  createdAt DateTime @default(now())

  @@unique([tenantId, name])
}

model CardTag {
  cardId String
  tagId  String

  card BusinessCard @relation(fields: [cardId], references: [id], onDelete: Cascade)
  tag  Tag          @relation(fields: [tagId], references: [id], onDelete: Cascade)

  createdAt DateTime @default(now())

  @@id([cardId, tagId])
  @@index([tagId])
}

model ContactEvent {
  id       String           @id @default(cuid())
  tenantId String
  cardId   String
  userId   String           // 記録したユーザー
  type     ContactEventType
  occurredAt DateTime
  note     String?

  card BusinessCard @relation(fields: [cardId], references: [id], onDelete: Cascade)
  user User         @relation(fields: [userId], references: [id])

  createdAt DateTime @default(now())

  @@index([tenantId, cardId, occurredAt])
}

// ---------- 重複検出 ----------

model DuplicateCandidate {
  id       String          @id @default(cuid())
  tenantId String
  cardAId  String
  cardBId  String
  score    Float           // 0.0-1.0 類似度
  reason   Json?           // { email: "exact", fullName: 0.91, ... } 判定根拠
  status   DuplicateStatus @default(PENDING)

  resolvedById String?
  resolvedAt   DateTime?

  cardA BusinessCard @relation("DupCardA", fields: [cardAId], references: [id], onDelete: Cascade)
  cardB BusinessCard @relation("DupCardB", fields: [cardBId], references: [id], onDelete: Cascade)

  createdAt DateTime @default(now())

  @@unique([cardAId, cardBId])
  @@index([tenantId, status])
}

// ---------- 監査ログ ----------

model ActivityLog {
  id       String  @id @default(cuid())
  tenantId String
  userId   String? // システム操作は null
  action   String  // "card.create" | "card.update" | "card.merge" | "user.invite" ...
  targetType String // "BusinessCard" | "User" | "Company" ...
  targetId   String
  metadata   Json?  // 変更差分など
  ipAddress  String?

  tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  user   User?  @relation(fields: [userId], references: [id], onDelete: SetNull)

  createdAt DateTime @default(now())

  @@index([tenantId, createdAt])
  @@index([tenantId, targetType, targetId])
}
```

### Prisma管理外の raw SQL migration（初回マイグレーションに含める）

```sql
-- 全文検索: 生成列 + GIN（日本語は simple 構成 + bigram的に rawText を活用。
-- 精度が必要になったら PGroonga / Meilisearch へ SearchService の実装差し替えで移行）
ALTER TABLE "BusinessCard" ADD COLUMN search_text tsvector
  GENERATED ALWAYS AS (
    to_tsvector('simple',
      coalesce("fullName",'') || ' ' || coalesce("fullNameReading",'') || ' ' ||
      coalesce("companyName",'') || ' ' || coalesce("departmentName",'') || ' ' ||
      coalesce("title",'') || ' ' || coalesce("email",'') || ' ' ||
      coalesce("address",'') || ' ' || coalesce("memo",'')
    )
  ) STORED;
CREATE INDEX business_card_search_idx ON "BusinessCard" USING GIN (search_text);

-- ファジーマッチ（重複検出・部分一致検索用）
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX business_card_fullname_trgm_idx ON "BusinessCard" USING GIN ("fullName" gin_trgm_ops);
CREATE INDEX business_card_company_trgm_idx  ON "BusinessCard" USING GIN ("companyName" gin_trgm_ops);
```

---

## 4. ディレクトリ構成

```
sansan/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts                  # デモテナント・ユーザー・名刺データ
├── public/
├── src/
│   ├── app/
│   │   ├── (auth)/              # 未ログイン層
│   │   │   ├── login/page.tsx
│   │   │   └── signup/page.tsx  # テナント作成 + 管理者登録
│   │   ├── (app)/               # 認証必須層（layout.tsxでセッション検証）
│   │   │   ├── cards/
│   │   │   │   ├── page.tsx             # 一覧（検索・フィルタ）
│   │   │   │   ├── upload/page.tsx      # 複数枚アップロード（カメラ対応UI）
│   │   │   │   └── [id]/
│   │   │   │       ├── page.tsx         # 詳細
│   │   │   │       └── edit/page.tsx    # OCR結果確認・修正（低信頼ハイライト）
│   │   │   ├── duplicates/page.tsx      # 重複候補の確認・マージ
│   │   │   ├── companies/               # Phase 2
│   │   │   ├── search/                  # Phase 2
│   │   │   ├── graph/                   # Phase 3
│   │   │   ├── dashboard/               # Phase 3
│   │   │   └── settings/                # ユーザー・部署・タグ管理
│   │   ├── api/                         # Route Handlers（下記API設計）
│   │   │   ├── auth/{signup,login,logout,me}/route.ts
│   │   │   ├── cards/route.ts
│   │   │   ├── cards/upload/route.ts
│   │   │   ├── cards/merge/route.ts
│   │   │   ├── cards/[id]/route.ts
│   │   │   ├── cards/[id]/{tags,events,duplicates,ocr}/...
│   │   │   ├── images/[id]/route.ts
│   │   │   ├── duplicates/...
│   │   │   ├── companies/...            # Phase 2
│   │   │   ├── search/route.ts          # Phase 2
│   │   │   ├── tags/...                 # Phase 2
│   │   │   ├── users/... departments/...# Phase 2
│   │   │   ├── graph/route.ts           # Phase 3
│   │   │   ├── dashboard/stats/route.ts # Phase 3
│   │   │   ├── export/csv/route.ts      # Phase 3
│   │   │   ├── import/csv/route.ts      # Phase 3
│   │   │   └── activity-logs/route.ts   # Phase 3
│   │   └── layout.tsx
│   ├── components/                      # UIコンポーネント（cards/, upload/, common/ ...）
│   ├── lib/
│   │   ├── db.ts                        # PrismaClient シングルトン
│   │   ├── auth/
│   │   │   ├── session.ts               # httpOnly Cookie セッション
│   │   │   ├── password.ts              # bcrypt/argon2
│   │   │   └── guard.ts                 # requireAuth / requireRole / テナント解決
│   │   ├── tenant.ts                    # テナントスコープ付きクエリヘルパー
│   │   ├── ocr/
│   │   │   ├── types.ts                 # OcrProvider インターフェース
│   │   │   ├── index.ts                 # env によるプロバイダー選択（Factory）
│   │   │   ├── providers/
│   │   │   │   ├── tesseract.ts
│   │   │   │   ├── google-vision.ts
│   │   │   │   └── mock.ts              # テスト・ローカル用
│   │   │   └── mapper.ts                # 生テキスト → 名刺項目マッピング（信頼度算出）
│   │   ├── storage/
│   │   │   ├── types.ts                 # StorageService インターフェース
│   │   │   ├── local.ts                 # ローカルディスク実装
│   │   │   └── s3.ts                    # S3互換実装
│   │   ├── search/
│   │   │   ├── types.ts                 # SearchService インターフェース
│   │   │   └── postgres.ts              # tsvector + pg_trgm 実装
│   │   ├── duplicates/detector.ts       # ファジーマッチ重複検出
│   │   ├── audit.ts                     # ActivityLog 記録ヘルパー
│   │   ├── company-normalizer.ts        # 会社名正規化（法人格除去等）
│   │   └── validation/                  # zod スキーマ（API入出力）
│   └── types/
├── tests/                               # vitest（unit）+ 必要に応じ Playwright
├── docker-compose.yml                   # postgres (+ MinIO)
├── .env.example
└── package.json
```

### 主要インターフェース（差し替え可能性の担保）

```ts
// lib/ocr/types.ts
export interface OcrProvider {
  readonly name: string;
  extractText(image: Buffer, mimeType: string): Promise<OcrRawResult>;
}
export interface OcrRawResult {
  fullText: string;
  blocks?: OcrTextBlock[];       // 位置情報付きブロック（対応プロバイダーのみ）
  providerPayload?: unknown;     // 生レスポンス（OcrJob.rawResult に保存）
}
// マッピングは Provider から分離（プロバイダー非依存のロジック + 位置情報があれば利用）
export interface CardFieldMapper {
  map(raw: OcrRawResult): MappedCardFields; // { fields: {...}, confidence: {...} }
}

// lib/storage/types.ts
export interface StorageService {
  put(key: string, data: Buffer, mimeType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  getSignedUrl?(key: string, expiresInSec: number): Promise<string>;
  delete(key: string): Promise<void>;
}

// lib/search/types.ts
export interface SearchService {
  searchCards(tenantId: string, query: CardSearchQuery): Promise<Paginated<CardHit>>;
}
```

---

## 5. API設計（エンドポイント一覧）

共通仕様:
- ベースパス `/api`。認証はセッションCookie（httpOnly, SameSite=Lax）
- すべての認証必須APIはセッションから `tenantId` / `userId` / `role` を解決し、クエリは必ずテナントスコープ
- 入力は zod でバリデーション。エラーは `{ error: { code, message, details? } }` 形式、適切な HTTP ステータス
- 一覧系は `?page=&limit=`（デフォルト limit=20、レスポンスに `total, page, limit`）
- 書き込み系は成功時に ActivityLog を記録

### 認証（Phase 1）

| Method | Path | 説明 | 権限 |
|---|---|---|---|
| POST | `/api/auth/signup` | テナント新規作成 + 管理者ユーザー登録 | 公開 |
| POST | `/api/auth/login` | メール+パスワードでログイン | 公開 |
| POST | `/api/auth/logout` | ログアウト | 認証済 |
| GET | `/api/auth/me` | 自分の情報（テナント・ロール含む） | 認証済 |

### 名刺（Phase 1）

| Method | Path | 説明 | 権限 |
|---|---|---|---|
| POST | `/api/cards/upload` | 名刺画像アップロード（multipart、複数枚可）。名刺レコード作成 → OCRジョブ起動。`202` でカードID配列を返す | MEMBER+ |
| GET | `/api/cards` | 一覧。`?q=&status=&ownerId=&companyId=&tagId=&visibility=&sort=` | 認証済（可視範囲のみ） |
| GET | `/api/cards/:id` | 詳細（画像・タグ・OCR信頼度・重複候補数含む） | 可視範囲 |
| PATCH | `/api/cards/:id` | 項目修正・確認（`status: CONFIRMED` 化）・visibility変更 | 所有者 or ADMIN |
| DELETE | `/api/cards/:id` | 論理削除 | 所有者 or ADMIN |
| GET | `/api/cards/:id/ocr` | OCRジョブ履歴・状態（アップロード後のポーリング用） | 可視範囲 |
| POST | `/api/cards/:id/ocr/retry` | OCR再実行 | 所有者 or ADMIN |
| GET | `/api/images/:id` | 名刺画像の配信（ストリーム or 署名URLへ302） | 親カードの可視範囲 |

### 重複検出・マージ（Phase 1）

| Method | Path | 説明 | 権限 |
|---|---|---|---|
| GET | `/api/duplicates` | 重複候補一覧（`?status=PENDING`） | 認証済（可視範囲） |
| POST | `/api/duplicates/:id/dismiss` | 「重複ではない」と判断 | 関係カードの編集権限 |
| POST | `/api/cards/merge` | `{ sourceCardId, targetCardId, fieldOverrides? }` でマージ。source は論理削除 + `mergedIntoId` 設定、画像・タグ・接点履歴は target に移管 | 両カードの編集権限 |

### 組織・共有・検索（Phase 2）

| Method | Path | 説明 | 権限 |
|---|---|---|---|
| GET/POST | `/api/users`, `/api/users/invite` | ユーザー一覧・招待 | ADMIN |
| PATCH/DELETE | `/api/users/:id` | ロール変更・無効化 | ADMIN |
| GET/POST/PATCH/DELETE | `/api/departments`, `/api/departments/:id` | 部署CRUD | ADMIN |
| GET | `/api/companies` | 名寄せ済み会社一覧（名刺数・接点人数付き） | 認証済 |
| GET | `/api/companies/:id` | 会社詳細（所属人物の名刺、社内の接点保有者一覧） | 認証済 |
| PATCH | `/api/companies/:id` | 会社情報編集 | MEMBER+ |
| POST | `/api/companies/merge` | 会社同士の名寄せ統合 | ADMIN |
| GET | `/api/search` | 横断検索 `?q=&type=cards\|companies\|people&industry=&tagId=&ownerId=` | 認証済（可視範囲） |
| GET/POST | `/api/tags`、PATCH/DELETE `/api/tags/:id` | タグCRUD | MEMBER+ |
| PUT | `/api/cards/:id/tags` | カードのタグ一括設定 | 編集権限 |
| GET/POST | `/api/cards/:id/events` | 接点履歴の取得・追加 | 可視範囲 / MEMBER+ |
| DELETE | `/api/cards/:id/events/:eventId` | 接点履歴削除 | 記録者 or ADMIN |

### 可視化・活用（Phase 3）

| Method | Path | 説明 | 権限 |
|---|---|---|---|
| GET | `/api/graph` | 人脈グラフ `?focus=company:<id>\|card:<id>\|user:<id>&depth=` → ノード/エッジJSON | 認証済（可視範囲） |
| GET | `/api/dashboard/stats` | 新規名刺推移・部署/担当者別接点数 `?from=&to=&groupBy=` | 認証済 |
| GET | `/api/export/csv` | 名刺CSVエクスポート（フィルタは `/api/cards` と同じ） | MEMBER+（監査ログ記録） |
| POST | `/api/import/csv` | CSVインポート（ヘッダマッピング、ドライラン `?dryRun=1`） | ADMIN |
| GET | `/api/activity-logs` | 監査ログ `?targetType=&targetId=&userId=&from=&to=` | ADMIN |

---

## 6. 権限モデル（可視範囲の定義）

| 操作対象 | VIEWER | MEMBER | ADMIN |
|---|---|---|---|
| 共有名刺（TENANT）閲覧 | ✅ | ✅ | ✅ |
| 自分の PRIVATE 名刺 | ✅（閲覧のみ） | ✅ | ✅ |
| 他人の PRIVATE 名刺 | ❌ | ❌ | ✅ |
| 名刺の登録・編集・削除 | ❌ | 自分の名刺のみ | 全名刺 |
| ユーザー・部署・設定管理 | ❌ | ❌ | ✅ |

「可視範囲」= `visibility = TENANT OR ownerId = 自分 OR role = ADMIN`（+ `deletedAt IS NULL`）。
この条件は `lib/tenant.ts` のクエリヘルパーに一元化し、各APIから直接 where を書かない。

---

## 7. Phase 1 実装スコープ（承認後に着手する範囲）

1. プロジェクト初期化（Next.js + TS + Tailwind + Prisma + docker-compose）
2. 認証（signup/login/logout/me、セッションCookie）
3. 名刺アップロード → OCR（Tesseract.js 実装 + mock、`OcrProvider` 抽象化）→ 項目マッピング
4. OCR結果確認・修正画面（信頼度によるハイライト）
5. 名刺CRUD（一覧・詳細・編集・論理削除、画像表示）
6. 重複検出（email完全一致 + 氏名/会社名 trigram類似）とマージ
7. unit テスト（mapper / detector / normalizer / 権限ヘルパー）と動作確認手順

---

## 8. レビューしてほしいポイント

1. **名刺と人物の分離**: MVPでは「人物（Person）」エンティティを作らず、名刺=人物として扱う（Sansanの初期モデルに近い）。同一人物の複数名刺は重複検出・マージで対応。人物マスタが必要なら Phase 2 で `Person` を追加可能な設計。この割り切りで良いか？
2. **日本語全文検索**: MVPは `simple` tsvector + pg_trgm で開始（形態素解析なし）。精度が必要なら PGroonga 導入も選択肢（Dockerで完結）。どちらを優先するか？
3. **OCRのデフォルトプロバイダー**: ローカル完結の Tesseract.js を第一実装とし、Google Vision はインターフェース実装のみ用意（APIキーがあれば切替可）。この方針で良いか？
4. **メールのグローバル一意**: `User.email` を全テナント横断で一意にしている（1メール=1テナント所属）。同一メールで複数テナント所属が必要なら `@@unique([tenantId, email])` に変更。
