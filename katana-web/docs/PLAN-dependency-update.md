# 計画：Next.js・next-auth などの更新

作成日: 2027-01-01
作業ブランチ: `chore/dependency-update`（`develop` の `ce511af` から作成）

## 状態

| Phase | 状態 |
|---|---|
| Phase 1：調査 | **実施済み**（2027-01-01。結果は1章。リポジトリの `package.json` とインストール済みのものは変えていない） |
| Phase 2：方針の決定 | **決定済み**（2027-01-01。D1〜D6 はすべて案 A） |
| Phase 3：実装 | **PR 1 は実施済み**（Step 3-1〜3-3）。**PR 2 も実施済み**（2027-01-02。`docs/PLAN-prisma-update.md`） |
| Phase 4：検証 | **PR 1 は実施済み**（2027-01-02。結果は `docs/DEPENDENCY-UPDATE-BROWSER-CHECK.md` の7章）。**PR 2 も実施済み**（2027-01-02。`docs/PLAN-prisma-update.md` の4章） |

1章には、確かめた事実だけを書く。更新した後の動きは、まだ何も確かめていない。

## 0. 目的と範囲

本番で使い始める前に、公表されている弱点のある版を更新する。機能は変えない。スキーマの変更と migration はない。

## 1. Phase 1：調査結果（2027-01-01 の `npm audit` とリリースノート）

### 1-1. 今の警告

- 本番で使うものだけで25件（critical 4・high 19・moderate 2）。開発用も含めると38件（critical 5）。
- critical の4件は `next`・`next-auth`・`@auth/core`・`cross-spawn`。

| もの | 今 | 主な弱点 | このアプリとの関係 |
|---|---|---|---|
| `next` | 16.0.10 | 認証なしのコードの実行（Image Optimization API、`use cache`、Windows）、proxy のすり抜け、Server Components と Server Actions の DoS | `next/image` と `use cache` はコードで使っていない。ただし画像の最適化の入口（`/_next/image`）は、使っていなくても既定で開いているので、対象外とは言い切れない。Server Actions・proxy は使っている |
| `next-auth` | 5.0.0-beta.30 | 設定の誤りのとき、「ログインしているか」だけを見る判定が通ってしまう。メールアドレスの正規化の不備 | proxy は `!!req.auth` で判定している。ページと Server Action は、DB のユーザーを照合する `getAuthContext()` で判定する |
| `zod` | 4.3.2 | 大きな入力の検証でメモリを使い切る | 入力の検証に使っている |
| `cross-spawn` | 7.0.6 | Windows でのコマンドの差し込み | Prisma の道具の中だけ。Windows では動かしていない |

弱点を実際に使えるかは、1件ずつは試していない。

### 1-2. 更新先の候補

| もの | 更新先 | 公開日 | 備考 |
|---|---|---|---|
| `next`・`eslint-config-next` | 16.5.3 | 2026-12-17 | 16.x の最新。`npm audit` の対象から外れる |
| `next-auth` | 5.0.0-beta.32 | 2026-07 | v5 の最新。「latest」の 4.24 は古い系列なので使わない。Next.js 16 に対応 |
| `zod` | 4.6.7 | — | 4.x の最新 |
| `recharts` | 3.11.3 | — | 中で使う `es-toolkit` の弱点のため |
| `prisma`・`@prisma/client`・`@prisma/adapter-pg` | 7.10.1 | 2026-10-15 | 7.x の最新 |

`react` 19.2.1・`next-intl` 4.13.0 は、そのままで条件（peerDependencies）を満たし、警告もない。

### 1-3. 更新すると、警告がどこまで減るか（本番で使うもの）

リポジトリの外のコピーで、lockfile だけを計算した。

| 場合 | 件数 | 残るもの |
|---|---|---|
| 今 | 25（critical 4） | — |
| Next.js・next-auth・zod・recharts など（D2 の PR 1） | 15（critical 0） | すべて `prisma` の中の道具 |
| 加えて Prisma を 7.10.1 に（PR 2） | 4（critical 0） | `prisma`・`@prisma/config`・`effect`・`mysql2` |

最後の4件は、7.x に直した版がない（`npm audit` は 6.19 へ下げることを勧めるが、合わない）。どれも Prisma のコマンドが使うもので、`mysql2` は MySQL 用。アプリが DB を読み書きするときに使われるかは、PR 2 で確かめる。

### 1-4. 動きが変わりそうな点

| 変更 | 影響を見る場所 |
|---|---|
| Next.js 16.2：開発サーバーが、許可のないホスト名からのアクセスを既定で止める | 開発は `http://localhost:3000` を使う。`127.0.0.1` や、ほかの端末からの確認は止まるかもしれない |
| Next.js 16.3：Server Action のアップロードの上限（`bodySizeLimit`）、Server Action の後の移動、スクロールと先読みの既定の変更 | 10MB までの取込、登録・編集の後の移動、ログインとログアウト、一覧の絞り込み |
| Next.js 16.3：TypeScript の確認と build のキャッシュの既定の変更 | `npm run build` |
| `eslint-config-next`：ESLint の規則の追加 | 今までなかった指摘が出るかもしれない |
| next-auth：読み込みに失敗したセッションを「なし」として扱う | ログイン前の画面、期限切れの画面 |
| Prisma 7.10：重複のエラー（`P2002`）の中身 | `createProduct`・`createShopUser` は、エラーの番号だけを見ているので、影響しない見込み |

### 1-5. 更新のときに注意すること

- **`npm audit fix` を使わない。** 試したところ、`prisma` だけが 7.10.1 に上がり、`@prisma/client` と `@prisma/adapter-pg` が 7.2.0 のまま残った。
- Prisma を更新すると、テストDB の道具 `lib/testing/schemaDiff.ts` が照合している、Prisma のコマンドと engine の SHA-256 が変わる。この道具は 7.2.0 の調査を前提にしているので、値だけを書き換えず、調べ直してから変える。
- 使っていないパッケージがある：`bcrypt`・`@types/bcrypt`（コードは `bcryptjs` を使う）、`@tanstack/react-table`。`bcryptjs` は自分の型を持っているので、`@types/bcryptjs` も要らない。

## 2. Phase 2：決めたこと（2027-01-01。すべて案 A）

### D1. Next.js の更新先

- **案 A（おすすめ）：16.5.3。** 今ある修正をすべて含む。
- 案 B：16.4.6。公開から長いが、これから出る修正は 16.5 のほうが先に入る見込み。

### D2. PR の分け方

- **案 A（おすすめ）：2つに分ける。** PR 1 は Next.js・next-auth・zod・recharts など。PR 2 は Prisma とテストの道具（vitest など）。画面の確認と DB の確認を分けられ、問題が出たときに原因を絞りやすい。critical は PR 1 だけで0件になる。
- 案 B：1つにまとめる。確認は1回で済むが、原因を絞りにくい。

### D3. 版の書き方

- **案 A（おすすめ）：`next`・`eslint-config-next`・`next-auth` は、`^` を付けずに固定する。** `next-auth` はベータ版で、知らないうちに変わると困る。
- 案 B：今の書き方（`next-auth` は `^`）のまま。

### D4. 使っていないパッケージ

- **案 A（おすすめ）：PR 1 で消す**（`bcrypt`・`@types/bcrypt`・`@types/bcryptjs`・`@tanstack/react-table`）。
- 案 B：残す。

### D5. 弱点のないほかのパッケージ（react・radix・next-intl・tailwind など）

- **案 A（おすすめ）：今回は更新しない。** 変更を小さくする。
- 案 B：同じ大きな版の中で、すべて最新にする。

### D6. 直した版がない Prisma の4件

- **案 A（おすすめ）：受け入れて、記録する。** 新しい版が出たら更新する。
- 案 B：`overrides` で中のパッケージだけを上げる。Prisma が想定していない組み合わせになる。

## 3. Phase 3：実装

### PR 1：Next.js・next-auth など（このブランチ）

| Step | 内容 |
|---|---|
| 3-1 | 使っていないパッケージを消し、版を指定して更新する。`prisma` の3つが 7.2.0 のままであることを lockfile で確かめる |
| 3-2 | 型検査・ESLint・`npm test`・`npm run build` を行い、出た問題を直す。規則の追加で、関係のないファイルに指摘が出たら、直すか後に回すかを決める |
| 3-3 | ブラウザの確認の手順書と、`README.md` の版（今は「Next.js 15」と書いてある）を直す |

**Step 3-1・3-2 の記録（2027-01-01）：**

- `next`・`eslint-config-next` 16.5.3、`next-auth` beta.32、`zod` 4.6.7、`recharts` 3.11.3 に更新し、使っていない4つを消した。`prisma` の3つは 7.2.0 のまま。`npm audit --omit=dev` は 25件から15件（critical 0）。
- `npm test` 86ファイル・2,839件、型検査、`npm run build` が成功。コードの修正は要らなかった。型検査は build と同時に動かすと、build が `.next` の中を作り直すので失敗する。単独で行う。
- ESLint の指摘は、エラーが `ListingTable.tsx`（使っていない試作）の2件だけで、更新の前からある。
- **build の新しい警告1件を直した：** `lib/prisma.ts` が `.env`・`.env.test` を読む行のために、プロジェクトの356ファイル（ソースや文書。`.env` は含まれない）が、サーバーに置くファイルとして数えられていた。`/* turbopackIgnore: true */` を書き足し、警告はなくなり、数えられるファイルは0件になった。この行の書き方を固定している `lib/testing/integrationEnv.test.ts` の文字列も、同じ commit で合わせた（確かめる内容は弱めていない）。直した後に、`npm test`（86ファイル・2,839件）・build・型検査をやり直して、すべて成功した。

**Step 3-3 の記録（2027-01-01）：** `README.md` の版を「Next.js 16」に直し、手順書 `docs/DEPENDENCY-UPDATE-BROWSER-CHECK.md` を書いた。

### PR 2：Prisma とテストの道具（別のブランチ。PR 1 のマージの後）

| Step | 内容 |
|---|---|
| 3-4 | Prisma の3つを 7.10.1 に、vitest などを同じ大きな版の最新にする。型を作り直す |
| 3-5 | `schemaDiff.ts` の前提（コマンドと engine の動き、SHA-256）を調べ直し、静的テストと一緒に直す |
| 3-6 | `npm test`・build・統合テスト（テストDB。ゲートの一時的な有効化が要る）・開発用DB での `migrate status` と `migrate diff` |

## 4. Phase 4：検証の案（PR 1）

1. `npm test`、型検査、ESLint、`npm run build`、`npm audit --omit=dev`（critical が0件）。
2. ブラウザ（開発用DB。build したものと、開発サーバーの両方）：
   - ログイン、誤ったパスワード、ログアウト、未ログインで `/dashboard` を開いたときの移動、ADMIN 以外が `/dashboard/admin` を開いたときの 403。
   - 店舗の停止と、パスワードの変更の後に、前のセッションが止まること。
   - 取込（小さいファイルと、1MB を超えて10MB以下のファイル）、登録・編集・販売済み・非表示。
   - ダッシュボードのグラフ、市場の商品の検索・ページ送り・「戻る」、404、日本語と英語。
3. 統合テストは、DB を読み書きする部品を変えないので、PR 1 では行わず、PR 2 で行う。

パッケージのインストールは、承認を得てから行う。DB・Docker・ゲート・統合テストの操作は、それぞれ承認を得てから行う。

**戻し方：** PR 1 を取り消して（revert）、`npm ci` をやり直す。DB は変えないので、データへの影響はない。

## 5. 範囲外

- Node.js の版（今の開発環境は v25.9.0）。本番では、長期に保守される版を選ぶ。本番の環境を決めるときに決める。
- 更新を自動で知らせる仕組み（Dependabot など）と、GitHub での自動のテスト。本番の準備の計画で決める。
- ログインの試行の回数の制限。
- ログインの画面の準備が終わる前に送信すると、メールアドレスとパスワードが URL に付く問題（Phase 4 で見つけた。前からある）。別のブランチで直す。

## 次のセッションで最初に行うこと

1. `CLAUDE.md` と本ファイルを読む。
2. 「状態」と3章を見て、終わっていない最初の Step から進める。インストール・DB の操作・commit・push は、ユーザーの承認や指示を受けてから行う。
