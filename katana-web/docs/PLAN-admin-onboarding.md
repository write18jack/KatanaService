# 計画：店舗・ユーザーの登録（管理者の機能）

作成日: 2026-12-03
作業ブランチ: `feature/admin-onboarding`（2026-12-03 に `fix/authorization` の `da0952f` から作った。D0）

## 状態

| Phase | 状態 |
|---|---|
| Phase 1：読み取り専用の調査 | **実施済み**（2026-12-03。結果は1章。コードを読んだだけで、DB・Docker・開発サーバーは使っていない） |
| Phase 2：方針の決定 | **決定**（2026-12-03。ユーザーが D0〜D6 をすべて「おすすめ」に決めた。D3 の店舗の有効・無効の切り替えは、おすすめの最小の範囲に入れていないので、後に回す） |
| Phase 3：実装 | **完了**（2026-12-03。ブランチ `feature/admin-onboarding`・PR #12。Step 3-2 以降も PR #12 に足すことは、ユーザーの決定）。Step 3-1（最初の ADMIN の作り方。`ffbaf05`）、Step 3-2（管理者の画面の土台。`112ca9f`）、Step 3-3（店舗の一覧と作成。`e7d83ea`）、Step 3-4（店舗のユーザーの一覧と作成。`1a61785`）、Step 3-6（ヘッダーの「管理」リンクと文書の更新）を実装した。記録は3章。Step 3-5（店舗の有効・無効の切り替え）は D3 で後に回したので、行っていない。seed は、Phase 3 の時点では実行していない（Phase 4 で実行した） |
| Phase 4：検証 | **完了**（2026-12-06。ユーザーの承認による）。各 Step では、名前を指定したテスト・型検査・ESLint を行った。HEAD `65e8f57` で、承認を得て1回ずつ実行した（2026-12-03）：`npm test`（全体）は 56 ファイル・2,402 件が成功（終了コード0。統合テストは除外。前回の `15d798b` の 2,316 件から、この PR で加えた 86 件が増えた）、`npm run build` は成功（終了コード0。`/[locale]/dashboard/admin`・`/admin/shops`・`/admin/shops/[shopId]` を含む全ルートをビルド。どのページも実行時に描画する作りで、ビルドのときに DB を読むページはない。DB に接続したかどうかは確かめていない）。seed の実行（最初の ADMIN）とブラウザでの確認は、2026-12-05〜2026-12-06 に、開発用DB で、操作ごとに承認を得て行った（4章の「Phase 4 の記録」）。ブラウザでの8項目はすべて OK（ユーザーの報告） |

本ファイルでは、確認できた事実だけを「確認済み」と書く。実行して確かめていない事項は「未検証」と書く。

## 0. 背景

- PR #11（ブランチ `fix/authorization`）で、自己登録を閉じた（`646c393`）。そのため、新しい店舗とユーザーを作る方法が、DB を直接変えることしかない。
- CLAUDE.md では、管理者（ADMIN）が店舗・ユーザー・マスタ・運用を管理する。管理者の機能は `getAdminContext()` で認可し、JWT の role を使わない。
- `getAdminContext()` は PR #11 で用意したが、まだどこからも呼ばれていない。

## 1. Phase 1：調査結果（2026-12-03）

### 1-1. モデル（`prisma/schema.prisma`。確認済み）

- **User：** `name`・`email`（一意）・`password`（bcrypt のハッシュ）・`role`（既定は `STORE`）・`shopId`（**必須**）。有効・無効の項目も、削除日時もない。
- **Shop：** `name`（一意ではない）・`email`・`phone`・`address`（任意）・`isActive`（既定は `true`）・`nextProductSequence`。
- **User を参照するもの：** `ImportJob.executedById` は必須で、`ON DELETE RESTRICT`（この外部キーは、初期の migration `20260718054301_init` だけが定義し、後の migration は変えていない）。取込を実行したユーザーは、そのままでは物理削除できない。`Product` の作成者・更新者・削除者と `ProductHistory.changedById` は任意。
- 店舗やユーザーを「誰が作ったか」を記録する項目はない。

### 1-2. 認可とログイン（確認済み）

- `getAuthContext()`（`lib/auth/context.ts`）は、ユーザーがいて、所属店舗が有効なら通す。**ADMIN も店舗に属し、その店舗が有効でなければ拒否される。**
- `getAdminContext()` は、それに加えて DB の role が `ADMIN` でなければ `NOT_ADMIN` で拒否する。
- ログイン（`data/user.ts`）は、メール・`bcrypt.compare`・所属店舗が有効なこと、の3つを見る。
- `proxy.ts` は、JWT の role が ADMIN でなければ `/dashboard/admin` から `/403` へ移す（振り分けだけで、認可の根拠ではない）。
- ダッシュボードのページは `requireDashboardContext()` を使い、未ログインならログイン画面、ユーザーがいない・店舗が無効ならアクセス停止の画面へ移す。

### 1-3. 画面と、使えるもの（確認済み）

- `app/[locale]/dashboard` には、トップ・商品・取込のページがある。**admin のページはない。**
- `DashboardHeader` は、タイトルとログアウトだけで、メニューはない。
- shadcn/ui の部品：`button`・`card`・`dialog`・`alert-dialog`・`form`・`input`・`label`・`select`・`table`・`tabs`・`badge`・`sonner`・`alert`。
- 文言：ダッシュボードのトップは next-intl の翻訳を使い、商品と取込のページは日本語を直接書いている（書き方が混ざっている）。
- 閉じる前の `registerUser`（`3dffaf7` の版）に、再利用できる処理がある：zod の `registerSchema`（店舗名・担当者名・メール・8文字以上のパスワード。`actions/validation/auth-schema.ts` に残っている）、メールの重複の確認、`bcrypt.hash(password, 10)`、1つのトランザクションでの Shop と User の作成。
- Server Action とテストの書き方の見本：`actions/products/markSold.ts`・`markSold.test.ts`（認可の結果と Prisma をモックする）。

### 1-4. 最初の ADMIN（確認済み）

- `prisma/seed.ts` はマスタのデータだけを入れる。ユーザーは作らない。
- seed は `prisma.config.ts` にも `package.json` にも登録されていない。手で実行するもので（`docs/PLAN-test-db-isolation.md` の P8）、実行の方法はリポジトリに書かれていない。`prisma/seed.ts` は `.env` の `DATABASE_URL` に、ガードなしで接続する（同 R4）。
- DB の接続を作ってよいファイルは、`lib/prisma.ts` と `prisma/seed.ts` だけ（`lib/testing/dbConnectionPaths.test.ts` の許可リスト）。新しいスクリプトで `PrismaClient` を作ると、この静的テストが失敗する。許可リストを広げるのはガードを緩めることになるので、しない。
- 開発用DB に、今どの ADMIN がいるかは確かめていない（DB への接続には承認が要る）。→（2026-12-05 追記）Phase 4 で確かめた。自己登録で作られたと考えられる ADMIN が2人いたので、ユーザーの判断で STORE に変えた（4章の「Phase 4 の記録」）。

### 1-5. 市場データへの影響（確認済み）

- 市場の集計（`lib/market-analytics/` の `currentMetrics`・`soldMetrics`・`priceTrend`）は、商品と `Shop.isActive` で絞り込む。商品のない店舗は、集計の数字を変えない。
- 店舗の数を数える集計は、見つからなかった。

## 2. Phase 2：決めてほしいこと（案）

### D0. 作業ブランチ

- **案 A（おすすめ）：** `fix/authorization` から `feature/admin-onboarding` を作る。`getAdminContext()` が PR #11 にしかないため。PR #11 がマージされた後に、`develop` へ向けて PR を作る。
- 案 B：PR #11 のマージを待ってから、`develop` から作る。

### D1. 最初の ADMIN の作り方

- **案 A（おすすめ）：** `prisma/seed.ts` に、決まった環境変数があるときだけ、運営用の店舗と ADMIN を1人作る処理を加える。ADMIN が1人でもいれば何もしない。パスワードは環境変数から読み、表示しない。許可リストは変えない。実行は `prisma/seed.ts` を手で動かす（開発用DB への書き込みなので、毎回承認が要る）。
- 案 B：専用のスクリプト（例：`scripts/create-admin.mts`）。`lib/prisma.ts` を使えば許可リストは変えなくてよいが、`node` で直接動かしたときに読み込めるかは未検証。
- 案 C：手順書に SQL を書き、手で作る。bcrypt のハッシュを手で作る必要があり、間違えやすい。

### D2. ADMIN の所属店舗

`User.shopId` は必須なので、ADMIN もどこかの店舗に属する。

- **案 A（おすすめ）：** 運営用の店舗（例：「KatanaService 運営」）を1つ作り、ADMIN はそこに属する。スキーマは変えない。商品がなければ、市場の集計は変わらない。**注意：** 今のダッシュボードは role を見ないので、運営用の店舗でも商品の登録や取込ができてしまう。当面は運用で避け、必要になったら制限を加える。
- 案 B：`shopId` を任意にする。migration が要り、`getAuthContext()` とダッシュボード全体に影響するので、今回は勧めない。

### D3. 最初の PR の範囲

- **おすすめ（最小）：**
  1. 店舗の一覧（`/dashboard/admin/shops`。名前・有効か無効か・ユーザー数・作成日）
  2. 店舗の作成（店舗名と、任意の連絡先）
  3. 店舗の詳細（`/dashboard/admin/shops/[shopId]`）に、その店舗のユーザーの一覧と、ユーザーの作成（名前・メール・初期パスワード。role は `STORE` に固定）
- **含めるかを決めてほしいもの：** 店舗の有効・無効の切り替え。今ある `Shop.isActive` を変えるだけで、スキーマは変わらない。無効にしたときの動き（ログインできない・市場の集計から外れる・アクセス停止の画面）は、F-01 の E2E で確かめてある。
- **後に回すもの：** ユーザーの削除・無効化（User に無効の項目がなく、取込からの参照もあるので、スキーマの変更が要る）、ユーザーの店舗の移動、role の変更（ADMIN を増やすこと）、パスワードの変更と再設定、メールでの招待、承認の流れ、マスタの管理、操作の記録（誰が作ったか）。
  - 2026-12-06 追記：このうち、本人によるパスワードの変更は、ブランチ `feature/password-change` で作った（`docs/PLAN-password-change.md`）。パスワードの再設定（管理者による・忘れたとき）は、まだない。

### D4. 初期パスワードの渡し方

- **案 A（おすすめ）：** 管理者が初期パスワードを入力し、本人には別の手段で伝える。今はパスワードを変える機能がないので、本人は変えられない。次の工程で、パスワードの変更を作ることを勧める。
  - 2026-12-06 追記：本人によるパスワードの変更を、ブランチ `feature/password-change` で作った（`docs/PLAN-password-change.md`）。本人は、ログインした後に「アカウント」の画面（`/dashboard/account`）で変えられる。ユーザーの作成のフォームの説明も、そのように直した。ほかのブラウザのセッションは、パスワードを変えても終わらない（同ファイルの D4）。
- 案 B：システムが一時パスワードを作り、作った直後に1回だけ画面に表示する。
- 案 C：招待のメール。メールを送る仕組みがないので、今回は勧めない。

### D5. 同じ名前の店舗

- **案 A（おすすめ）：** 許す（`Shop.name` に一意の制約を加えない。スキーマを変えない）。一覧で見分けられるよう、作成日とユーザー数を表示する。
- 案 B：作成の Server Action で、同じ名前があれば拒否する（スキーマは変えないが、同時に作られると防げない）。

### D6. 管理者の画面への入口

- **案 A（おすすめ）：** ダッシュボードのヘッダーに「管理」へのリンクを置き、**DB の role** が ADMIN のときだけ表示する（サーバー側で `getAuthContext()` の結果を渡す）。表示は使いやすさのためで、認可は各ページと Server Action の `getAdminContext()` で行う。
- 案 B：入口を置かず、URL を直接開く。

## 3. Phase 3：実装（案。D0〜D6 の決定によって変わる）

各 Step は、承認を得てから1つずつ進める。

- **Step 3-1：最初の ADMIN の作り方**（D1・D2）。案 A なら `prisma/seed.ts` に処理を加え、環境変数の名前と、手順を `docs/` に書く。実行（開発用DB への書き込み）は別に承認を得る。
- **Step 3-2：管理者の画面の土台。** ページ用の確認の関数を作る（`getAdminContext()` を使い、未ログインならログイン画面、ユーザーがいない・店舗が無効ならアクセス停止の画面、ADMIN でなければ `/403`）。`/dashboard/admin` の入口のページ。単体テスト。
- **Step 3-3：店舗の一覧と作成。** Server Action `createShop` は、最初に `getAdminContext()` で認可する。zod で入力を確かめる。Prisma をモックした単体テスト（ADMIN 以外は拒否されて何も作らない、など）。
- **Step 3-4：店舗のユーザーの一覧と作成。** Server Action `createShopUser`：`getAdminContext()` で認可、店舗があることの確認、メールの重複の確認、`bcrypt.hash(…, 10)`、role は `STORE` に固定（入力から受け取らない）。単体テスト。
- **Step 3-5（D3 で含めるとき）：店舗の有効・無効の切り替え。** 自分が属する店舗を無効にできないようにするかを、このときに決める（運営用の店舗を無効にすると、ADMIN が誰も入れなくなるため）。
- **Step 3-6：入口と文書。** D6 のリンク、文言（ja・en）、`dbConnectionPaths.test.ts` のテストファイルの数、本ファイルと関係する文書の更新。

どの Server Action でも、JWT の role と shopId は使わない。エラーの文言に、内部の理由（`NOT_ADMIN` など）をそのまま出さない。

### Step 3-1 の記録（2026-12-03）

- **`prisma/seeds/initialAdmin.ts`（新規）：**
  - `readInitialAdminConfig(env)`：環境変数を読む。`KATANA_INITIAL_ADMIN_*` がどれもなければ `null`（作らない）。1つでもあれば、メール・パスワード・名前の3つを必須にする（打ち間違いで、黙って何もしないことを避ける）。値の規則は、自己登録と同じ `registerSchema`（名前と店舗名は100文字以内、パスワードは8文字以上）。エラーの文言に、入力された値は出さない。
  - `seedInitialAdmin(prisma, config)`：1つのトランザクションで、ADMIN が1人でもいれば何もしない。同じメールのユーザーがいれば、何も作らずに止まる（既存のユーザーを ADMIN に変えない）。どちらでもなければ、運営用の店舗と、そこに属する ADMIN を作る。パスワードは `bcrypt.hash(…, 10)` で保存する。
  - `@prisma/client` は型だけを読み込む（DB に接続しない）。
- **`prisma/seed.ts`：** DB を変える前に設定を検証し、マスタの後に最初の ADMIN を作る。ログには、店舗の名前と、作ったかどうかだけを出す（メールとパスワードは出さない）。
- **テスト：** `prisma/seeds/initialAdmin.test.ts`（新規・15件。Prisma は引数で渡すモック）。`lib/testing/dbConnectionPaths.test.ts` の通常テストのファイル数を、47から48にした。許可リストは変えていない。
- **確認：** `initialAdmin.test.ts`・`dbConnectionPaths.test.ts`（167件成功）、型検査、ESLint。**seed は実行していない。**

### Step 3-2 の記録（2026-12-03）

- **`app/[locale]/dashboard/_lib/requireAdminPageContext.ts`（新規）：** 管理者の画面のページで、表示の前に呼ぶ。`getAdminContext()` で DB の最新の role を確かめ、ADMIN なら DB 由来のコンテキストを返す。未ログインならログイン画面、ADMIN でなければ `/403`、ユーザーがいない・店舗が無効ならアクセス停止の画面へ移す（今の言語を保つ）。DB 障害などの例外は、そのまま伝える。
- **`app/[locale]/dashboard/admin/page.tsx`（新規）：** 管理者の画面の入口。見出しと説明だけ。店舗の管理への導線は Step 3-3 で加える。
- **文言：** `messages/ja.json`・`en.json` に `Admin`（`title`・`description`）を加えた。
- **テスト：** `requireAdminPageContext.test.ts`（7件）と `admin/page.test.tsx`（2件）。認可の結果（`getAdminContext`）だけをモックする。`dbConnectionPaths.test.ts` の通常テストのファイル数を、48から50にした。
- **確認：** 上の2ファイルと `dbConnectionPaths.test.ts`（161件成功）、型検査、ESLint。ブラウザでは確かめていない。

### Step 3-3 の記録（2026-12-03）

- **`actions/validation/admin-schema.ts`（新規）：** `createShopSchema`。店舗名は必須（前後の空白を除いて1〜100文字）。メールアドレス（形式・254文字以内）・電話番号（30文字以内）・住所（200文字以内）は任意。同じ名前は許す（D5）。連絡先の文字数の上限は、DB に制約がないので、この Step で決めた。
- **`actions/admin/createShop.ts`（新規）：** Server Action。最初に `getAdminContext()` で認可し、拒否の理由は出さずに「この操作を行う権限がありません。」を返す。次に入力を検証し、店舗名と連絡先だけを使って店舗を作る（空欄は `null`。`isActive` などほかの値は受け取らない。作った店舗は既定値で有効）。DB 障害などの例外は、そのまま伝える。
- **`lib/admin/shops.ts`（新規）：** `listShopsForAdmin()`。無効の店舗も含めて、新しい順に読み、ユーザー数を付けて返す。認可はしないので、呼ぶ前にページで ADMIN を確かめる。ページ分けはしない。
- **`app/[locale]/dashboard/admin/shops/page.tsx`（新規）：** `requireAdminPageContext()` の後に、作成のフォームと、店舗の一覧（店舗名・状態・ユーザー数・作成日時（日本時間））を表示する。店舗の詳細へのリンクは Step 3-4 で加える。
- **`app/[locale]/dashboard/admin/shops/_components/CreateShopForm.tsx`（新規）：** react-hook-form と同じスキーマで検証し、`createShop` を呼ぶ。結果は toast で出し、成功したらフォームを空にして `router.refresh()` する（`MarkSoldDialog` と同じやり方）。
- **入口のページ：** 店舗の管理へのリンクを加えた。
- **文言：** `Admin` に `shopsLink`・`shopsLinkDescription` を加え、`AdminShops` を新しく加えた（ja・en でキーが一致することを確かめた）。
- **テスト：** `createShop.test.ts`（18件）・`lib/admin/shops.test.ts`（2件）・`admin/shops/page.test.tsx`（5件）を追加。`admin/page.test.tsx` にリンクの確認を加えた。`dbConnectionPaths.test.ts` の通常テストのファイル数を、50から53にした。フォーム（クライアントのコンポーネント）そのものの描画は、テストしていない。
- **確認：** 上のテストと `requireAdminPageContext.test.ts`・`dbConnectionPaths.test.ts` の6ファイル（186件成功）、型検査、ESLint。ブラウザでは確かめていない。

### Step 3-4 の記録（2026-12-03）

- **`createShopUserSchema`（`actions/validation/admin-schema.ts`）：** 名前（前後の空白を除いて1〜100文字）・メールアドレス（前後の空白を除く）・初期パスワード（8文字以上。自己登録・最初の ADMIN と同じ）。role は入力に含めない。メールアドレスの大文字・小文字は変えない（ログインの照合が完全一致のため、今までと同じ扱い）。
- **`actions/admin/createShopUser.ts`（新規）：** Server Action `createShopUser(shopId, values)`。
  - 最初に `getAdminContext()` で認可し、拒否の理由は出さない。次に入力と店舗の ID を検証する。
  - 店舗がなければ「店舗が見つかりません。」。同じメールのユーザーがいれば「このメールアドレスは、すでに使われています。」。確認の後に同時に作られて一意制約に違反したとき（P2002）も、同じエラーにする。ほかの例外は、そのまま伝える。
  - role は `STORE` に固定し、店舗は引数で指定したもの（入力の `role`・`shopId` などは使わない）。パスワードは `bcrypt.hash(…, 10)` で保存し、返り値に含めない。
  - **無効の店舗にも作れる**（そのユーザーは、店舗が有効になるまでログインできない）。止める規則は、計画になかったので加えていない。
- **`getShopDetailForAdmin(shopId)`（`lib/admin/shops.ts`）：** 店舗の情報と、ユーザーの一覧（作った順。名前・メール・role・作成日時）を読む。パスワードのハッシュは読まない。店舗がなければ `null`。
- **`app/[locale]/dashboard/admin/shops/[shopId]/page.tsx`（新規）：** `requireAdminPageContext()` の後に、店舗の情報、ユーザーの作成のフォーム、ユーザーの一覧を表示する。店舗がなければ `notFound()`。無効の店舗では、ユーザーを作ってもログインできない旨を案内する。
- **`CreateShopUserForm`（新規）：** 初期パスワードは `type="password"`・`autoComplete="new-password"`。成功したらフォームを空にする（初期パスワードを画面に残さない）。初期パスワードは本人に別の手段で伝え、まだ変えられないことを、フォームの説明に書いた（D4）。（2026-12-06 追記：パスワードの変更の Step 3-2 で、「本人は、ログインした後に「アカウント」の画面でパスワードを変えられます。」に直した）
- **店舗の一覧：** 店舗名から、店舗の詳細へのリンクを張った。
- **文言：** `AdminShopDetail` を ja・en に加えた（キーが一致することを確かめた）。
- **テスト：** `createShopUser.test.ts`（22件）・`admin/shops/[shopId]/page.test.tsx`（5件）を追加。`lib/admin/shops.test.ts` に2件、店舗の一覧のページのテストにリンクの確認を加えた。`dbConnectionPaths.test.ts` の通常テストのファイル数を、53から55にした。フォームそのものの描画は、テストしていない。
- **確認：** 管理者の機能のテスト7ファイルと `dbConnectionPaths.test.ts`（8ファイル・215件成功）、型検査、ESLint。ブラウザでは確かめていない。

### Step 3-6 の記録（2026-12-03）

- **ヘッダーの「管理」リンク（D6）：** `app/[locale]/dashboard/layout.tsx` で `getAdminContext()` を呼び、DB の最新の role が ADMIN のときだけ、`DashboardHeader` に `isAdmin` を渡して「管理」（`/dashboard/admin`）へのリンクを表示する。表示のためだけで、認可は各ページと Server Action で行う。レイアウトでは移動しない（ADMIN でないときも、未ログインなどのときも、リンクを出さないだけ）。DB 障害などの例外は、そのまま伝える。
  - レイアウトは、画面を移っても描き直されないことがある。そのため、role が変わっても、再読み込みまでリンクの表示が古いことがある。
  - `proxy.ts` は JWT の role で `/dashboard/admin` を振り分ける。DB で ADMIN にしたユーザーは、ログインし直すまで、リンクを押しても `/403` へ移される（`docs/PLAN-authorization-fixes.md` の 1-3 と同じ原因）。
- **文言：** `Header` に `admin`（管理・Administration）を加えた（ja・en でキーが一致することを確かめた）。
- **テスト：** `app/[locale]/dashboard/layout.test.tsx`（新規・7件）。レイアウトが渡す `isAdmin` と、ヘッダーのリンクの有無を確かめる。`dbConnectionPaths.test.ts` の通常テストのファイル数を、55から56にした。
- **文書：** 本ファイル、`docs/PLAN-authorization-fixes.md`（PR #11 のマージ、範囲外の項目の行き先）、`docs/AUTHORIZATION-FIXES-STEP3.md`（`getAdminContext()` を使う場所ができたことの追記）を更新した。`docs/presentations/KatanaService_プロジェクト構成.pptx` は 2026-12-02 時点の資料なので、更新していない。
- **確認：** 管理者の機能のテスト・`layout.test.tsx`・`lib/auth/context.test.ts`・`initialAdmin.test.ts`・`dbConnectionPaths.test.ts` の11ファイル（269件成功）と、`app/[locale]/dashboard/page.test.tsx`、型検査、ESLint。ブラウザでは確かめていない。

### 最初の ADMIN を作る手順（2026-12-06 に、開発用DB で一度実行した。記録は4章の「Phase 4 の記録」）

1. 開発用DB に、今 ADMIN がいるかを確かめる（承認を得て DB に接続する）。自己登録で作られた ADMIN がいれば、seed は何も作らない。そのときは、その ADMIN を使うか、どうするかを決める。
2. `.env` に、次の変数を一時的に書く（`.env` は Git の対象外）。パスワードは、ログ・報告・commit に書かない。
   - `KATANA_INITIAL_ADMIN_EMAIL`（必須）
   - `KATANA_INITIAL_ADMIN_PASSWORD`（必須。8文字以上）
   - `KATANA_INITIAL_ADMIN_NAME`（必須）
   - `KATANA_INITIAL_ADMIN_SHOP_NAME`（任意。既定は「KatanaService 運営」）
3. 承認を得て、`prisma/seed.ts` を1回実行する。`npx --no-install jiti prisma/seed.ts`（`node_modules` の jiti を使い、ダウンロードしない）で動いた（2026-12-06）。`./seeds` のように拡張子を書かない import があるため、`node` でそのまま動くかは未検証。
4. ログイン画面から、その ADMIN でログインできることを確かめる。
5. `.env` から、パスワードの行を消す。ほかの `KATANA_INITIAL_ADMIN_*` の行も消す（1つでも残っていると、次に seed を実行したとき、必須の変数が足りないので止まる）。

## 4. Phase 4：検証

- 各 Step で、追加・変更したテストファイルを、名前を指定して実行する（DB・Docker・子プロセスを使わないもの）。型検査と ESLint。
- `npm test`（全体）と `npm run build` は、それぞれ承認を得て1回ずつ実行する。→ 実施した（2026-12-03。結果は状態の表の Phase 4 の行）。
- 最初の ADMIN の作成（seed）は、開発用DB への書き込みなので、承認を得てから行う。
- ブラウザでの確認には、開発用DB と開発サーバーが要る。行うかどうかと方法は、承認を得て決める。
- 統合テスト（実DB での作成のトランザクション）は、統合テストのゲートの有効化が要るので、今回は加えない案とする。

### Phase 4 の記録（2026-12-05〜2026-12-06。各操作は、ユーザーの承認を得て1回ずつ実行した）

| # | 操作 | 結果 |
|---|---|---|
| A | Docker の状態を読む（`docker ps -a`・`docker volume ls`） | 開発用のコンテナ `katana-db` はなかった（テストDB の `katana-test-db` もなかった）。ボリューム `katana-web_postgres_data` はあった（ボリュームは全部で3つ）。5433番は空き |
| B | 開発用DB の起動（`docker compose up -d db`） | 成功。コンテナ `katana-db`（`postgres:15`、5433番）を作って起動した。ボリュームは既存の `katana-web_postgres_data`（新しいボリュームはできていない）。`docker-compose.yml` の `version` は使われない、という警告だけ |
| C | 読み取り専用の確認（`docker exec katana-db psql`。READ ONLY のトランザクション） | ユーザーは ADMIN 2・STORE 0、店舗は2（有効2）。`npx prisma migrate status` は Claude Code の自動の安全判定で止められ、実行されなかった。代わりに `_prisma_migrations` を読み、手元の `prisma/migrations` の8件と名前・並びが一致し、8件とも完了・取り消しなしであることを確かめた（チェックサムは比べていない） |
| C' | 既存の ADMIN 2人を STORE に変える（ユーザーの判断。seed が ADMIN を作ることまで確かめるため） | `UPDATE "User" SET role = 'STORE' WHERE role = 'ADMIN'` を、変わった行がちょうど2行でなければ ROLLBACK する条件で実行し、2行で COMMIT した。読み直して ADMIN 0・STORE 2 |
| D | `.env` に `KATANA_INITIAL_ADMIN_*` を書く（ユーザー） | 4つすべてに値があり、`readInitialAdminConfig` の検証に通ることを、DB に接続せずに確かめた（値は表示していない）。運営用の店舗の名前は `test1-admin-shop`。`DATABASE_URL` の接続先が `localhost:5433` の `katana` であることも確かめた |
| E | seed の実行（`npx --no-install jiti prisma/seed.ts`。`node_modules` の jiti 2.6.1。ダウンロードなし） | 成功（終了コード0）。ログは「最初の ADMIN：運営用の店舗「test1-admin-shop」と、そこに属する ADMIN を1人作りました。」と「✅ Master data seeded.」だけ。読み直して ADMIN 1・STORE 2、店舗3（有効3）、ADMIN の所属は `test1-admin-shop`（有効） |
| F | `.env` からパスワードの行を消す（ユーザー） | パスワードの記述がないことを、変数の名前だけで確かめた |
| G | 開発サーバーの起動（`npm run dev`。開発用DB を使う） | `Ready in 632ms`、`http://localhost:3000`（同じネットワークの `192.168.151.15:3000` でも待ち受けた） |
| H | ブラウザでの確認（ADMIN のパスワードを知るユーザーが操作した） | 下の8項目すべて OK（ユーザーの報告）。確認のあいだ、開発サーバーのログに、エラーにあたる行は出なかった |
| I | 件数の確認と停止 | 読み取り専用で、ADMIN 1・STORE 3、店舗4（有効4）。開発サーバーを止めた（3000番は空き、プロセスなし）。開発用DB を `docker compose stop db` で止めた（`katana-db` は停止の状態で残り、ボリュームはそのまま。5433番は空き） |

**ブラウザで確かめた8項目（すべて OK）**

1. seed で作った ADMIN でログインすると `/ja/dashboard` に移り、ヘッダーに「管理」が出る。
2. 「管理」から `/ja/dashboard/admin` に移り、「店舗の管理」のカードが出る。
3. 店舗の一覧に、`test1-admin-shop`（有効・ユーザー1人）と、前からある店舗2つが出る。
4. 店舗を作れる（店舗名が空ならエラー。作ると toast が出て、一覧の先頭にユーザー0人で出る）。
5. 店舗の詳細でユーザーを作れる（一覧に「店舗（STORE）」で出る。同じメールではエラー）。
6. 作った STORE のユーザーでログインし直すと、「管理」が出ず、`/ja/dashboard/admin` は `/ja/403` に移る。
7. （PR #11 の確認）ログアウトした状態で `/ja/register` に案内が出て、トップとログイン画面に登録へのリンクがない。
8. （PR #11 の確認）`/en/dashboard` からヘッダーでログアウトすると `/en/login` に移る。

**開発用DB と `.env` に残ったもの**

- seed で作った運営用の店舗 `test1-admin-shop` と、ADMIN 1人。
- 確認で作った店舗1つと、STORE のユーザー1人（名前はユーザーが入力した。削除の機能はない）。
- STORE に変えた、前の ADMIN の2人。ID は `ce22e402-f32e-4d7d-8663-4b8a7332018f`・`fc699c77-0990-43c4-9b52-570483c19c19`。元に戻すときは、承認を得て `UPDATE "User" SET role = 'ADMIN' WHERE id IN ('ce22e402-f32e-4d7d-8663-4b8a7332018f', 'fc699c77-0990-43c4-9b52-570483c19c19');` を実行する。
- `.env` には、ユーザーが F を終えた時点で、`KATANA_INITIAL_ADMIN_EMAIL`・`_NAME`・`_SHOP_NAME` の3行が残っていた。このまま seed を実行すると、パスワードの変数が足りないので、マスタを入れる前に止まる。消すことを勧めた。

## 5. 範囲外

- D3 の「後に回すもの」のすべて。
- 自己登録を再び開けること。
- `proxy.ts` の `publicRoutes` の `/register` と、`messages/*.json` の `noAccount`・`registerHere` の整理。

## 6. まだ確かめていないこと

- D1 の案 B で、`node` から `lib/prisma.ts` を読み込めるか。

## 次のセッションで最初に行うこと

（2026-12-06 更新。Phase 3・Phase 4 は完了。PR #11 はマージ済み。開発用DB と開発サーバーは止めてある）

1. `CLAUDE.md` と本ファイルを読む。
2. ブランチ `feature/admin-onboarding` の HEAD と、未commit の変更がないことを確かめる。PR #12 の状態を確かめる。
3. PR #12 のマージを待つ。開発用DB を使うときは、承認を得て `docker compose start db` で動かす。（2026-12-06 追記：PR #12 はマージ済み（`6ad59bb`））
4. 次の工程の候補：パスワードの変更（D4）、店舗の有効・無効の切り替え（Step 3-5）、D3 の「後に回すもの」。
   - 2026-12-06 追記：パスワードの変更（本人による）は、ブランチ `feature/password-change` で作った（`docs/PLAN-password-change.md`）。そこで分かったことから、パスワードを変えたときにほかのセッションを無効にすること（同ファイルの D4 の案 B）も、候補に加える。
   - 2026-12-08 追記：パスワードを変えたときにほかのセッションを止めることと、ログインからの最長期間（7日）は、`docs/PLAN-session-hardening.md` で作った（ブランチ `feature/session-hardening`。`df03738`・`17eeee2`・`968d4ed`。2026-12-08 の時点で未push）。
