# Meishi Cloud — 法人向け名刺管理・人脈可視化SaaS（MVP）

名刺をスキャン・OCRでデジタル化し、組織内で共有・検索できる名刺管理システム。
設計ドキュメントは [docs/DESIGN.md](docs/DESIGN.md) を参照。

## 技術スタック

- Next.js (App Router) + TypeScript + Tailwind CSS
- PostgreSQL + Prisma ORM
- OCR: `OcrProvider` インターフェースで抽象化（Tesseract.js / Google Vision / mock）
- ストレージ: `StorageService` インターフェースで抽象化（ローカルディスク / S3互換）
- 認証: メール+パスワード（HMAC署名付きセッションCookie）、将来のSSOを見据えた `AuthIdentity` 設計

## セットアップ

```bash
# 1. 依存関係のインストール
npm install

# 2. PostgreSQL の起動（Docker を使う場合）
docker compose up -d postgres

# 3. 環境変数の設定
cp .env.example .env
# DATABASE_URL 等を必要に応じて編集
# ローカルでOCRエンジンなしに試す場合は OCR_PROVIDER=mock に変更

# 4. DBマイグレーション + Prisma Client 生成
npx prisma migrate deploy
npx prisma generate

# 5. デモデータ投入（任意）
npm run db:seed

# 6. 起動
npm run dev
# → http://localhost:3000
```

デモアカウント（シード投入後）:

| ロール | メール | パスワード |
|---|---|---|
| 管理者 | admin@example.com | password123 |
| メンバー | member@example.com | password123 |

> **マイグレーションについて**: 初回マイグレーションには Prisma 管理外の raw SQL
> （tsvector 生成列・pg_trgm インデックス）が含まれるため、適用は `prisma migrate deploy` を使うこと。
> 新しいマイグレーションを作る際は `prisma migrate dev --create-only` で SQL を確認してから適用する。

## OCRプロバイダー

`OCR_PROVIDER` 環境変数で切り替え:

| 値 | 説明 |
|---|---|
| `tesseract`（デフォルト） | ローカル完結・APIキー不要。初回実行時に日本語学習データをCDNから取得 |
| `google-vision` | Google Cloud Vision API。`GOOGLE_VISION_API_KEY` が必要。精度が高い |
| `mock` | 固定の名刺テキストを返す。オフライン開発・テスト用 |

## テスト

```bash
npm test           # vitest（unit: OCRマッピング / 重複スコア / 権限 / セッション / 正規化）
npm run typecheck  # TypeScript
npm run build      # 本番ビルド
```

## Phase 1 動作確認手順

1. **組織登録**: `/signup` で会社名・氏名・メール・パスワードを入力 → 管理者として登録されログイン状態になる
2. **アップロード**: `/cards/upload` で名刺画像を複数枚選択（スマホではカメラ起動）→ アップロード
   - 各カードが「OCR処理中」→ 完了後「結果を確認する」リンクが表示される
3. **OCR結果の確認・修正**: 確認画面で抽出された項目を確認
   - 信頼度70%未満の項目は黄色でハイライトされる
   - 修正して「確認済みにして保存」→ ステータスが「確認済み」になる
4. **一覧・検索**: `/cards` で氏名・会社名・メール等の部分一致検索、ステータスフィルタ
5. **詳細**: カードをクリック → 画像・全項目・OCR全文の閲覧、OCR再実行・削除
6. **重複検出**: 同じメールアドレス or 類似した氏名+会社名の名刺を登録すると `/duplicates` に候補が出る
   - 「こちらを残してマージ」→ 画像・履歴が統合され、統合元は論理削除される
   - 「重複ではない」→ 候補が却下される（再検出でも復活しない）
7. **権限**: メンバーは他人の「個人」名刺を閲覧不可。「組織共有」名刺は全員が閲覧可。編集は所有者と管理者のみ

## ディレクトリ構成（抜粋）

```
src/
├── app/
│   ├── (auth)/          # login / signup
│   ├── (app)/           # 認証必須画面（cards, duplicates）
│   └── api/             # Route Handlers
├── components/
├── lib/
│   ├── auth/            # セッション・パスワード・ガード
│   ├── ocr/             # OcrProvider 抽象化 + マッパー + パイプライン
│   ├── storage/         # StorageService 抽象化（local / s3）
│   ├── duplicates/      # 重複検出
│   ├── cards/           # マージ処理
│   ├── tenant.ts        # テナントスコープ・可視範囲（一元管理）
│   └── audit.ts         # 監査ログ
└── types/
prisma/                  # schema / migrations / seed
tests/                   # vitest unit tests
```

## ロードマップ

- **Phase 2**: 部署・ユーザー招待、会社名寄せ、横断検索、タグ・接点履歴
- **Phase 3**: 人脈グラフ可視化、ダッシュボード、CSVエクスポート/インポート、監査ログ画面
- **Phase 4**: メール/カレンダー連携、外部CRM連携API、RBAC詳細化
