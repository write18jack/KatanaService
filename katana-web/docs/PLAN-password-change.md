# 計画：パスワードの変更（本人による）

作成日: 2026-12-06
作業ブランチ: `feature/password-change`（2026-12-06 に、PR #12 のマージ後の `develop`（`6ad59bb`）から作った。D0）

## 状態

| Phase | 状態 |
|---|---|
| Phase 1：読み取り専用の調査 | **実施済み**（2026-12-06。結果は1章。コードを読んだだけで、DB・Docker・開発サーバーは使っていない） |
| Phase 2：方針の決定 | **決定**（2026-12-06。D0 はユーザーの指定で `develop` から作る。D1〜D5 は、ユーザーがすべて「おすすめ」に決めた。D4 は、Step 3-2 で前提の違いが分かった後も、ユーザーが案 A のままにすると決めた） |
| Phase 3：実装 | **完了**（2026-12-06。ブランチ `feature/password-change`）。Step 3-1（Server Action。`5e440d5`）、Step 3-2（アカウントのページ・ヘッダーのリンク・文言。`2b152c0`）、Step 3-3（文書の更新。本ファイルを加えた commit）を実装した。Step ごとに commit を分けた（ユーザーの指示）。記録は3章 |
| Phase 4：検証 | **実施中**（2026-12-06）。各 Step では、名前を指定したテスト・型検査・ESLint を行った（3章）。HEAD `b614c3a`（未commit の変更なし）で、承認を得て1回ずつ実行した：`npm test`（全体）は、事前に `vitest list --filesOnly` で 58 ファイル・統合テスト 0 件を確かめた後に実行し、58 ファイル・2,442 件が成功（終了コード0。管理者の機能の `65e8f57` の 2,402 件から 40 件増えた。この工程で加えた件数（Step 3-1 の 30 件、アカウントの画面の 8 件、ヘッダーの 2 件）と一致する）。`npm run build` は成功（終了コード0。`/[locale]/dashboard/account` を含む全ルートをビルド。どのページも実行時に描画する作り（ƒ）。`baseline-browser-mapping` のデータが古いという注意が出たが、エラーではない。DB に接続したかどうかは確かめていない）。ブラウザでの確認は、まだ行っていない |

本ファイルでは、確認できた事実だけを「確認済み」と書く。実行して確かめていない事項は「未検証」と書く。

## 0. 背景

- PR #12（`docs/PLAN-admin-onboarding.md`）で、管理者が店舗のユーザーを作れるようにした。初期パスワードは管理者が入力し、本人には別の手段で伝える（同 D4 の案 A）。
- 今は、本人がパスワードを変える機能がない。管理者が決めた初期パスワードを、本人がずっと使うことになる。同 D4 で、次の工程でパスワードの変更を作ることを勧めた。
- 管理者のユーザーの作成のフォームには、「パスワードを変える機能は、まだありません。」と書いてある（`messages/ja.json`・`en.json` の `AdminShopDetail.create.description`）。

## 1. Phase 1：調査結果（2026-12-06）

### 1-1. モデル（`prisma/schema.prisma`。確認済み）

- **User：** `password`（bcrypt のハッシュ。必須）・`updatedAt`（`@updatedAt`）。パスワードを変えた日時、セッションの版、初回の変更を求める印などの項目はない。
- パスワードの変更だけなら、スキーマを変える必要はない（`User.password` を書き換えるだけ）。

### 1-2. ログインとセッション（確認済み）

- ログイン（`auth.ts` の Credentials → `data/user.ts` の `getUserFromDb`）は、メールで探し、`bcrypt.compare` で照合し、所属店舗が有効なことを確かめる。
- セッションは JWT（`auth.config.ts` の `session: { strategy: "jwt" }`）。`maxAge` は設定しておらず、Auth.js の既定（30日。`node_modules/@auth/core/lib/init.js`）。JWT には `id`・`role`・`shopId` を入れている。
- **JWT は、パスワードを変えても無効にならない。** サーバーにセッションの記録がなく、JWT にパスワードに結び付く値もないため。ほかのブラウザでログインしているセッションは、パスワードを変えた後も、期限までそのまま使える。
- `getAuthContext()`（`lib/auth/context.ts`）は、JWT の `user.id` だけを使い、DB でユーザーがいること・所属店舗が有効なことを確かめる。role を問わない（STORE も ADMIN も通る）。
- ダッシュボードのページは `requireDashboardContext()` で認可する（未ログイン → ログイン画面、ユーザーがいない・店舗が無効 → アクセス停止の画面）。
- `proxy.ts` は、ログインしていなければ、`/`・`/login`・`/register`・`/403` 以外をログイン画面へ移す。`/dashboard/account` のような新しいページも、ログインが要る側に入る。
- ログインの試行の回数の制限は、どこにもない。

### 1-3. パスワードの扱い（確認済み）

- ハッシュは `bcryptjs` 3.0.3 の `bcrypt.hash(…, 10)`。使っているのは `actions/admin/createShopUser.ts`・`prisma/seeds/initialAdmin.ts`。照合は `data/user.ts` の `bcrypt.compare`。
- パスワードの規則は「8文字以上」だけ（`registerSchema`・`createShopUserSchema`）。上限はない。
- **bcrypt は、72バイトを超えた分を使わない。** bcryptjs 3 には、超えるかどうかを調べる `truncates()` がある（`node_modules/bcryptjs/types.d.ts`）。日本語の文字は UTF-8 で3バイトなので、24文字で72バイトになる。今の規則では、72バイトを超えるパスワードも受け付ける（ログインはできるが、73バイト目からは照合に使われない）。

### 1-4. 画面と文言（確認済み）

- `DashboardHeader` は、タイトル・「管理」（ADMIN のときだけ）・ログアウト。ほかのメニューはない。
- 自分のアカウントの情報を見るページは、ない。
- 管理者の画面（PR #12）は next-intl の翻訳を使っている。商品と取込のページは日本語を直接書いている（書き方が混ざっている）。
- フォームの見本：`app/[locale]/dashboard/admin/shops/[shopId]/_components/CreateShopUserForm.tsx`（react-hook-form + zodResolver、`useTransition`、sonner の toast、成功したらフォームを空にする）。
- Server Action とテストの見本：`actions/admin/createShopUser.ts`・`createShopUser.test.ts`（認可の結果と Prisma をモックする）。

### 1-5. テスト（確認済み）

- `lib/testing/dbConnectionPaths.test.ts` の `EXPECTED_UNIT_TEST_COUNT` は 56。通常のテストファイルを足すたびに、この数を変える。
- E2E のユーザー（`scripts/testdb-e2e.mts`）のパスワードは、テストDB の固定の操作で作る。今回の変更では触らない。

## 2. Phase 2：決めてほしいこと（案）

### D0. 作業ブランチ

- **案 A（おすすめ）：** `feature/admin-onboarding` の今の HEAD から `feature/password-change` を作る。ヘッダー（`DashboardHeader`）と、管理者のフォームの文言が PR #12 にしかないため。PR #12 がマージされた後に、`develop` へ向けて PR を作る。
- 案 B：PR #12 のマージを待ってから、`develop` から作る。
- **決定（2026-12-06）：** ユーザーの指定で、`develop` から作る。PR #12 は同日にマージ済み（`6ad59bb`）だったので、ヘッダーと管理者のフォームの文言も `develop` にある。ローカルの `develop` は origin より遅れていた（ローカルだけのコミットはなし）ので、早送りしてから作った。

### D1. 画面の場所と入口

- **案 A（おすすめ）：** `/dashboard/account`（「アカウント」）を作り、パスワードの変更のフォームを置く。ヘッダーに「アカウント」へのリンクを、ログインしているすべてのユーザー（STORE・ADMIN）に出す。後で、名前やメールの表示などを同じページに足せる。
- 案 B：`/dashboard/account/password` のように、パスワードの変更だけのページにする。

### D2. 入力の項目

- **案 A（おすすめ）：** 現在のパスワード・新しいパスワード・新しいパスワード（確認）の3つ。現在のパスワードを確かめるので、開いたままの画面を他人が使っても、パスワードを変えられない。確認の欄が一致することは、ブラウザとサーバーの両方で確かめる。
- 案 B：現在のパスワードと新しいパスワードの2つ（確認の欄なし）。打ち間違えると、本人がログインできなくなる。

### D3. 新しいパスワードの規則

- **案 A（おすすめ）：** 8文字以上（ほかと同じ）、72バイト以内（bcrypt が使う範囲）、現在のパスワードと違うこと。72バイトの上限は、この新しいフォームにだけ入れる。ユーザーの作成（`createShopUserSchema`）と最初の ADMIN（`registerSchema`）には、今回は入れない（5章）。
- 案 B：8文字以上だけ（ほかと同じ。上限なし）。

### D4. 変えた後のセッション

- **案 A（おすすめ）：** 今のセッションはそのまま使える（ログインし直さなくてよい）。ほかのブラウザのセッションは、JWT の期限（既定30日）まで無効にならない。このことを計画と PR に書き、画面にも短く書く。スキーマは変えない。
- 案 B：`User` にパスワードを変えた日時（またはセッションの版）を足し、JWT に入れて、`getAuthContext()` で DB の値と比べる。ほかのセッションを無効にできるが、migration が要り、すべてのページと Server Action の認可を通る処理を変える。別の工程にすることを勧める。
- 案 C：変えた後に、今のセッションをログアウトさせる。ほかのセッションは無効にならないので、案 A より安全になるわけではない。
- **Step 3-2 で分かったこと（2026-12-06。コードを読んで確かめた。実際の動作は未検証）：** 案 A の「ほかのセッションは JWT の期限（既定30日）まで」は、使われていないセッションの場合だけ正しい。`proxy.ts` は next-auth の `auth()` で包まれていて、リクエストのたびに、JWT を新しい期限（30日後）で署名し直し、Cookie を送り直す（`node_modules/@auth/core/lib/actions/session.js` の `newExpires` と「Refresh JWT expiry by re-signing it」、`node_modules/next-auth/lib/index.js` の `sessionResponse.headers.getSetCookie()` を応答に足す処理。next-auth 5.0.0-beta.30・@auth/core 0.41.0）。つまり、ほかのブラウザのセッションは、30日以内に1回でも使われれば期限が延び、パスワードを変えても、ログアウトするまで続く。案 B（ほかのセッションを無効にする）の必要性は、思っていたより高い。この事実を伝えた後も、ユーザーは案 A のままにすると決めた（2026-12-06）。画面の注意は、この事実に合わせて「パスワードを変えても終わりません。終わらせるには、そのブラウザや端末でログアウトしてください。」とした。

### D5. 間違いのときの表示

- **案 A（おすすめ）：** 現在のパスワードが違えば「現在のパスワードが正しくありません。」と表示する（本人はログイン済みなので、区別して困ることはない）。未ログインなどの認可の失敗は、理由を出さずに「この操作を行う権限がありません。」とする（ほかの Server Action と同じ）。回数の制限は、今回は入れない（ログインにもない。5章）。
- 案 B：現在のパスワードの間違いも、入力のエラーとまとめて「入力内容が正しくありません。」とする。

## 3. Phase 3：実装（案。D0〜D5 の決定によって変わる）

各 Step は、承認を得てから1つずつ進める。以下は、すべて「おすすめ」に決まった場合の案。

### Step 3-1：Server Action（`changePassword`）

- **`actions/validation/account-schema.ts`（新規）：** `changePasswordSchema`
  - `currentPassword`：1文字以上。
  - `newPassword`：8文字以上、72バイト以内（`TextEncoder` で数える。ブラウザでも動き、bcryptjs をブラウザに読み込まない）。
  - `confirmPassword`：`newPassword` と一致すること（エラーは確認の欄に出す）。
  - `newPassword` が `currentPassword` と違うこと（エラーは新しいパスワードの欄に出す）。
- **`actions/account/changePassword.ts`（新規）：**
  - 最初に `getAuthContext()` で認可する（DB で、ユーザーがいて店舗が有効なこと）。拒否のときは理由を出さない。
  - 変えるのは、DB 由来の `context.userId` のユーザーだけ。入力に `userId` などが入っていても使わない。
  - 入力を検証する。
  - DB からハッシュを読み、`bcrypt.compare` で現在のパスワードを確かめる。違えば D5 の文言を返す。
  - 新しいパスワードを `bcrypt.hash(…, 10)` にして、`User.password` を書き換える。
  - パスワード（現在・新しい）とハッシュは、返り値にもログにも出さない。
  - DB 障害などの例外は、そのまま伝える。
- **`actions/account/changePassword.test.ts`（新規）：** 認可の失敗、入力の検証（規則ごと）、現在のパスワードの間違い、成功（ハッシュにしてから書くこと、`context.userId` のユーザーだけを書くこと）、入力の `userId` を使わないこと、例外を伝えること。認可の結果・Prisma・bcrypt をモックする。
- `dbConnectionPaths.test.ts` の数を 56 から 57 にする。
- **実施（2026-12-06。`5e440d5`）：** 上のとおりに実装した。案との違いと、分かったこと：
  - 現在のパスワードを確かめた後の書き換えは、`updateMany` で、読んだときのハッシュを条件にした（`where: { id, password: 読んだハッシュ }`）。確かめた後に、ほかの操作でパスワードが変わっていたら、書き換えずに「現在のパスワードが正しくありません。」を返す。案には書いていなかった点。
  - 認可の後に DB でユーザーが見つからないときは、権限のエラー（理由を出さない）を返す。
  - zod 4 では、各欄に文字数のエラーがあっても、一致の確認などの `refine` が動く（テストで確かめた）。そのため、文字数のエラーと「一致しません」が同時に出ることがある。値を比べるだけなので、そのままにした。
  - 72バイトの数え方は `TextEncoder`（UTF-8）。半角72文字と日本語24文字は通り、73バイト・日本語25文字は通らないことを、テストで確かめた（Node.js の上。ブラウザでは未検証）。
- **確認：** `actions/account/changePassword.test.ts`（新規。30件）と `dbConnectionPaths.test.ts` の2ファイル・182件が成功。型検査（`tsc --noEmit`）と ESLint（変えたファイル）も成功（終了コード0）。DB には接続していない。ブラウザでは確かめていない。

### Step 3-2：アカウントのページとヘッダーのリンク

- **`/dashboard/account`（新規）：** `requireDashboardContext()` で認可し、パスワードの変更のフォームを出す。D4 の注意（ほかのブラウザのセッションは、すぐには無効にならない）を短く書く。
- **`ChangePasswordForm`（新規。クライアントのコンポーネント）：** 3つの欄は `type="password"`。現在のパスワードは `autoComplete="current-password"`、新しいパスワードは `autoComplete="new-password"`。成功したら toast を出し、フォームを空にする。
- **ヘッダー：** 「アカウント」へのリンクを、ログインしているすべてのユーザーに出す。
- **文言：** `messages/ja.json`・`en.json` に `Account` を加え、`Header` に `account` を加える。`AdminShopDetail.create.description` の「パスワードを変える機能は、まだありません。」を、「本人は、ログインした後に「アカウント」の画面でパスワードを変えられます。」のように直す。
- **テスト：** ページのテスト（新規。認可の後にフォームを出すこと、認可の失敗で移ること）、`layout.test.tsx`（ヘッダーの「アカウント」のリンク）。
- `dbConnectionPaths.test.ts` の数を 57 から 58 にする。
- **実施（2026-12-06。`2b152c0`）：** 上のとおりに実装した。ファイル：
  - 新規：`app/[locale]/dashboard/account/page.tsx`・`_components/ChangePasswordForm.tsx`・`page.test.tsx`
  - 変更：`app/[locale]/dashboard/_components/DashboardHeader.tsx`・`layout.test.tsx`・`messages/ja.json`・`messages/en.json`・`lib/testing/dbConnectionPaths.test.ts`（57 → 58）
- 案との違いと、決めたこと：
  - 画面の注意（`Account.password.sessionNotice`）は、D4 の「Step 3-2 で分かったこと」に合わせて、「ほかのブラウザや端末でのログインは、パスワードを変えても終わりません。終わらせるには、そのブラウザや端末でログアウトしてください。」とした（「30日」とは書いていない）。
  - ページのテストでは、フォームをモックせずに描いた（Server Action `changePassword` だけをモック）。3つの欄が `type="password"` で、`autocomplete` が案のとおりで、空で始まり、入力欄がこの3つだけであることを確かめた。フォームだけのテストファイルは作っていない。
  - ヘッダーの並びは「管理」（ADMIN のときだけ）→「アカウント」→ ログアウト。アイコンは lucide の `UserRound`。
  - 現在のパスワードが違うなどの、Server Action のエラーは、toast で出す（欄の下には出さない）。エラーのときは、入力した値を残す（`CreateShopUserForm` と同じ）。成功したら、3つの欄を空にする。
  - 成功の toast は、Server Action の文言を使う。`Account.password.success` は、返り値に文言がないときの予備。
  - 入力の検証の文言（`account-schema.ts`）と Server Action の文言は日本語だけで、英語の画面でも日本語で出る。管理者のフォームと同じ書き方で、今回は変えていない。
  - ページは、`requireDashboardContext()` で認可した後に文言を読む。名前やメールアドレスの表示は、入れていない（D1 で「後で足せる」とした範囲）。
- **確認：** 名前を指定した4ファイル（`account/page.test.tsx` 8件・`layout.test.tsx` 10件（2件増）・`admin/shops/[shopId]/page.test.tsx`・`dbConnectionPaths.test.ts`）の175件が成功。型検査（`tsc --noEmit`）と ESLint（変えたファイル）も成功（終了コード0）。DB には接続していない。ブラウザでは確かめていない。

### Step 3-3：文書の更新

- 本ファイルの Phase 3 を完了にする。
- `docs/PLAN-admin-onboarding.md` の D4 と「次の工程の候補」に、パスワードの変更を作ったことを書く。
- **実施（2026-12-06。本ファイルを加えた commit）：** 上のとおりに更新した。案との違い：
  - 本ファイルは、Step 3-1・3-2 の commit には入れず、この Step の commit で加えた（コードの commit と文書の commit を分けたため）。`dbConnectionPaths.test.ts` は、Step 3-1 の commit には 57 の版を、Step 3-2 の commit には 58 の版を入れた。
  - 本ファイル：D4 を案 A のままにしたこと（Phase 2 と D4）、Phase 4 の確かめたいことに「ほかのブラウザのセッション」（6）、範囲外の D4 の案 B に優先度の注記を加えた。
  - `docs/PLAN-admin-onboarding.md`：D4 と「次の工程の候補」のほかに、D3 の「後に回すもの」、Step 3-4 の `CreateShopUserForm` の記録（フォームの説明の文言を直したこと）、「次のセッションで最初に行うこと」の PR #12（マージ済み）にも、追記した。前の記録は消さずに、日付を付けて書き足した。
  - コードは変えていない。

## 4. Phase 4：検証（案）

- 各 Step で、追加・変更したテストファイルを名前を指定して実行し、型検査（`tsc --noEmit`）と ESLint を行う。
- `npm test`（全体）と `npm run build` は、承認を得て1回ずつ行う。
- ブラウザでの確認には、開発用DB と開発サーバーが要る。行うかどうかと方法は、承認を得て決める。確かめたいこと（案）：
  1. 現在のパスワードが違うと、エラーになり、パスワードは変わらない。
  2. 確認の欄が一致しないと、エラーになる。
  3. 変えた後、今のセッションはそのまま使える。
  4. ログアウトして、古いパスワードではログインできず、新しいパスワードではログインできる。
  5. STORE と ADMIN の両方で、ヘッダーに「アカウント」が出る。
  6. パスワードを変える前からほかのブラウザでログインしていたセッションが、変えた後も使えること（D4 の「Step 3-2 で分かったこと」。6章）。
- パスワードを変えると、そのユーザーの元のパスワードには戻せない（元の値を知らなければ）。ブラウザでの確認には、確認のために作ったユーザーを使う。

## 5. 範囲外

- 管理者による、ほかのユーザーのパスワードの再設定。
- パスワードを忘れたときの再設定（メールを送る仕組みがない）。
- 初回のログインで、パスワードの変更を求めること（`User` に項目が要る）。
- パスワードを変えたときに、ほかのセッションを無効にすること（D4 の案 B）。使われ続けるセッションは期限が延びるので（D4 の「Step 3-2 で分かったこと」）、次の工程の候補として、優先して検討することを勧める。
- ログインとパスワードの変更の、試行の回数の制限。
- ユーザーの作成（`createShopUserSchema`）と最初の ADMIN（`registerSchema`）に、72バイトの上限を入れること。
- 名前やメールアドレスの変更。

## 6. まだ確かめていないこと

- 72バイトの検査を `TextEncoder` で行ったときに、ブラウザ（zodResolver）とサーバーで同じ結果になること。Step 3-1 で、Node.js の上の結果はテストで確かめた。ブラウザでは未検証（Phase 4 で確かめる）。
- ほかのブラウザのセッションが、使われるたびに期限が延びること（D4 の「Step 3-2 で分かったこと」）。コードを読んで確かめただけで、実際の Cookie の動きは未検証。
- アカウントの画面とフォームの、ブラウザでの表示と動き（toast、送信中の表示、成功の後に欄が空になること、パスワードの保存の提案）。Step 3-2 では、サーバーで描いた HTML だけをテストで確かめた。

## 次のセッションで最初に行うこと

（2026-12-06 更新。Phase 2 は決定。Phase 3 は完了（commit 済み）。Phase 4 は、`npm test` と `npm run build` まで行った）

1. `CLAUDE.md` と本ファイルを読む。
2. ブランチ `feature/password-change` の HEAD と、未commit の変更を確かめる（`b614c3a` の後に、本ファイルに Phase 4 の記録を書いた。それを commit したかどうかを確かめる）。push と PR の作成は、まだしていない（ユーザーの指示があるときだけ行う）。
3. 4章の Phase 4 の残り：ブラウザでの確認を行うかどうかと方法を、承認を得て決める（開発用DB と開発サーバーが要る。確かめたいことは4章の1〜6）。
