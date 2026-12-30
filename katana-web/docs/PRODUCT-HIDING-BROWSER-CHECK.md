# 商品の非表示：ブラウザ確認の手順書

作成日: 2026-12-30
対象: ブランチ `feature/product-hiding`（`docs/PLAN-product-hiding.md` の Phase 4）

**実行済み（2026-12-30）。T1〜T6 はすべて OK。** 結果は7章。期待する結果は、実行の前に、コードと文言のファイル、前回の確認（`docs/IMPORT-SOLD-BROWSER-CHECK.md`）の終わりの記録から書いた。

準備の記録（2026-12-30）：P1〜P9 は期待どおり。始める前の数は、`確認用店舗１` が ACTIVE 5・SOLD 55、アボガド店が ACTIVE 20・SOLD 1、ほかの2店舗は0件。価格の履歴 89件、変更の履歴 156件、非表示の商品 0件。migration の前後で変わっていない。

## 1. 確かめること

| # | 内容 | 必須か |
|---|---|---|
| T1 | 販売中の商品を非表示にすると、一覧・自店の件数・市場の在庫数から除かれる | 必須 |
| T2 | 販売済みの商品も非表示にでき、戻すと販売日時も元のまま | 必須 |
| T3 | 「全在庫」の取込で、非表示の商品が変わらない。プレビューの後に非表示にすると止まる | 必須 |
| T4 | 非表示の商品と同じ管理番号では登録できず、理由が分かる。戻すと価格も元のまま | 必須 |
| T5 | 非表示の商品は編集できない | 必須 |
| T6 | 英語の画面 | 必須 |

**この手順では確かめないこと**

- 過去の月の相場から除かれること（確認用の商品は今日登録するので、過去の月には入らない）と、処理の最中に重なったときのロック。どちらも、テストDB の統合テストで確かめる。
- すべての商品を非表示にした店舗の画面。モックのテストだけで確かめている。

## 2. 分担と決まり

- **ユーザー：** ブラウザの操作のすべて。パスワードは、報告・チャット・スクリーンショットに書かない。
- **Claude：** 3章と5章のコマンド（**承認を得てから**）、開発サーバーのログの確認、結果の記録。
- URL は、必ず `http://localhost:3000` を使う。
- **T1 から順に、1回ずつ行う。** 飛ばしたり繰り返したりすると、件数が合わなくなる。
- 期待と違ったら、そこで止まる（6章）。
- 操作するのは、T1 で登録する `HIDE-001`〜`HIDE-003` だけ。前からある商品は、非表示にしない。

| もの | 内容 |
|---|---|
| ユーザー | `確認用店舗１ユーザ２`（`確認用店舗１` の STORE） |
| ファイル A | `~/Desktop/KatanaService-hide-a.csv`（`HIDE-001`〜`HIDE-003`） |
| ファイル B | `~/Desktop/KatanaService-hide-b.csv`（価格の違う `HIDE-001`・`HIDE-002` と、前からある販売中の5件を同じ内容で） |

## 3. 準備（Claude）

| # | 操作 | コマンド | 期待する結果 |
|---|---|---|---|
| P1 | ブランチと差分を見る | `git status -sb` | `feature/product-hiding`。コードの変更がない |
| P2 | ポートを見る | `lsof -nP -iTCP:3000 -iTCP:5433 -iTCP:5434 -sTCP:LISTEN` | どれも空き。使われていれば、止まって報告する |
| P3 | 開発用DB の起動【承認】 | `docker compose up -d db`（コンテナを削除したので、今回だけ `up`） | 終了コード0。ボリューム `katana-web_postgres_data` を使う |
| P4 | 始める前の数を読む【承認】 | SQL ① | `確認用店舗１` が ACTIVE 5・SOLD 55。ACTIVE は `CHK-001`・`SOLD-001`・`SOLD-002`・`SOLD-003`・`SOLD-007` で、内容がファイル B と同じ。違えば、期待する件数かファイルを直してから始める |
| P5 | migration の状態を見る【承認】 | `npx prisma migrate status` | 未適用が `20261230170000_product_hiding` の1件だけ。違えば止まる |
| P6 | migration の適用【承認】 | `npx prisma migrate deploy` | 1件を適用して、終了コード0。失敗したら、やり直さずに報告する |
| P7 | スキーマと DB の一致を見る【承認】 | `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | 差がない（終了コード0） |
| P8 | 適用の後の数を読む【承認】 | SQL ① と SQL ② | P4 と同じ件数。非表示の商品は0件 |
| P9 | 開発サーバーの起動【承認】 | `npm run dev` | `Ready` と `http://localhost:3000` が出る |

P6 は、`Product` に空の列を1つ、履歴の種類に `RESTORE` を足すだけで、今あるデータは変えない。

SQL ①（読み取り専用）：

```bash
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' katana-db \
  psql -U user -d katana -v ON_ERROR_STOP=1 \
  -c 'SELECT s.name, p.status, count(p.id) FROM "Shop" s LEFT JOIN "Product" p ON p."shopId" = s.id GROUP BY s.name, p.status ORDER BY s.name, p.status' \
  -c "SELECT p.\"productCode\", p.title, p.price, p.\"bladeLength\" FROM \"Product\" p JOIN \"Shop\" s ON s.id = p.\"shopId\" WHERE s.name = '確認用店舗１' AND p.status = 'ACTIVE' ORDER BY p.\"productCode\"" \
  -c 'SELECT count(*) AS price_histories FROM "PriceHistory"' \
  -c 'SELECT count(*) AS product_histories FROM "ProductHistory"'
```

## 4. ブラウザでの確認（ユーザー）

`http://localhost:3000/ja/login` で、`確認用店舗１ユーザ２` でログインする。

### T1. 販売中の商品を非表示にする

1. `/ja/dashboard/import` でファイル A を取り込み、「追加・更新だけ」で確定する。
   - [ ] 新しく登録 3件で確定できる
2. ダッシュボードで、**自店の販売中の件数**と、**市場在庫数**（絞り込みなし）をメモする。
3. `HIDE-001` の詳細を開き、「非表示にする」を押す。
   - [ ] ダイアログに、一覧と市場の集計から除かれることと、「売れた商品は、非表示にせず…」の注意が出る
4. ダイアログの「非表示にする」を押す。
   - [ ] 「商品を非表示にしました。」が出る
   - [ ] 「販売中」の横に「非表示」が出て、「この商品は非表示です。…」の説明が出る
   - [ ] ボタンは「表示に戻す」だけになる
   - [ ] 変更の履歴のいちばん上が「非表示にした」
5. 商品一覧で `HIDE` を検索する（状態は「すべて」）。
   - [ ] `HIDE-002` と `HIDE-003` の2件だけが出る
6. 状態を「非表示」にする。
   - [ ] `HIDE-001` だけが出て、「編集」と「販売済みにする」がない
7. ダッシュボードを開く。
   - [ ] 自店の販売中の件数と、市場在庫数が、どちらもメモより1少ない

### T2. 販売済みの商品を非表示にして、戻す

1. `HIDE-003` の詳細で「販売済みにする」を行い、**販売日時**をメモする。ダッシュボードで、**自店の販売済みの件数**をメモする。
2. `HIDE-003` の詳細で「非表示にする」を行う。
   - [ ] 「売約済」と「非表示」が並んで出る
   - [ ] ダッシュボードの自店の販売済みの件数が、メモより1少ない
3. `HIDE-003` の詳細で「表示に戻す」を押し、ダイアログでも「表示に戻す」を押す。
   - [ ] 「商品を表示に戻しました。」が出る
   - [ ] 状態は「売約済」で、販売日時がメモと同じ
   - [ ] 変更の履歴のいちばん上が「表示に戻した」
   - [ ] ダッシュボードの自店の販売済みの件数が、メモと同じに戻る

### T3. 全在庫の取込

1. ファイル B を取り込み、「全在庫」を選ぶ。**まだ確定しない。**
   - [ ] 新しく登録 0件、内容を更新 1件、変更なし 5件、販売中に戻る 0件、販売済みになる 0件
   - [ ] 「非表示のため取り込まない商品（1件）」に `HIDE-001` が出る
2. **別のタブ**で `HIDE-002` を非表示にする。
3. 元のタブに戻り（読み直さない）、「この内容で取り込む」を押す。
   - [ ] 「プレビューを表示した後に、対象の商品が変わりました。…」が出て、取り込まれない
   - [ ] 非表示のため取り込まない商品が2件になり、内容を更新が 0件になる
4. 別のタブで `HIDE-002` を表示に戻す。元のタブに戻り、画面を読み直して「全在庫」を選ぶ。
   - [ ] 1 と同じ内容に戻る
5. 「この内容で取り込む」を押す。
   - [ ] 「種類：全在庫・SOLD 0件・販売中に戻した商品 0件」と出る
   - [ ] 行の一覧で、`HIDE-001` が「スキップ」になり、「非表示の商品のため、取り込みませんでした。」と出る

### T4. 同じ管理番号での登録と、表示に戻す

1. `/ja/dashboard/products/create` で、管理番号 `HIDE-001`、品名 `重なりの確認`、種類 `刀`、区分 `古刀` で登録しようとする。
   - [ ] 「この管理番号は、非表示の商品が使っています。…」が出て、登録されない
2. 商品一覧で状態を「非表示」にして `HIDE-001` を開き、「表示に戻す」を行う。
   - [ ] 状態は「販売中」、価格は `¥100,000`（取込の 111,111 になっていない）

### T5. 編集できない

1. タブ1で、`HIDE-002` の編集画面を開く。
2. タブ2で、`HIDE-002` を非表示にする。
3. タブ1で（読み直さずに）、価格を `999999` に変えて保存する。
   - [ ] 「非表示の商品は変更できません。…」が出て、保存されない
4. タブ1の編集画面を読み直す。
   - [ ] 編集画面ではなく、詳細画面に移る。価格は `¥222,222`

### T6. 英語

1. `/en/dashboard/products` で、状態を「Hidden」にして `HIDE-002` を開く。
   - [ ] 「Hidden」と、英語の説明が出る。変更の履歴に「Hidden」と「Restored」がある
2. 「Restore」を押す。
   - [ ] ダイアログが英語で出る
3. 「Cancel」を押す（**確定しない**）。

## 5. 後片付け（Claude）

| # | 操作 | コマンド | 期待する結果 |
|---|---|---|---|
| C1 | ログを見る | （開発サーバーの出力） | エラーがない（ログインの打ち間違いの `CredentialsSignin` は除く） |
| C2 | 終わった後の数を読む【承認】 | SQL ① と SQL ② | 下の「期待する数」のとおり |
| C3 | 開発サーバーの停止 | 起動したタスクを止める | 3000番が空く |
| C4 | 開発用DB の停止と、コンテナの削除【承認】 | `docker compose stop db`、続けて `docker compose rm --force db` | 5433番が空く。データはボリュームに残る。この後のテストDB の確認では、停止中のコンテナもあってはならない |

SQL ②（読み取り専用。migration の適用の後にだけ使える）：

```bash
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' katana-db \
  psql -U user -d katana -v ON_ERROR_STOP=1 \
  -c "SELECT p.\"productCode\", p.status, p.price, p.\"soldAt\", p.\"deletedAt\", p.\"deletedById\" IS NOT NULL AS has_deleted_by, string_agg(h.action::text, ',' ORDER BY h.\"createdAt\") AS changes FROM \"Product\" p LEFT JOIN \"ProductHistory\" h ON h.\"productId\" = p.id WHERE p.\"productCode\" LIKE 'HIDE-%' GROUP BY p.id ORDER BY p.\"productCode\"" \
  -c 'SELECT count(*) AS hidden, count(*) FILTER (WHERE "deletedById" IS NULL) AS without_user FROM "Product" WHERE "deletedAt" IS NOT NULL' \
  -c 'SELECT count(*) AS inconsistent FROM "Product" WHERE "deletedAt" IS NULL AND "deletedById" IS NOT NULL'
```

**期待する数（手順どおりに1回ずつ操作した場合）**

| もの | 期待 |
|---|---|
| `確認用店舗１` の商品 | 63件（+3）。ACTIVE 7（うち非表示1）・SOLD 56 |
| `HIDE-001` | ACTIVE・100000・表示中。履歴は IMPORT、DELETE、RESTORE |
| `HIDE-002` | ACTIVE・222222・**非表示**。履歴は IMPORT、DELETE、RESTORE、IMPORT、DELETE |
| `HIDE-003` | SOLD・300000・表示中。履歴は IMPORT、STATUS_CHANGE、DELETE、RESTORE |
| 価格の履歴 | +4件（登録 3・`HIDE-002` の更新 1） |
| 変更の履歴 | +12件 |
| 非表示の商品 | 1件。操作した人の記録がないものは0件 |
| ほかの店舗の商品の数 | 変わらない |

`docker compose down -v` は、開発用DB のデータを消すので使わない。

## 6. 期待と違ったとき

1. 次の操作に進まず、画面もそのままにする。
2. 手順の番号、URL、画面の文言、時刻を Claude に伝える。
3. Claude は、ログとコードを読んで原因を調べ、報告する。やり直し・コードの修正・DB の修正は、承認を得てから行う。

## 7. 結果の記録

| # | 結果（OK / NG / 確認できず / 省略） | メモ |
|---|---|---|
| T1 | OK | 2026-12-30。すべて期待どおり（ユーザーの報告） |
| T2 | OK | 2026-12-30。すべて期待どおり（ユーザーの報告） |
| T3 | OK | 2026-12-30。すべて期待どおり（ユーザーの報告） |
| T4 | OK | 2026-12-30。すべて期待どおり（ユーザーの報告） |
| T5 | OK | 2026-12-30。すべて期待どおり（ユーザーの報告） |
| T6 | OK | 2026-12-30。すべて期待どおり（ユーザーの報告） |

**後片付けの記録（2026-12-30）**

- C1：エラーの行はない。T1 を始める前に、開発サーバーが Claude のセッションの終了と一緒に止まったので、起動し直した。
- C2：すべて期待どおり。`確認用店舗１` は ACTIVE 7（うち非表示1）・SOLD 56。価格の履歴 93件（+4）、変更の履歴 168件（+12）。`HIDE-001`〜`HIDE-003` の状態・価格・履歴の並びも一致。ほかの店舗の商品の数は変わっていない。
- C3・C4：開発サーバーと開発用DB を止め、コンテナ `katana-db` を削除した。ボリューム `katana-web_postgres_data` は残っている。次に使うときは、1回目だけ `docker compose up -d db` で起動する。

**合格の条件：** T1〜T6 が OK で、C1・C2 が期待どおり。

終わったら、結果を `docs/PLAN-product-hiding.md` の「状態」と4章に書く。commit・push・PR は、ユーザーの指示を受けてから行う。
