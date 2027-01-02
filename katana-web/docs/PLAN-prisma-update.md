# 計画：Prisma の更新

作成日: 2027-01-02
作業ブランチ: `chore/prisma-update`（PR #22 をマージした `develop` の `67c66a0` から作成）

`docs/PLAN-dependency-update.md` の PR 2 にあたる。

## 状態

| Phase | 状態 |
|---|---|
| Phase 1：調査 | **実施済み**（2027-01-02。結果は1章。リポジトリの `package.json` とインストール済みのものは変えていない） |
| Phase 2：方針の決定 | **決定済み**（2027-01-02。D1〜D4 すべて案 A） |
| Phase 3：実装 | **実施済み**（2027-01-02。結果は3章） |
| Phase 4：検証 | 未着手 |

1章は、公開されているソース・リリースノート・配布物を**読んだだけ**の結果。

## 0. 目的と範囲

Prisma の3つのパッケージ（`prisma`・`@prisma/client`・`@prisma/adapter-pg`）を、弱点の直った版にする。スキーマの変更と migration はない。

## 1. Phase 1：調査結果

### 1-1. 版と警告

| | 今（7.2.0） | 7.10.1 |
|---|---|---|
| 本番で使うものの警告 | 15件（high 14・moderate 1） | 4件（すべて high） |
| 開発用も含めた警告 | — | 4件 |

- 残る4件は `prisma`・`@prisma/config`・`effect`・`mysql2`。7.x には直した版がない。どれも Prisma のコマンドが使うもので、今の build の、サーバーに置くファイルの一覧（`*.nft.json`）には1つも入っていない。
- npm の「latest」は 8.0.2（2026-12-31 公開）になっている。8 は TypeScript での全面的な作り直し。**版を指定せずに `npm install prisma` を行うと 8 が入る。**
- Node.js の条件（`^20.19 || ^22.12 || >=24.0`）は、今の v25.9.0 で満たしている。

### 1-2. アプリへの影響（`@prisma/client`・`adapter-pg`）

コードの修正が要る変更は見つからなかった。

| 変更 | このアプリ |
|---|---|
| 重複のエラー（`P2002`）の中身が、列の名前から制約の名前になる | `createProduct`・`createShopUser` は番号だけを見ているので、影響しない |
| デッドロックが `P2034` になる | この番号で分けているところはない |
| 生の SQL（`$queryRaw`）が、途中の処理を通らずに直接 DB へ送られる（7.3） | 市場の集計・検索、取込のロックで使う。型の変換が変わらないかを、統合テストで確かめる |
| トランザクションの時間切れの後始末の修正、ほかのトランザクションに混ざる不具合の修正 | 良い変更。トランザクションの入れ子と、設定の使い回しはしていない |

### 1-3. migration の適用のしかたが変わる（**重要**）

- **今：** 1つの `migration.sql` を、まとめて PostgreSQL に送る。PostgreSQL が全体を1つのトランザクションとして扱うので、途中で失敗すると、その migration はすべて取り消される。
- **7.10.1：** `migration.sql` を1文ずつに分けて送る（7.4 からの変更。`CREATE INDEX CONCURRENTLY` を使えるようにするため）。**途中で失敗すると、それより前の文の変更が DB に残る。**

うまく適用できるときの結果は同じ。リポジトリの migration 10件には、明示的な `BEGIN` はなく、7件が2文以上ある。適用済みの DB には影響しない。問題になり得るのは、本番の DB に新しい migration を適用して、途中で失敗したとき。

`BEGIN`・`COMMIT` を `migration.sql` に書けば防げる可能性があるが、失敗したときに Prisma が失敗の記録を残せるかは確かめていない。

### 1-4. テストDB の差分の検証の道具（`lib/testing/schemaDiff.ts`）への影響

この道具は、`prisma migrate diff` を読み取り専用のユーザーで動かし、起動の前に、CLI と engine の SHA-256 を固定の値と照合する。

| 確かめたこと | 結果 |
|---|---|
| CLI の入口 `prisma/build/index.js` | **110バイトの、`cli.js` を呼ぶだけのファイルになった。** 今までどおり `index.js` だけを照合すると、CLI の本体（`cli.js`）が照合されない |
| `migrate diff` の引数と終了コード（0・1・2） | 変わらない |
| engine の起動のしかた（`SchemaEngineCLI.ts`） | 変わらない。接続 URL が engine の起動引数に出ることも同じ（9-1 で受け入れた残余リスク） |
| engine のファイルの名前 | 変わらない（`schema-engine-darwin-arm64`） |
| 接続したときの SQL | 変わらない。スキーマの有無と版を読み、スキーマがないときだけ `CREATE SCHEMA` を送る |
| 差分を調べるときの DB の操作 | 読み取りだけ。索引を読む SQL に、条件の列が1つ増えた |
| 比べる範囲 | 条件付きの索引（partial index）を、読むようになった。このスキーマでは `partialIndexes` を有効にしていないので、DB に余分にあっても差分として出ない。列が同じなら、スキーマの普通の索引と一致と扱われる。条件付きの索引が0件であることは、カタログの監査で別に確かめているので、見落としにはならない |
| shadow DB が本体と同じときに拒む確認（7.10.1） | `--from-migrations`・`--to-migrations` のときだけ。この道具は使わない |

照合に使う値（macOS・arm64）：

| ファイル | SHA-256 |
|---|---|
| `prisma/build/index.js` | `763611d694b08952ced7c5abb3b9d61906fed0a8997d9214ac918a43928e0fc8` |
| `prisma/build/cli.js` | `4ab8a95f0072dfa7c3db869a5ff8f775499f22c346a4556991c0ae28eb1220fd` |
| `schema-engine-darwin-arm64` | `6032ea1bdbd6dc3d453c36a22838d1d3b3554053083bf7695c104e9993637ba1` |

engine の commit は `d1b3f377ca835d73fd50954a5e22128b9ebdd6b8`（今は `0c8ef2ce…`。79 commit の差）。engine は Prisma の配布元から取得し、圧縮ファイルの SHA-256 が、配布元の公開している値と一致した。

### 1-5. ほかのテストDB の道具

- `lib/testing/testDbMigrate.ts` は `migrate deploy` を使う。引数は変わらない。1-3 の変化はここにも当てはまるが、テストDB は失敗したら作り直すので、影響は小さい。
- `lib/testing/migrationChecksum.ts` の、migration の checksum の計算の前提は、新しいソースでも同じだった（engine の `checksum.rs` は変更なし。CLI の読み込み方も同じ）。

## 2. Phase 2：決めること

**決定（2027-01-02）：D1〜D4 すべて案 A。**

### D1. 版と書き方

- **案 A（おすすめ）：3つとも 7.10.1 に固定する（`^` を付けない）。** 1-4 の照合は版が変わると失敗するので、知らないうちに変わらないようにする。
- 案 B：8.0.2 にする。公開から2日で、全面的な作り直し。接続のしかたとテストDB の道具の作り直しが要る見込み。

### D2. CLI の照合

- **案 A（おすすめ）：`index.js`・`cli.js`・engine の3つを照合する。** 本体まで照合する、今の守りの強さを保つ。
- 案 B：今と同じ2つのファイルだけを照合し、値だけを変える。守りが弱くなる。

### D3. migration が途中で失敗したときの備え（1-3）

- **案 A（おすすめ）：今回は `docs/TESTING.md` に注意として書き、本番での手順（適用の前のバックアップと、失敗したときの戻し方）は、本番の環境の計画で決める。** 本番の DB はまだない。
- 案 B：使い捨ての DB で `BEGIN`・`COMMIT` を書いた migration をわざと失敗させ、動きを確かめてから、書き方の決まりを作る。

### D4. 一緒に変えるもの

- **案 A（おすすめ）：`vitest` を 4.1.12 にし、使わなくなった `next-themes`・`@radix-ui/react-tabs`・`@radix-ui/react-dialog` を外す。** ほかのパッケージは変えない。
- 案 B：Prisma の3つだけを変える。

## 3. Phase 3：実装の案（すべて案 A の場合）

| Step | 内容 | 承認が要る操作 |
|---|---|---|
| 3-1 | パッケージを更新し、型を作り直す | `npm install`（engine の取得を含む）、`npx prisma generate` |
| 3-2 | `schemaDiff.ts` と静的テストを、1-4 のとおりに直す。照合するファイルを増やし、説明と「比べる範囲」の文を改める。実際に入ったファイルの値が、上の表と一致することを確かめる | — |
| 3-3 | `migrationChecksum.ts` の前提を確かめ直し、`docs/TESTING.md` に 1-3 の注意を書く | — |

### 結果（2027-01-02）

- 3つとも 7.10.1 に固定し、`vitest` を 4.1.12 にして、使わない3つのパッケージを外した。`prisma generate` は成功した。`npm audit --omit=dev` は high 4件で、調査のとおり。
- lock ファイルで変わったのは、Prisma と vitest の依存先だけ（`vite` 8.3.2→8.4.6、`dotenv` 17.2.3→17.4.2 などを含む）。`next`・`react`・`pg` は変わっていない。
- 実際に入った CLI の2ファイルと engine の SHA-256 は、1-4 の表と一致した。
- 照合の対象に `cli.js` を加えた。テストには、`index.js` が `cli.js`（と補完用の `completion.js`）だけを読み込むことと、`package.json` で版を固定していることの確認を加えた。
- `vitest` の起動時に、将来の `vite` の版で設定ファイルの書き方を変える必要があるという警告が出るようになった。今の動きには影響しない。

## 4. Phase 4：検証の案

1. `npm test`・型検査・ESLint・`npm run build`・`npm audit`。
2. 開発用DB（読み取りだけ）：`npx prisma migrate status` で未適用がないこと、`npx prisma migrate diff` で差がないこと。
3. テストDB：起動、migration 10件の適用、checksum・カタログ・スキーマの差分の検証、統合テスト 8ファイル・75件。**この中で、`migration`・`checksum`・`catalog`・`schema diff`・読み取り専用ロールの2つ・統合テストのゲートを、一時的に有効にする。** ゲートごとに、承認を得た commit で有効にし、終わったら無効に戻す。
4. ブラウザ（開発用DB。build したもの）：ログイン、ダッシュボードの集計とグラフ、市場の検索、取込、商品の登録・編集。

**戻し方：** PR を取り消して（revert）、`npm ci` をやり直す。DB のスキーマは変えないので、データへの影響はない。

## 5. 範囲外

- Prisma 8 への移行。
- 本番での migration の手順（D3）。

## 次のセッションで最初に行うこと

1. `CLAUDE.md` と本ファイルを読む。
2. 「状態」と3章を見て、終わっていない最初の Step から進める。インストール・Prisma CLI・DB・Docker・ゲートの操作、commit、push は、それぞれユーザーの承認や指示を受けてから行う。
