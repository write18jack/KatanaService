# 取込による SOLD の自動判定：ブラウザ確認の手順書

作成日: 2026-12-30
対象: ブランチ `feature/import-sold-detection`（`docs/PLAN-import-sold-detection.md` の Phase 4）

**未実行。** 期待する結果は、実行の前に、コードと文言のファイルから書いた。

## 1. 確かめること

| # | 内容 | 必須か |
|---|---|---|
| T1 | 種類を選ぶまで確定できない。「追加・更新だけ」では SOLD にならない | 必須 |
| T2 | 「全在庫」で、見せた商品だけが SOLD になる。エラーの行の商品は SOLD にならず、載っている SOLD の商品は販売中に戻る。プレビューの後に商品が増えると止まる | 必須 |
| T3 | 別の取込より前にアップロードしたファイルは、「全在庫」を選べない | 必須 |
| T4 | 商品コードが読めない行があると、「全在庫」を選べない | 必須 |
| T5 | 詳細画面から、販売中へ戻せる（日本語と英語） | 必須 |
| T6 | 編集している間に取込が確定すると、編集の保存が止まる | 必須 |

**この手順では確かめないこと：** 取込の処理の最中（1秒に満たない間）に編集や登録が重なったときのロック、5,000行の時間。

## 2. 分担と決まり

- **ユーザー：** ブラウザの操作のすべて。パスワードは、報告・チャット・スクリーンショットに書かない。
- **Claude：** 3章と5章のコマンド（**承認を得てから**）、開発サーバーのログの確認、結果の記録。
- URL は、必ず `http://localhost:3000` を使う。
- **T1 から順に、1回ずつ行う。** 前の結果を使うので、飛ばしたり繰り返したりすると、件数が合わなくなる。
- 期待と違ったら、そこで止まる（6章）。
- **T2 で、`確認用店舗１` の確認用の商品56件が SOLD になる。** `確認用店舗１` だけで行い、ほかの店舗では行わない。商品は消せず、開発用の市場の在庫数や SOLD 数にも入る。

| もの | 内容 |
|---|---|
| ユーザー | `確認用店舗１ユーザ２`（`確認用店舗１` の STORE） |
| ファイル A | `~/Desktop/KatanaService-sold-a.csv`（`SOLD-001`〜`SOLD-006`） |
| ファイル B | `~/Desktop/KatanaService-sold-b.csv`（`SOLD-001`、価格の違う `SOLD-002`、価格がエラーの `SOLD-003`、SOLD の `CHK-001`） |
| ファイル C | `~/Desktop/KatanaService-sold-c.csv`（`SOLD-001` と、商品コードが空の行） |
| ファイル D | `~/Desktop/KatanaService-sold-d.csv`（価格の違う `SOLD-001`） |

## 3. 準備（Claude）

| # | 操作 | コマンド | 期待する結果 |
|---|---|---|---|
| P1 | ブランチと差分を見る | `git status -sb` | `feature/import-sold-detection`。コードの変更がない |
| P2 | ポートを見る | `lsof -nP -iTCP:3000 -iTCP:5433 -iTCP:5434 -sTCP:LISTEN` | どれも空き。使われていれば、止まって報告する |
| P3 | 開発用DB の起動【承認】 | `docker compose start db` | 終了コード0 |
| P4 | migration の状態を見る【承認】 | `npx prisma migrate status` | 未適用が `20261230090000_import_job_mode_and_counts` の1件だけ。違えば止まる |
| P5 | migration の適用【承認】 | `npx prisma migrate deploy` | 1件を適用して、終了コード0。失敗したら、やり直さずに報告する |
| P6 | スキーマと DB の一致を見る【承認】 | `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | 差がない（終了コード0） |
| P7 | 始める前の数を読む【承認】 | SQL ① | `確認用店舗１` が ACTIVE 52・SOLD 1。違えば、期待する件数を直してから始める |
| P8 | 開発サーバーの起動【承認】 | `npm run dev` | `Ready` と `http://localhost:3000` が出る |

P5 は、enum を1つ作り、`ImportJob` に空の列を3つ足すだけで、今あるデータは変えない。

SQL ①（読み取り専用）：

```bash
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' katana-db \
  psql -U user -d katana -v ON_ERROR_STOP=1 \
  -c 'SELECT s.name, p.status, count(p.id) FROM "Shop" s LEFT JOIN "Product" p ON p."shopId" = s.id GROUP BY s.name, p.status ORDER BY s.name, p.status' \
  -c 'SELECT count(*) AS price_histories FROM "PriceHistory"' \
  -c 'SELECT count(*) AS product_histories FROM "ProductHistory"' \
  -c 'SELECT "fileName", status, mode, "soldCount", "relistedCount", "createdAt" FROM "ImportJob" ORDER BY "createdAt" DESC LIMIT 8'
```

## 4. ブラウザでの確認（ユーザー）

`http://localhost:3000/ja/login` で、`確認用店舗１ユーザ２` でログインする。「取り込む」とは、`/ja/dashboard/import` でファイルを選び、「検証してプレビュー」を押すこと。

### T1. 追加・更新だけ

1. ファイル A を取り込む。
   - [ ] 種類がどちらも選ばれておらず、「この内容で取り込む」を押せない
2. 「追加・更新だけ」を選ぶ。
   - [ ] 新しく登録 6件、ほかはすべて0件
3. 「この内容で取り込む」を押す。
   - [ ] 確認のダイアログは出ず、「取込を確定しました。」が出る
   - [ ] 「種類：追加・更新だけ・販売中に戻した商品 0件」と出る

### T2. 全在庫

1. ファイル A をもう一度取り込み、**確定せずに**置いておく（T3 で使う）。
2. ファイル B を取り込む。
   - [ ] `SOLD-003` が、価格のエラーになる
3. 「全在庫」を選ぶ。
   - [ ] 新しく登録 0件、内容を更新 1件、変更なし 1件、販売中に戻る 1件、販売済みになる 55件
   - [ ] 販売中に戻る商品が `CHK-001`
   - [ ] 販売済みになる商品に `SOLD-004`〜`SOLD-006` があり、`SOLD-001`〜`SOLD-003` はない
4. 「追加・更新だけ」に選び直す。
   - [ ] 販売済みになる商品が 0件になる
5. **別のタブ**で `/ja/dashboard/products/create` を開き、管理番号 `SOLD-007`、品名 `販売判定 7`、価格 `700000`、種類 `刀`、区分 `古刀` で登録する。
6. 元のタブに戻り（読み直さない）、「全在庫」を選んで「この内容で取り込む」を押す。
   - [ ] 「55件の商品が販売済み（SOLD）になります」のダイアログと、半分以上が販売済みになる警告が出る
7. ダイアログの「55件を販売済みにして取り込む」を押す。
   - [ ] 「プレビューを表示した後に、対象の商品が変わりました。…」が出て、取り込まれない
   - [ ] 販売済みになる商品が 56件になり、`SOLD-007` が入っている
8. もう一度「この内容で取り込む」を押し、ダイアログの「56件を販売済みにして取り込む」を押す。
   - [ ] 「取込を確定しました。」が出る
   - [ ] 「種類：全在庫・SOLD 56件・販売中に戻した商品 1件」と出る
9. 商品一覧で、状態を「販売中」にする。
   - [ ] `CHK-001`・`SOLD-001`・`SOLD-002`・`SOLD-003` の4件だけが出る
10. `CHK-001` の詳細を開く。
    - [ ] 変更の履歴に「販売中へ戻した（前の販売日時: …）」がある

### T3. 古いファイル

1. ダッシュボードの取込履歴から、T2 の1で置いておいた `KatanaService-sold-a.csv`（確認待ち）を開く。
   - [ ] 「全在庫」に「選べません：アップロードの後に別の取込が確定しています。…」と出て、選べない
2. 「追加・更新だけ」を選ぶ。
   - [ ] 内容を更新 1件、変更なし 2件、販売中に戻る 3件（`SOLD-004`〜`SOLD-006`）
3. 「この内容で取り込む」を押す。
   - [ ] 「種類：追加・更新だけ・販売中に戻した商品 3件」と出る
4. ダッシュボードの取込履歴を見る。
   - [ ] 確定した取込に、種類と件数が出ている

### T4. 商品コードが読めない行

1. ファイル C を取り込む。
   - [ ] 「全在庫」に「選べません：商品コードが読めない行があります（行番号: 3）。…」と出て、選べない
2. 確定せずに、そのまま離れる。

### T5. 販売中へ戻す

1. `SOLD-007` の詳細を開く（一覧で状態を「売約済」にして探す）。
   - [ ] 「販売中へ戻す」があり、「編集」はない
2. 「販売中へ戻す」を押す。
   - [ ] 販売日時が消えることと、市場の集計への影響の説明が出る
3. ダイアログの「販売中へ戻す」を押す。
   - [ ] 「商品を販売中へ戻しました。」が出て、「編集」と「販売済みにする」が出る
   - [ ] 変更の履歴のいちばん上が「販売中へ戻した（前の販売日時: …）」
4. `/en/dashboard/products` から、状態が Sold の商品（`PAGE-001` など）の詳細を開き、「Return to sale」を押す。
   - [ ] ダイアログが英語で出る
5. 「Cancel」を押す（**確定しない**）。

### T6. 編集と取込の重なり

1. タブ1で、`SOLD-001` の編集画面を開く。
2. タブ2で、ファイル D を取り込み、「追加・更新だけ」で確定する。
   - [ ] 内容を更新 1件で確定できる
3. タブ1で（読み直さずに）、価格を `120000` に変えて保存する。
   - [ ] 「編集している間に、この商品がほかの操作で変更されました。…」が出て、保存されない
4. `SOLD-001` の詳細を開く。
   - [ ] 価格は `¥150,000`

## 5. 後片付け（Claude）

| # | 操作 | コマンド | 期待する結果 |
|---|---|---|---|
| C1 | ログを見る | （開発サーバーの出力） | エラーがない（ログインの打ち間違いの `CredentialsSignin` は除く） |
| C2 | 終わった後の数を読む【承認】 | SQL ① と SQL ② | 下の「期待する数」のとおり |
| C3 | 開発サーバーの停止 | 起動したタスクを止める | 3000番が空く |
| C4 | 開発用DB の停止【承認】 | `docker compose stop db` | 5433番が空く。データは残る |

SQL ②（読み取り専用）：

```bash
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' katana-db \
  psql -U user -d katana -v ON_ERROR_STOP=1 \
  -c "SELECT p.\"productCode\", p.status, p.price, p.\"soldAt\", count(h.id) FILTER (WHERE h.action = 'STATUS_CHANGE') AS status_changes, count(h.id) AS changes FROM \"Product\" p LEFT JOIN \"ProductHistory\" h ON h.\"productId\" = p.id WHERE p.\"productCode\" LIKE 'SOLD-%' OR p.\"productCode\" LIKE 'CHK-%' GROUP BY p.id ORDER BY p.\"productCode\"" \
  -c "SELECT count(*) AS sold_by_import FROM \"ProductHistory\" WHERE action = 'STATUS_CHANGE' AND \"newValue\"->>'status' = 'SOLD' AND \"newValue\" ? 'importJobId'" \
  -c "SELECT count(*) AS inconsistent FROM \"Product\" WHERE (status = 'SOLD') <> (\"soldAt\" IS NOT NULL) AND \"productCode\" ~ '^(SOLD|CHK|PAGE)-'"
```

**期待する数（手順どおりに1回ずつ操作した場合）**

| もの | 期待 |
|---|---|
| `確認用店舗１` の商品 | 60件（+7）。ACTIVE 8（`CHK-001`・`SOLD-001`〜`SOLD-007`）・SOLD 52 |
| 価格の履歴 | +10件（A 6・`SOLD-007` 1・B 1・A の2回目 1・D 1） |
| 変更の履歴 | +71件（A 6・`SOLD-007` の登録 1・B 58・A の2回目 4・戻すボタン 1・D 1） |
| 取込で SOLD にした履歴 | 56件 |
| 確認用の商品で、状態と `soldAt` が合わないもの | 0件 |
| ほかの店舗の商品の数 | 変わらない |

`docker compose down -v` は、開発用DB のデータを消すので使わない。

## 6. 期待と違ったとき

1. 次の操作に進まず、画面もそのままにする。
2. 手順の番号、URL、画面の文言、時刻を Claude に伝える。
3. Claude は、ログとコードを読んで原因を調べ、報告する。やり直し・コードの修正・DB の修正は、承認を得てから行う。

## 7. 結果の記録

| # | 結果（OK / NG / 確認できず / 省略） | メモ |
|---|---|---|
| T1 | | |
| T2 | | |
| T3 | | |
| T4 | | |
| T5 | | |
| T6 | | |

**合格の条件：** T1〜T6 が OK で、C1・C2 が期待どおり。

終わったら、結果を `docs/PLAN-import-sold-detection.md` の「状態」と4章に書く。commit・push・PR は、ユーザーの指示を受けてから行う。
