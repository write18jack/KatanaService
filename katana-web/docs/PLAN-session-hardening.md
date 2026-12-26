# 計画：セッションの期限と、パスワードの変更でほかのセッションを止めること

作成日: 2026-12-08
作業ブランチ: `feature/session-hardening`（2026-12-08 に、PR #13 のマージ後の `develop`（`d179a60`）から作った。D0）

## 状態

| Phase | 状態 |
|---|---|
| Phase 1：読み取り専用の調査 | **実施済み**（2026-12-08。結果は1章。コードと `node_modules` を読んだだけで、DB・Docker・開発サーバーは使っていない） |
| Phase 2：方針の決定 | **決定**（2026-12-08。ユーザーが D0〜D5 をすべて「おすすめ」に決めた） |
| Phase 3：実装 | **完了**（2026-12-08。ブランチ `feature/session-hardening`）。Step 3-1（ログインからの最長期間。`df03738`）・Step 3-2（パスワードの変更で、セッションを止める。`17eeee2`）・Step 3-3（パスワードを変えた後。`968d4ed`）・Step 3-4（文書の更新。本ファイルを加えた commit）。Step ごとに commit を分けた（ユーザーの指示）。各 Step で、名前を指定したテスト・型検査・ESLint を行った。記録は3章 |
| Phase 4：検証 | **完了**（2026-12-26）。`npm test`（全体）は成功（63 ファイル・2,537 件。終了コード0）。`npm run build` は成功（終了コード0。`/[locale]/session-ended` とログイン画面を含む全ルートをビルド。ダミーの `DATABASE_URL`・`AUTH_SECRET` で実行し、DB に接続しないことも確かめた）。ブラウザでの確認は、必須の項目（2・3・6）がすべて OK（2026-12-26。`docs/SESSION-HARDENING-BROWSER-CHECK.md`）。記録は4章の「Phase 4 の記録」 |

本ファイルでは、確認できた事実だけを「確認済み」と書く。実行して確かめていない事項は「未検証」と書く。

## 0. 背景

- PR #13（`docs/PLAN-password-change.md`）で、本人がパスワードを変えられるようにした。`develop` にマージ済み（`d179a60`）。
- その工程で、次の2つが分かった（同ファイルの D4）。
  - セッション（JWT）は、使われるたびに期限が延びる。ログインからの最長期間がない。
  - パスワードを変えても、ほかのブラウザや端末のセッションは終わらない。
- ユーザーの決定（2026-12-07）：この2つは、別の工程として、計画から作る。

## 1. Phase 1：調査結果（2026-12-08。確認済み）

### 1-1. セッションの作り（Auth.js）

- next-auth 5.0.0-beta.30・@auth/core 0.41.0。`auth.config.ts` で `session: { strategy: "jwt" }`。`maxAge`・`updateAge` は設定していない。
- `maxAge` の既定は30日で、「使われていないセッションが、どれだけで切れるか」を決める（`node_modules/@auth/core/index.d.ts` の説明）。`updateAge` は、DB にセッションを保存する方式のときだけ使われる（`node_modules/@auth/core/lib/actions/session.js`）。
- セッションを確かめるたびに、JWT を新しい期限で署名し直し、Cookie を送り直す（同 `session.js`）。`proxy.ts` は next-auth の `auth()` で包まれていて、その Cookie を応答に足す（`node_modules/next-auth/lib/index.js`）。そのため、30日以内に1回でも使われるセッションは終わらない。
- 署名し直すたびに、`iat`（発行の時刻）も新しくなる（`node_modules/@auth/core/jwt.js` の `setIssuedAt()`）。ログインした時刻は、今の JWT からは分からない。
- `jwt` callback が `null` を返すと、Auth.js は Cookie を消し、セッションなしになる。`jwt` callback が例外を投げたときも、Cookie を消す（同 `session.js`）。そのため、`jwt` callback で DB を読むと、DB の一時的な障害で、使っている人がログアウトされる。
- Cookie の名前は `authjs.session-token`（HTTPS では `__Secure-` が付く）。`httpOnly`・`sameSite: lax`（`node_modules/@auth/core/lib/utils/cookie.js`）。中身の JWT は暗号化されている（JWE。`index.d.ts` の説明）。
- JWT に入れているのは `id`・`role`・`shopId` で、ログインのときだけ入れる（`auth.config.ts` の `jwt` callback。型は `types/next-auth.d.ts`）。
- Credentials のログインは、JWT のセッションでしか使えない。DB のセッションと Credentials だけの組み合わせは、`UnsupportedStrategy` になる（`node_modules/@auth/core/lib/utils/assert.js`）。DB にセッションを保存する方式（サーバーで取り消せる）にするには、ログインの仕組みから変える必要がある。
- クライアントでセッションを読むところ（`useSession`・`SessionProvider`）はない。`/api/auth/session` は、Auth.js が出している（`app/api/auth/[...nextauth]/route.ts`）。

### 1-2. 認可と画面の移り方

- `getAuthContext()`（`lib/auth/context.ts`）は、`auth()` の `user.id` で DB のユーザーを読み、ユーザーがいて所属店舗が有効なことを確かめる。拒否の理由は `UNAUTHENTICATED`・`USER_NOT_FOUND`・`SHOP_INACTIVE`。DB 障害は、そのまま伝える。ダッシュボードのページ（`requireDashboardContext()`・`requireAdminPageContext()`）と Server Action は、これ（または `getAdminContext()`）で認可する。すべての場所がこれを通るかは、今回は数えていない（Phase 3 で確かめる）。
- 理由ごとの移り先：`requireDashboardContext()` は、`UNAUTHENTICATED` ならログイン画面、ほかはアクセス停止の画面。`requireAdminPageContext()` は、`NOT_ADMIN` なら `/403`、ほかは同じ。Server Action は、拒否の理由を出さない。
- `proxy.ts` は、JWT があればログイン済みとみなし、`/login`・`/register` から `/dashboard` へ移す。そのため、DB で拒否したセッションをログイン画面へ移すと、ループする。アクセス停止の画面は、このためにダッシュボードの外に置き、ログアウトのボタンを置いている（表示しただけではログアウトしない）。
- `proxy.ts` は `@/auth`（Credentials と `getUserFromDb` を含む）を読み込み、マッチするすべてのリクエストで動く。
- `app/[locale]/page.tsx` と `components/header.tsx` は、`auth()` を直接使っている。

### 1-3. パスワードの変更（PR #13）

- `changePassword`（`actions/account/changePassword.ts`）は、`User.password` を書き換えるだけ。今のセッションも、ほかのセッションも、そのまま使える。
- アカウントの画面には、「ほかのブラウザや端末でのログインは、パスワードを変えても終わりません。終わらせるには、そのブラウザや端末でログアウトしてください。」と出している（`Account.password.sessionNotice`）。

### 1-4. スキーマとテストDB の道具（スキーマを変える場合）

- `User` には、パスワードを変えた日時やセッションの版などの項目はない。migration は8件。
- migration の件数8は、テストDB の道具の4か所で固定している：`lib/testing/testDbChecksums.ts`（`EXPECTED_MIGRATION_COUNT`）・`testDbCatalogRunner.ts`・`testDbSchemaDiffRunner.ts`・`testDbReadOnlyRoleRunner.ts`。`lib/testing/testDbState.test.ts` は、migration の名前を並べて確かめている。
- そのため、migration を1件足すと、これらの更新と、テストDB への適用（固定のゲートの有効化。承認が要る。CLAUDE.md）が要る。

## 2. Phase 2：決めてほしいこと（案）

### D0. 作業ブランチ

- **案 A（おすすめ）：** `develop`（`d179a60`。PR #13 のマージ後）から `feature/session-hardening` を作る。ローカルの `develop` が origin より遅れていれば、早送りしてから作る。
- **決定（2026-12-08）：** 案 A。ローカルの `develop`（`6ad59bb`）は origin より7件遅れていた（ローカルだけのコミットはなし）ので、早送りしてから作った。

### D1. 作るもの

- **案 A（おすすめ）：** ①ログインからの最長期間と、②パスワードを変えたら、すべてのセッションを終わらせること、の両方。
- 案 B：①だけ。
- 案 C：②だけ。
- **決定（2026-12-08）：** 案 A。

### D2. ログインからの最長期間の長さ（①）

- **案 A（おすすめ）：7日。** 週に1回は、ログインし直すことになる。
- 案 B：24時間。毎日ログインし直す。いちばん短いが、手間が多い。
- 案 C：30日。
- **決定（2026-12-08）：** 案 A（7日）。

作り（どの案でも同じ）：
- ログインしたときに、ログインした時刻を JWT に入れる（`iat` は署名し直すたびに変わるので使えない。1-1）。
- `jwt` callback で、最長期間を過ぎていたら `null` を返す。Auth.js が Cookie を消し、proxy がログイン画面へ移す。DB は読まない。
- `maxAge`（使わない期間の上限。30日）は変えない。最長期間より長いので、実際には最長期間で切れる。

### D3. パスワードを変えたら、ほかのセッションを止める方法（②）

- **案 A（おすすめ）：パスワードのハッシュから作った値を JWT に入れ、DB と比べる。スキーマは変えない。**
  - ログインのときに、DB のパスワードのハッシュから、`AUTH_SECRET` を鍵にした HMAC を作り、JWT に入れる（ハッシュそのものは入れない）。
  - `getAuthContext()` で、DB のハッシュから同じ値を作り、JWT の値と比べる。違えば拒否する（新しい理由 `SESSION_REVOKED`）。`getAuthContext()` はすでに DB を読んでいるので、読む回数は増えない（読む列に `password` を足す）。
  - パスワードを変えるとハッシュが変わるので、それより前にログインしたセッションは、すべて止まる。Django などと同じ考え方。
  - 値は、セッションの情報（`auth()` の戻り値）に入れる。`/api/auth/session` で本人には見えるが、HMAC なので、パスワードもハッシュも分からない。
  - パスワードを変えずに、全端末をログアウトさせることはできない（その必要が出たら、案 B に移る）。
- 案 B：`User` に日時の項目（たとえば `sessionsRevokedAt`。この日時より前のログインを無効にする）を足し、ログインした時刻（D2）と比べる。
  - パスワードの変更のほかに、「全端末からログアウト」や、管理者による強制ログアウトにも使える。
  - migration が要る。テストDB の道具の4か所の更新と、テストDB への適用（ゲートの有効化。承認が要る）も要る（1-4）。
- 案 C：`jwt` callback で、毎回 DB を読んで比べる。proxy のすべてのリクエストで DB を読み、DB の一時的な障害で、使っている人がログアウトされる（1-1）。勧めない。
- **決定（2026-12-08）：** 案 A（スキーマは変えない）。

止めたセッションの画面（案 A・案 B で同じ）：
- ログイン画面へは移せない（proxy でループする。1-2）。
- アクセス停止の画面と同じ作りの、新しい画面（たとえば `/session-ended`）を作る。「パスワードが変更されたため、ログインし直してください。」と、ログアウトのボタンを出す。
- Server Action は、今までどおり、理由を出さずに拒否する。

### D4. パスワードを変えた本人のセッション（②）

- **案 A（おすすめ）：本人もログアウトし、ログイン画面へ移る。** ログイン画面に「パスワードを変更しました。新しいパスワードでログインしてください。」を出す。D3 の作りでは、本人のセッションも止まるので、それに合わせる。
- 案 B：本人のセッションは続ける。next-auth の `unstable_update` で、新しい値の JWT を作り直す。名前のとおり、安定していない API に頼る。
- **決定（2026-12-08）：** 案 A。

### D5. この変更を入れた時点で、今あるセッション

- **案 A（おすすめ）：** 新しい値（ログインした時刻、パスワードから作った値）を持たない JWT は、無効にする。入れた後、全員が1回ログインし直す。
- 案 B：持たない JWT も、使えるままにする。最長期間は、初めて使われた時点から数える。パスワードの変更は、ログインし直すまで効かない。
- **決定（2026-12-08）：** 案 A。

## 3. Phase 3：実装（すべて「おすすめ」に決まった。2026-12-08）

各 Step は、承認を得てから1つずつ進める。

### Step 3-1：ログインからの最長期間

- `auth.config.ts` の `jwt` callback：ログインのとき（`user` があるとき）に、ログインした時刻（ミリ秒）を JWT に入れる。時刻がないとき・最長期間を過ぎたときは、`null` を返す。
- 最長期間は、コードの定数にする。
- `types/next-auth.d.ts` に、JWT の項目を足す。
- テスト（新規）：`jwt` callback（時刻はモック）。ログインで時刻が入ること、期限内は通ること、過ぎたら `null`、時刻がなければ `null`。
- `dbConnectionPaths.test.ts` の通常テストの数を変える。
- **実施（2026-12-08。`df03738`）：** 上のとおりに実装した。ファイル：
  - 新規：`lib/auth/sessionLifetime.ts`（最長期間の定数 `SESSION_MAX_LIFETIME_MS`（7日）と、判定の関数 `isWithinSessionLifetime`）・`lib/auth/sessionLifetime.test.ts`（17件）
  - 変更：`auth.config.ts`（`jwt` callback）・`types/next-auth.d.ts`（JWT に `authTime?: number`）・`lib/testing/dbConnectionPaths.test.ts`（58 → 59）
- 案との違いと、決めたこと：
  - JWT の項目の名前は `authTime`（ログインした時刻。`Date.now()` のミリ秒）。ログインのとき（`user` があるとき）だけ入れ、ログインし直せば新しくする。使い続けても変えない。
  - ちょうど7日で無効にする（`今 − ログインした時刻 < 7日` のときだけ有効）。
  - ログインした時刻が今より先のときは、1分（`CLOCK_SKEW_TOLERANCE_MS`）までは許し、それを超えたら無効にする。サーバーの時計のわずかなずれのため。案には書いていなかった点。
  - 時刻がない・有限の数でない JWT は無効にする（D5。この変更の前に発行された JWT を含む）。
  - `jwt` callback は DB を読まない。テストで、ログインの照合（`getUserFromDb`）を呼ばないことも確かめた。
  - Auth.js の型で、`jwt` callback が `null` を返してよいこと（`Awaitable<JWT | null>`）と、`user` はログインのときだけ渡されることを確かめた（`node_modules/@auth/core/index.d.ts`）。
  - テストは `auth.config.ts` を読み込むので、`@/data/user`（DB に触れる）をモックした。`dbConnectionPaths.test.ts` の依存関係の解析にも通った。
- **確認：** 名前を指定した3ファイル（`sessionLifetime.test.ts` 17件・`lib/auth/context.test.ts`・`dbConnectionPaths.test.ts`）の200件が成功。型検査（`tsc --noEmit`）は成功（終了コード0）。ESLint（変えたファイル）はエラーなし（終了コード0）。`auth.config.ts` の、前からある使われていない import（`Credentials`・`loginSchema`・`getUserFromDb`）の警告が3件出たが、今回は変えていない。DB には接続していない。ブラウザでは確かめていない。

### Step 3-2：パスワードの変更で、セッションを止める

- HMAC を作る関数（新規。`node:crypto`、鍵は `AUTH_SECRET`。`AUTH_SECRET` がなければ例外）。
- ログイン（`getUserFromDb` → `authorize`）で、その値を user に入れる。`jwt` callback で JWT に入れ、`session` callback でセッションに入れる。
- `getAuthContext()`：`password` も読み、値を比べる。違う・ないときは `SESSION_REVOKED`。
- `requireDashboardContext()`・`requireAdminPageContext()`：`SESSION_REVOKED` なら、新しい画面へ移す。
- 新しい画面（アクセス停止の画面と同じ作り）と、文言（ja・en）。
- `getAuthContext()` を通らずにセッションを使う場所（1-2 の2つ）が、表示のためだけかを確かめる。
- テスト：`lib/auth/context.test.ts`、2つの `require…`、新しい画面、HMAC の関数。
- **実施（2026-12-08。`17eeee2`）：** 上のとおりに実装した。スキーマ・migration は変えていない。ファイル：
  - 新規：`lib/auth/passwordFingerprint.ts`（`createPasswordFingerprint`・`isSamePasswordFingerprint`）・`app/[locale]/session-ended/page.tsx`・`actions.ts`（`logoutFromSessionEnded`）
  - 新規のテスト：`lib/auth/passwordFingerprint.test.ts`（18件）・`app/[locale]/dashboard/_lib/requireDashboardContext.test.ts`（7件）・`app/[locale]/session-ended/page.test.tsx`（11件）
  - 変更：`data/user.ts`（`getUserFromDb` の返り値に値を足す）・`auth.config.ts`（`jwt`・`session` callback）・`types/next-auth.d.ts`・`lib/auth/context.ts`・`requireDashboardContext.ts`・`requireAdminPageContext.ts`・`messages/ja.json`・`messages/en.json`（`SessionEnded`）
  - 変更したテスト：`lib/auth/context.test.ts`・`data/user.test.ts`・`requireAdminPageContext.test.ts`・`lib/testing/tenantFixtures.ts`・実際の `getAuthContext()` を通す4ファイル（`app/[locale]/dashboard/products/page.test.tsx`・`actions/products/markSold.test.ts`・`actions/product-import/validate.test.ts`・`confirm.test.ts`）・`lib/testing/dbConnectionPaths.test.ts`（59 → 62）
- 案との違いと、決めたこと：
  - 名前：JWT・セッションの項目は `passwordFingerprint`、新しい理由は `SESSION_REVOKED`、新しい画面は `/session-ended`（翻訳の名前空間は `SessionEnded`）。
  - 値の作り方：HMAC-SHA256、鍵は `AUTH_SECRET`、base64url（43文字）。Auth.js の JWT の暗号化にも同じ `AUTH_SECRET` を使うので、ほかの用途の値と混ざらないよう、ハッシュの前にラベル（`katana:session-password-fingerprint:v1`）を付けて作る。ラベルや作り方を変えると、全員がログインし直すことになる。
  - 比べ方：`timingSafeEqual`（長さが違えば false）。セッションの値がない・文字列でない・空なら、違うとする。
  - `AUTH_SECRET` がない（空を含む）ときは例外。ログイン（`getUserFromDb`）では、ログインが失敗する。`getAuthContext()` では、例外を伝える（許可しない。DB 障害と同じ扱い）。読むのは `AUTH_SECRET` だけで、Auth.js が読む `NEXTAUTH_SECRET`・`AUTH_SECRET_1`〜`3` は読まない（このリポジトリが使っているのは `AUTH_SECRET`。`docs/PLAN-password-change.md` の記録では、`.env.local` にある変数は `AUTH_SECRET` だけ。今回は `.env*` を読んでいない）。
  - 値は `getUserFromDb` で作る（ハッシュを持っているのはここだけ）。`jwt` callback はログインのときに写すだけで、比べない・作り直さない（DB も `AUTH_SECRET` も使わない）。
  - `getAuthContext()` で確かめる順は、ユーザーがいない（`USER_NOT_FOUND`）→ 値が違う（`SESSION_REVOKED`）→ 店舗が無効（`SHOP_INACTIVE`）。止めたセッションには、店舗が無効かどうかも伝えないため。`getAdminContext()` でも、ADMIN かどうかより先になる（`getAuthContext()` を通るので）。
  - `types/next-auth.d.ts` の `User.passwordFingerprint` は、省略できる形（`?:`）にした。`session` callback の `session.user` もこの型を通るため（必須にすると型検査が通らない）。値のないセッションは `getAuthContext()` が止める。
  - 新しい画面の文言（ja）：見出し「もう一度ログインしてください」、説明「パスワードが変更されたため、このブラウザでのログインは終了しました。新しいパスワードでログインし直してください。」、ボタン「ログアウト」。en：「Please log in again」「Your password has been changed, so your sign-in on this browser has ended. Please log in again with your new password.」「Log out」。値のないセッション（この変更の前のログイン）でもこの画面になるが、そのセッションはログインした時刻も持たないので、先に `jwt` callback で切れる（Step 3-1）。
  - ログアウトの Server Action は、アクセス停止画面の `logoutFromSuspended` と同じ中身で、新しく作った（画面ごとに分けた）。
  - テストの準備：`lib/testing/tenantFixtures.ts` に、`TEST_AUTH_SECRET`（テスト用のダミー）・`PASSWORD_HASH_A`（形だけ）・`withPasswordFingerprint()` を足した。`AUTH_SECRET` は、テストの中で `vi.stubEnv` で設定し、`vi.unstubAllEnvs` で戻す（`vitest.config.ts` は変えていない）。実際の `getAuthContext()` を通す4ファイルの `useRealAuthContext()` は、パスワードを変えていないセッションにする（DB の password を指定すると、変わった状態になる）。3つの Action には「パスワードが変更済み」の場合を、商品一覧には `/session-ended` へ移る場合を足した。
  - `getAuthContext()` を通らずにセッションを使う2か所は、表示のためだけだった：`app/[locale]/page.tsx`（ダッシュボードへのリンクかログインへのリンクかを選ぶだけ）、`components/header.tsx`（名前とログアウトのボタン。どこからも import されていない）。止めたセッションでも、トップページには「ダッシュボードへ」のリンクが出るが、押すと `/session-ended` へ移る。
  - `changePassword` の説明のコメント（「今のセッションは、そのまま使える」）と、アカウントの画面の注意の文言は、この Step の後は正しくない。Step 3-3 で直す。この Step の時点では、パスワードを変えた本人も、次の画面の移動で `/session-ended` へ移る。
- **確認：** 型検査（`tsc --noEmit`）は成功（終了コード0）。名前を指定した17ファイルの428件が成功（変えた・足したテストの10ファイルは208件。ほかに `sessionLifetime.test.ts`・`access-suspended/page.test.tsx`・`dashboard/page.test.tsx`・`import/page.test.tsx`・`import/[jobId]/page.test.tsx`・`recentImports.authz.test.ts`・`dbConnectionPaths.test.ts`）。ESLint（変えたファイル）はエラーなし（終了コード0。`auth.config.ts` の前からの警告3件だけ）。DB・Docker・開発サーバーは使っていない。ブラウザでは確かめていない。

### Step 3-3：パスワードを変えた後

- `changePassword`：成功したら、`signOut` でログイン画面へ移す。ログイン画面に案内を出す。
- アカウントの画面の注意の文言を直す（たとえば「パスワードを変えると、この端末も含めて、すべての端末でログアウトします。」）。
- テスト。
- **実施（2026-12-08。`968d4ed`）：** 上のとおりに実装した。ファイル：
  - 新規：`app/[locale]/login/_components/PasswordChangedNotice.tsx`（ログイン画面の案内）・同 `PasswordChangedNotice.test.tsx`（9件）
  - 変更：`actions/account/changePassword.ts`・`app/[locale]/dashboard/account/_components/ChangePasswordForm.tsx`・`app/[locale]/login/page.tsx`・`messages/ja.json`・`messages/en.json`（`Account.password.sessionNotice` を直し、`Login.passwordChanged` を足す）
  - 変更したテスト：`actions/account/changePassword.test.ts`（42件）・`app/[locale]/dashboard/account/page.test.tsx`（10件）・`lib/testing/dbConnectionPaths.test.ts`（62 → 63）
- 案との違いと、決めたこと：
  - `changePassword(values, locale)`：引数に `locale` を足した（`logout(locale)` と同じ形。フォームが `useLocale()` の値を渡す）。対応ロケール以外は既定ロケール（ja）にする。
  - パスワードを書き換えた（`count === 1`）後にだけ、`signOut({ redirectTo: "/{locale}/login?passwordChanged=1" })` を呼ぶ。`signOut` は移るときに例外（NEXT_REDIRECT）を投げるので、捕捉しない。認可・入力・現在のパスワード・同時の変更（`count !== 1`）・DB 障害のエラーでは、ログアウトしない（今までどおりエラーを返す・伝える）。`signOut` が例外にならずに戻ったとき（テストのモックなど）は、今までどおり成功を返す。
  - `redirectTo` の扱い：Auth.js の既定の `redirect` callback は、`/` で始まる URL をそのまま使う（クエリも残る）ことを `node_modules/@auth/core/lib/init.js` で確かめた。
  - ログイン画面の案内は、クエリ `?passwordChanged=1`（値がちょうど `1` のとき）で出す。決まった文言だけを出し、クエリの値は表示しない。クエリは誰でも付けられる（案内が出るだけ）。Cookie で一度だけ出す方法もあるが、ログイン画面がクライアントのコンポーネントで、作りが大きくなるので、クエリにした。
  - 案内のコンポーネントは `useSearchParams()` を使うので、ログイン画面の中で `Suspense` で囲んだ（静的に描くときに必要になるため。今はすべてのルートが動的）。
  - 文言（ja）：アカウントの画面の注意「パスワードを変えると、このブラウザも含めて、すべてのブラウザや端末でログアウトします。変えた後は、新しいパスワードでログインし直してください。」、ログイン画面の案内「パスワードを変更しました。新しいパスワードでログインしてください。」。en：「Changing your password logs you out on all browsers and devices, including this one. After the change, log in again with your new password.」「Your password has been changed. Please log in with your new password.」
  - フォームの成功の分岐（トーストと入力欄を空にする）は残した。ふつうは Server Action がログイン画面へ移すので、ここへは戻らない。
  - `changePassword.test.ts` の拒否の理由に `SESSION_REVOKED` を足し、アカウントの画面のテストに `SESSION_REVOKED` → `/session-ended` を足した。
  - Step 3-2 の記録の「この Step の時点では、パスワードを変えた本人も、次の画面の移動で `/session-ended` へ移る」は、この Step で解消した（本人はログイン画面へ移る）。
- **確認：** 型検査（`tsc --noEmit`）は成功（終了コード0）。名前を指定した21ファイルの496件が成功（Step 3-2 で実行した17ファイルと、`changePassword.test.ts`・`account/page.test.tsx`・`PasswordChangedNotice.test.tsx`・`actions/auth/logout.test.ts`）。途中で、この Step で書いたテストの誤り2つ（`mockRejectedValue` が次のテストに残った・`"script"` が Alert の `alert-description` に含まれていた）で2件が失敗し、テストを直した（本体は変えていない）。ESLint（変えたファイル）はエラー・警告なし（終了コード0）。DB・Docker・開発サーバーは使っていない。ブラウザでは確かめていない（Server Action から `signOut` で移ることは、ヘッダーのログアウトと同じ使い方だが、パスワードの変更からは確かめていない）。

### Step 3-4：文書の更新

- 本ファイルの Phase 3 を完了にする。
- `docs/PLAN-password-change.md` の D4・5章に、この工程で作ったことを書く。
- **実施（2026-12-08。本ファイルを加えた commit）：**
  - 本ファイル：状態の表の Phase 3 を完了にした。Phase 4 の確かめたいこと（案）に、ログイン画面の案内・管理者の画面・ビルドを足した。6章に、Step 3-2・3-3 で確かめていないことを足した。「次のセッションで最初に行うこと」を Phase 4 に合わせた。
  - `docs/PLAN-password-change.md`：D4 に「2026-12-08 追記」（本人はログアウト、ほかのセッションは止まる、最長期間7日、画面の注意を直したこと。本ファイルの D3 の作りは、同ファイルの D4 の案 B とは違い、スキーマを変えないこと）、5章の D4 の案 B の項目に、作ったことを書き足した。
  - 案にはなかったが、同じことを指している次の3か所にも、日付を付けて1行ずつ書き足した：`docs/PLAN-password-change.md` の6章（Cookie の期限が延びること。最長期間で切れるようになったこと）と「次のセッションで最初に行うこと」の5、`docs/PLAN-admin-onboarding.md` の「次の工程の候補」。
  - 前の記録は消していない（パスワードの変更の工程と同じく、日付を付けて書き足した）。
  - commit：ユーザーの指示で、Step ごとに分けた（Step 3-1 `df03738`・Step 3-2 `17eeee2`・Step 3-3 `968d4ed`・Step 3-4 は本ファイルを加えた docs の commit）。複数の Step で変えたファイル（`auth.config.ts`・`types/next-auth.d.ts`・`lib/testing/dbConnectionPaths.test.ts`・`messages/ja.json`・`messages/en.json`）は、作業ツリーを変えずに、Step ごとの版を index にだけ入れて commit した（Step ごとの版は、後の Step の変更を取り除いて作り、さらに取り除いた結果が HEAD と合うことを確かめた）。commit の前に、Step 3-1 と 3-2 の状態を、一時の worktree（scratchpad の中。`node_modules` はリンク）で確かめた：Step 3-1 は型検査が成功・名前を指定した4ファイル210件が成功、Step 3-2 は型検査が成功・19ファイル466件が成功（Step 3-3 の状態は、Step 3-3 で確かめた作業ツリーそのもの）。worktree は確かめた後に消した。push はしていない。
  - 書き足さなかったもの：`docs/AUTHORIZATION-FIXES-STEP3.md`（拒否の理由の一覧に `SESSION_REVOKED` がない。認可の修正の工程の、その時点の記録のため）、`docs/E2E-F01-RUNBOOK.md`（手順の最初にログインするので、この変更の後も手順は変わらないと考えている。未検証）。

## 4. Phase 4：検証（案）

- 各 Step で、追加・変更したテストファイルを名前を指定して実行し、型検査（`tsc --noEmit`）と ESLint を行う。
- `npm test`（全体）と `npm run build` は、承認を得て1回ずつ行う。
- ブラウザでの確認には、開発用DB と開発サーバーが要る。行うかどうかと方法は、承認を得て決める。確かめたいこと（案）：
  1. この変更の前からのセッションは、変更の後にログイン画面へ移る（D5）。
  2. パスワードを変えると、本人はログイン画面へ移り、案内（「パスワードを変更しました。…」）が出る（Step 3-3）。ほかのブラウザは、次の操作で「もう一度ログインしてください」の画面（`/session-ended`）へ移り、ログアウトのボタンでログイン画面へ移る。
  3. 新しいパスワードでログインでき、そのセッションは使える。
  4. 最長期間が過ぎて切れることは、ブラウザでは待てないので、テスト（時刻のモック）で確かめる。
  5. （任意）ブラウザの開発者ツールで、Cookie の期限が延びることを見る（`docs/PLAN-password-change.md` の6章の残り）。
  6. （Step 3-4 で追記）ADMIN のほかのブラウザで、管理者の画面（`/dashboard/admin`）を開いていても、パスワードを変えた後の次の操作で `/session-ended` へ移る。
- （Step 3-4 で追記）`npm run build` では、ログイン画面（`useSearchParams` を使う案内を `Suspense` で囲んだ）と `/session-ended` を含めてビルドできることを確かめる。

### Phase 4 の記録（2026-12-08〜。各操作は、ユーザーの承認を得て1回ずつ実行する）

- **`npm test`（全体。2026-12-08。ユーザーの承認を得て1回）：** HEAD `1548294`（未commit の変更なし）。
  - 事前の確認：`package.json` の `test` は `vitest run`（`vitest.config.ts`。`*.integration.test.*` を除く）。`npx vitest list --filesOnly` で、63 ファイル・`*.integration.test.*` 0 件を確かめた（`lib/testing/dbConnectionPaths.test.ts` の `EXPECTED_UNIT_TEST_COUNT` と一致。Git で追跡しているテストファイルの一覧とも一致）。
  - 実行：2026-12-08T04:22:31Z〜04:22:34Z。**終了コード0。63 ファイル・2,537 件が成功**（失敗・スキップなし）。
  - 件数：PR #13 の時点（`b614c3a`。58 ファイル・2,442 件。`docs/PLAN-password-change.md`）から、5 ファイル・95 件増えた。この工程で加えた件数と一致する：新しい5ファイルの62件（`sessionLifetime.test.ts` 17・`passwordFingerprint.test.ts` 18・`requireDashboardContext.test.ts` 7・`session-ended/page.test.tsx` 11・`PasswordChangedNotice.test.tsx` 9）と、変えたテストで増えた33件（`lib/auth/context.test.ts` +13・`changePassword.test.ts` +12・`account/page.test.tsx` +2・`data/user.test.ts`・`requireAdminPageContext.test.ts`・`products/page.test.tsx`・`markSold.test.ts`・`validate.test.ts`・`confirm.test.ts` が +1 ずつ）。
  - 出力（16行）に、接続の失敗を示す語・接続 URL・`AUTH_SECRET` の値は0件。Vite の設定の読み込みについての注意（`configLoader: 'native'`）が出たが、名前を指定した実行でも出ていたもので、エラーではない。
  - DB・Docker・開発サーバーは使っていない。
- **`npm run build`（2026-12-08。ユーザーの承認を得て1回）：** HEAD `1548294`（未commit の変更は、本ファイルの `npm test` の記録だけ）。やり方は `docs/PLAN-test-db-isolation.md` の Step 4-11（R13）と同じにした（パスワードの変更・管理者の機能の工程では、環境変数を指定せずに実行し、DB に接続したかどうかは確かめていなかった）。
  - 実行の前：Git で管理している `tsconfig.json` と、Git の対象外の `next-env.d.ts` のハッシュを記録した。5432・5433・5434番の待ち受けは0件（開発用DB もテストDB も動いていない）。シェルに `KATANA_DB_TARGET` はなかった。
  - 実行：`npm run build`（`next build`）を1回（2026-12-08T05:10:03Z〜05:10:13Z）。環境変数は、`DATABASE_URL` を接続できないダミー（`127.0.0.1:9` のポート。パスワードなし）、`AUTH_SECRET` を実行のときに作ったダミー、`NEXT_TELEMETRY_DISABLED=1` にし、`KATANA_DB_TARGET` は外した。Next は `.env.local`・`.env` も読む（表示「Environments: .env.local, .env」）が、シェルで渡した値が優先されるので、本物の `DATABASE_URL`・`AUTH_SECRET` は使われない。Docker のコマンドは実行していない。
  - 結果：**終了コード0。** Next.js 16.0.10（Turbopack）。コンパイル（約2.0秒）・TypeScript の検査・ページのデータの収集・静的なページの生成（3ページ）が成功した。ルートは、`/_not-found` だけが静的で、ほかはすべて動的（ƒ。リクエストのときに描画する）。この工程で足した `/[locale]/session-ended` と、案内を足した `/[locale]/login` も含まれる。Proxy（Middleware）もビルドされた。
  - ログイン画面の `useSearchParams`：`Suspense` の境界についての警告・エラーは0件（Step 3-3 で `Suspense` で囲んだ。ログイン画面は動的なので、囲まなくても今は警告にならなかった可能性がある。未検証）。
  - DB に接続しないことの根拠：出力（58行）に、接続の失敗を示す語（`ECONNREFUSED`・`P1001`・`Can't reach database`・`DriverAdapterError`・`PrismaClientInitializationError`・`127.0.0.1:9`・`connection refused`）は0件、DB のガードのエラーコード（`TARGET_INVALID`・`TEST_ENV_MISSING`・`DATABASE_URL_MISMATCH`）は0件、接続 URL・`AUTH_SECRET` の値は0件。接続しようとすれば、ダミーの接続先のために失敗し、エラーが出るはず。
  - 警告：`baseline-browser-mapping` のデータが古いという警告が17回出た（前の工程と同じ。パッケージの更新の案内で、build の結果には関係しない。パッケージは更新していない）。ほかのエラー・警告は0件。
  - 実行の後：Git の状態は実行の前と同じ（本ファイルの変更だけ）。`tsconfig.json` のハッシュは同じ。5432・5433・5434番の待ち受けは0件のまま。
  - `next-env.d.ts`（Git の対象外。Next.js が作るファイル）は、ハッシュが変わった。今の中身は `./.next/types/routes.d.ts` を読み込む形。前の中身は残していないので確かめていないが、Next.js 16 は `next dev` と `next build` で参照先を書き分けるので、前回の開発サーバー（パスワードの変更の工程の Phase 4）の版から、build の版に書き換わったと考えている（未検証）。開発サーバーを起動すれば、また書き換わる。
- **ブラウザでの確認（2026-12-26。操作はユーザー。手順と結果は `docs/SESSION-HARDENING-BROWSER-CHECK.md`）：** 上の「確かめたいこと」の2・3・6は、すべて期待どおり。1は、古い Cookie が残っていなかったので確認できず（テストでは確認済み）。5（任意）は省略した。4は、もともとテストだけで確かめる項目。開発用DB で変わったのは、`確認用店舗１ユーザ２` と `test1-admin` のパスワードと更新日時だけ。

## 5. 範囲外

- DB にセッションを保存する方式（Credentials では使えない。1-1）。
- 「全端末からログアウト」のボタンと、管理者による強制ログアウト（D3 の案 B が要る）。
- ログアウトしたときに、そのセッションの JWT を無効にすること（Cookie を写し取られていた場合）。D3 の案 A では、パスワードを変えれば止まる。
- `maxAge`（使わない期間の上限）の変更。
- ログインの試行の回数の制限。
- proxy の `/dashboard/admin` の振り分け（JWT の role を使っている）。

## 6. まだ確かめていないこと

- Cookie の期限が、リクエストのたびに実際に延びること（コードを読んだだけ。`docs/PLAN-password-change.md` の6章）。
- 本番の環境があるかどうか。D5 の影響（全員が1回ログインし直す）は、本番の環境があるときに大きくなる。
- `AUTH_SECRET` を変えると、すべてのセッションが無効になる（JWE の鍵なので）。D3 の案 A の値も変わるが、どちらにしてもログインし直すので、影響は同じと考えている（未検証）。
- （Step 3-4 で追記）ブラウザでの動き：パスワードの変更から、Server Action の `signOut` でログイン画面へ移ること、ログイン画面の案内、`/session-ended` の表示とログアウト。Step 3-2・3-3 では、テスト（モック）とサーバーで描いた HTML だけで確かめた（Phase 4 の項目2・6）。→ 2026-12-26：ブラウザで確かめた（4章の「Phase 4 の記録」）。
- （Step 3-4 で追記）`npm run build` は、この工程ではまだ行っていない（Phase 4）。→ 2026-12-08：成功した（4章の「Phase 4 の記録」）。

- （2026-12-26 追記）この変更の前からのセッションが、ブラウザでログイン画面へ移ること（Phase 4 の項目1）。古い Cookie が残っていなかったので、テストだけで確かめた。

## 次のセッションで最初に行うこと

（2026-12-08 更新。Phase 1 は実施済み。Phase 2 は決定（すべておすすめ）。Phase 3 は完了（Step ごとに commit した。push はしていない））

1. `CLAUDE.md` と本ファイルを読む。
2. ブランチ `feature/session-hardening` の HEAD（本ファイルを加えた docs の commit。その前が `968d4ed`・`17eeee2`・`df03738`）と、未commit の変更がないことを確かめる。2026-12-08 の時点で、この4件の commit は push していない。
3. push と PR は、ユーザーの指示があるまで行わない（CLAUDE.md）。
4. Phase 4（検証。4章）を進める。`npm test`（全体）と `npm run build` は済み（2026-12-08。4章の「Phase 4 の記録」。この記録は、まだ commit していない）。次はブラウザでの確認（開発用DB と開発サーバーが要る）。行うかどうかと方法は承認を得て決め、操作ごとに承認を得る。
   - （2026-12-26 追記）ブラウザでの確認の手順書を `docs/SESSION-HARDENING-BROWSER-CHECK.md` に作り、同日に実行した。Phase 4 は完了。次は、文書の commit、push、`develop` への PR（どれもユーザーの指示を受けてから）。
