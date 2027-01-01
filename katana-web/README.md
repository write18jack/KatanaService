# 刀市場分析プラットフォーム

## 概要

刀市場分析プラットフォームは、刀販売店向けの市場分析・在庫管理サービスです。

各店舗が登録した販売商品の情報をもとに、市場全体の価格動向や市場傾向を分析し、商品の価格決定を支援します。

また、各店舗は自社商品の登録・編集・Excel/CSVによる一括取込ができます。

---

# システム目的

本サービスは以下を目的としています。# システム概要図

![System Architecture](docs/images/system-architecture.png)

# ER図

![ER Diagram](docs/images/er-diagram.png)

# 画面遷移図

![Screen Flow](docs/images/screen-flow.png)

- 市場価格の参考指標を提供する
- 各店舗の商品管理を効率化する
- 販売履歴・価格履歴を蓄積する
- Excel/CSVによる一括更新を可能にする

---

# システム全体構成図

```text
┌──────────────────────────────┐
│         利用者（店舗）          │
└──────────────┬───────────────┘
               │
               ▼
      Next.js (App Router)
               │
      ┌────────┴────────┐
      │                 │
      ▼                 ▼
市場分析               自社管理
(Market)            (Products)
      │                 │
      └────────┬────────┘
               ▼
       Route Handlers(API)
               │
               ▼
         Service Layer
               │
               ▼
           Prisma ORM
               │
               ▼
          PostgreSQL
               │
      ┌────────┴─────────┐
      │                  │
      ▼                  ▼
   商品データ         マスタデータ
(products)     (makers, grades...)
```

# システム全体構成図

```text
             店舗ユーザー
                   │
      ┌────────────┴─────────────┐
      │                          │
      ▼                          ▼
 市場分析画面               自社管理画面
      │                          │
      └────────────┬─────────────┘
                   ▼
            Next.js(App Router)
                   │
        Route Handlers(API)
                   │
         ┌─────────┴──────────┐
         │                    │
         ▼                    ▼
    商品管理Service      Excel取込Service
         │                    │
         └─────────┬──────────┘
                   ▼
                Prisma
                   │
                   ▼
             PostgreSQL
                   │
      ┌────────────┼──────────────────────────┐
      ▼            ▼            ▼             ▼
   products   product_histories price_histories masters
```

## システム構成

|レイヤー|役割|
|---------|------|
|Frontend|Next.js(App Router)|
|API|Route Handlers|
|Business Logic|Service Layer|
|ORM|Prisma|
|Database|PostgreSQL|
|Storage|Excel/CSV Import|

# 主な機能

## 市場分析

- 市場商品一覧（検索・商品詳細）
- 平均価格分析
- 刀種別分析
- 時代別分析
- 作者別分析
- 価格推移分析

※ 市場分析では店舗情報は表示されません。

### 市場の商品の検索

- 参加店舗の販売中の商品か、SOLDの商品を、品名・価格の範囲・市場条件（種類、格付けなど8つ）で探せます。
- 店舗、管理番号、登録や更新をした人、正確な日時は、画面に送りません。掲載と販売の時期は年月だけを表示します。
- 自店の商品には「自店」の印が付きます。ADMIN にも、ほかの店舗の名前は表示しません。
- SOLDの価格は最後の掲載価格で、実際の成約価格ではありません。
- 品名は、ほかの店舗にも表示されます。品名に店舗名を書かないように、参加店舗へ伝えてください。
- 非表示の商品と、無効な店舗の商品は出ません。

---

## 自社管理

- 商品一覧
- 商品登録
- 商品編集
- 商品詳細
- SOLD管理
- 商品の非表示（間違えて登録した商品）
- Excel/CSV取込
- 取込履歴

---

## マスタ管理

- 作者
- 格付
- 位列
- 時代
- 伝
- 刀種
- 鑑定者

---

# システム構成

```
Next.js
      │
      ▼
Route Handler(API)
      │
      ▼
Prisma ORM
      │
      ▼
PostgreSQL
```

---

# 技術スタック

|分類|技術|
|------|------|
|Frontend|Next.js 15|
|Language|TypeScript|
|UI|Tailwind CSS|
|Authentication|NextAuth|
|ORM|Prisma|
|Database|PostgreSQL|
|Validation|Zod|
|Runtime|Node.js|
|Container|Docker Compose|

---

# ディレクトリ構成

```
katana-service/

├── app/
├── components/
├── lib/
├── prisma/
├── public/
├── docs/
├── scripts/
└── docker/
```

---

# ドキュメント一覧

```
docs/

01_要件定義書.docx
02_業務フロー設計書.docx
03_画面設計書.docx
04_画面遷移図.drawio
05_DB設計書.docx
06_ER図.drawio
07_API設計書.docx
08_ExcelCSV取込仕様書.docx
09_認可・権限設計書.docx
10_マスタ管理設計書.docx
11_バリデーション設計書.docx
README.md
```
# 設計資料

設計書は `docs` フォルダに格納しています。

|No.|ドキュメント|内容|
|---:|-----------|------|
|01|[要件定義書](docs/01_要件定義書.docx)|システム全体要件|
|02|[業務フロー設計書](docs/02_業務フロー設計書.docx)|業務フロー|
|03|[画面設計書](docs/03_画面設計書.docx)|画面仕様|
|04|[画面遷移図](docs/04_画面遷移図.drawio)|画面遷移|
|05|[DB設計書](docs/05_DB設計書.docx)|テーブル設計|
|06|[ER図](docs/06_ER図.drawio)|ER図|
|07|[API設計書](docs/07_API設計書.docx)|API仕様|
|08|[ExcelCSV取込仕様書](docs/08_ExcelCSV取込仕様書.docx)|Excel取込|
|09|[認可・権限設計書](docs/09_認可・権限設計書.docx)|認証・認可|
|10|[マスタ管理設計書](docs/10_マスタ管理設計書.docx)|マスタ設計|
|11|[バリデーション設計書](docs/11_バリデーション設計書.docx)|入力チェック|

---

# 開発環境

## 必要環境

- Node.js
- Docker
- Docker Compose
- PostgreSQL

---

# セットアップ

```bash
git clone <repository>

cd katana-service

npm install
```

---

## Docker起動

```bash
docker compose up -d
```

---

## Prisma

```bash
npx prisma generate

npx prisma migrate dev
```

---

## 開発サーバ起動

```bash
npm run dev
```

---

# Excel/CSV取込フロー

```
Excel作成

↓

アップロード

↓

取込内容確認

↓

ファイルの種類の選択（全在庫／追加・更新だけ）

↓

差分判定（登録・更新・SOLD・販売中に戻る商品の確認）

↓

確定

↓

履歴保存

↓

市場分析へ反映
```

取り込むたびに、ファイルの種類を店舗が選びます。

|ファイルの商品|全在庫|追加・更新だけ|
|---|---|---|
|新しい商品|登録|登録|
|販売中の商品|更新|更新|
|SOLDの商品|更新し、販売中に戻す|更新し、販売中に戻す|
|エラーの行の商品|変えない|変えない|
|非表示の商品|変えない|変えない|
|**ファイルにない販売中の商品**|**SOLDにする**|変えない|

- SOLDになる商品と販売中に戻る商品は、確定の前に一覧で確認できます。
- SOLDの日時は、実際に売れた日ではなく、取込を確定した時刻です。
- 次のときは、「全在庫」では確定できません：商品コードが読めないエラーの行がある、アップロードの後に別の取込が確定している。
- 販売済みの商品は、商品の詳細画面からも販売中へ戻せます。

---

# 商品の非表示

間違えて登録した商品は、商品の詳細画面から非表示にできます。商品と履歴は残るので、後から元の状態のまま表示に戻せます。

- 商品の一覧と自店の件数に出なくなります。一覧の状態で「非表示」を選ぶと見られます。
- 市場分析から、過去の月の分も含めて除かれます。売れた商品は、非表示にせず「販売済みにする」を使います。
- 取込のファイルに載っていても取り込みません。確定の前に一覧で確認できます。
- 表示に戻すまで、編集・販売済みの操作と、同じ管理番号での登録はできません。

---

# 権限

|機能|STORE|ADMIN|
|------|:---:|:---:|
|市場分析|〇|〇|
|自社商品管理|〇|〇|
|Excel取込|〇|〇|
|マスタ管理|×|〇|
|ユーザー管理|×|〇|

---

# データベース概要

主要テーブル

- shops
- users
- products
- product_histories
- price_histories
- import_jobs
- import_rows

マスタ

- makers
- grades
- ranks
- periods
- traditions
- categories
- appraisers

---

# 開発ルール

## コーディング

- TypeScript Strict Mode
- ESLint
- Prettier

---

## DB

- Prisma Migrationを使用する
- 手動SQL更新は禁止

---

## Git運用

main

↓

develop

↓

feature/xxxx

↓

Pull Request

↓

Review

↓

Merge

---

# 将来拡張

- AI価格予測
- オークションデータ連携
- 海外市場分析
- REST API公開
- CSVエクスポート
- ダッシュボード分析
- メール通知
- 在庫アラート

---

# ライセンス

Private Project

---

# 更新履歴

|Version|Date|Description|
|--------|------|-----------|
|1.0.0|2026-07|初版作成|
