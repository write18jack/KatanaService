# Prisma の更新：ブラウザ確認の手順書

作成日: 2027-01-02
対象: ブランチ `chore/prisma-update`（`docs/PLAN-prisma-update.md` の Phase 4 の 4）

画面のコードは変えていない。DB とのやり取りは統合テストで確かめたので、ここでは、build したアプリで主な流れが**前と同じに動くこと**だけを見る。

## 1. 分担と決まり

- **ユーザー：** ブラウザの操作のすべて。パスワードは、報告・スクリーンショットに書かない。
- **Claude：** 2章・4章のコマンド、サーバーのログの確認、結果の記録。
- URL は `http://localhost:3000`。ユーザーは `確認用店舗１ユーザ２`。
- アプリは Claude のセッションが終わると止まる。終わるまで、セッションを閉じない。
- T1 から順に、1回ずつ行う。期待と違ったら、そこで止まり、手順の番号・画面の文言・時刻を Claude に伝える。
- 取込ファイル：`~/Desktop/KatanaService-prisma-check.csv`（`PRI-001`・`PRI-002`）

## 2. 準備（Claude）

| # | 操作 | 期待する結果 |
|---|---|---|
| P1 | `docker compose up -d db` | 起動する。ボリューム `katana-web_postgres_data` を使う |
| P2 | 始める前の数を読む（下の SQL） | `確認用店舗１` が ACTIVE 2・SOLD 63・非表示2、アボガド店が ACTIVE 20・SOLD 1。価格の履歴 98、変更の履歴 181。`PRI-` の商品は0件 |
| P3 | `AUTH_TRUST_HOST=true npm run start`（build は 2027-01-02 に 7.10.1 で作ったもの。その後、アプリのコードは変わっていない） | `Ready` と出る |

```bash
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' katana-db \
  psql -U user -d katana -v ON_ERROR_STOP=1 \
  -c 'SELECT s.name, s."isActive", p.status, count(p.id) FILTER (WHERE p."deletedAt" IS NULL) AS visible, count(p."deletedAt") AS hidden FROM "Shop" s LEFT JOIN "Product" p ON p."shopId" = s.id GROUP BY s.id, p.status ORDER BY s.name, p.status' \
  -c "SELECT p.\"productCode\", p.status, p.price, string_agg(h.action::text, ',' ORDER BY h.\"createdAt\") AS changes FROM \"Product\" p LEFT JOIN \"ProductHistory\" h ON h.\"productId\" = p.id WHERE p.\"productCode\" LIKE 'PRI-%' GROUP BY p.id ORDER BY p.\"productCode\"" \
  -c 'SELECT (SELECT count(*) FROM "PriceHistory") AS price_histories, (SELECT count(*) FROM "ProductHistory") AS product_histories'
```

## 3. ブラウザでの確認（ユーザー）

### T1. ログインとダッシュボード

1. `http://localhost:3000/ja/login` を開き、ログインする（ログイン中なら、先にログアウトする）。
   - [ ] `/ja/dashboard` が開き、集計の数字と、「相場推移」のグラフが出る

### T2. 市場の商品

1. ダッシュボードの「この条件の商品を見る」を押す。
   - [ ] 「市場の商品」が開き、22件と出る
2. 品名に `脇差` を入れて「検索」を押す。
   - [ ] 件数が変わる（エラーにならない）
3. どれか1件を開く。
   - [ ] 詳細が開く

### T3. 取込

1. `/ja/dashboard/import` で `KatanaService-prisma-check.csv` を選び、「検証してプレビュー」を押す。
   - [ ] プレビューが開く
2. **「追加・更新だけ」を選ぶ。「全在庫」は選ばない**（ほかの商品が販売済みになる）。
   - [ ] 新しく登録 2件
3. 「この内容で取り込む」を押す。
   - [ ] 「取込を確定しました。」が出る

### T4. 登録と編集

1. `/ja/dashboard/products/create` で、管理番号 `PRI-003`、品名 `Prisma確認 3`、価格 `300,000`、種類 `刀`、区分 `古刀` を入れて登録する。
   - [ ] 「商品を登録しました。」が出て、詳細の画面へ移る。価格は `¥300,000`
2. もう一度 `/ja/dashboard/products/create` を開き、**同じ管理番号** `PRI-003` で登録する（ほかの欄は1と同じ）。
   - [ ] 登録されず、管理番号が使われているというエラーが出る（重複のエラーの中身が、新しい Prisma で変わったため）
3. 商品一覧から `PRI-001` を開いて「編集」を押し、価格を `150000` に変えて保存する。
   - [ ] 「商品を更新しました。」が出て、価格の履歴のいちばん上が `¥100,000` → `¥150,000`

## 4. 後片付け（Claude）

| # | 操作 | 期待する結果 |
|---|---|---|
| C1 | サーバーのログを見る | エラーがない（パスワードの打ち間違いの `CredentialsSignin` は除く） |
| C2 | 終わった後の数を読む（2章の SQL） | `確認用店舗１` が ACTIVE 5・SOLD 63・非表示2。`PRI-001` は 150000（IMPORT,UPDATE）、`PRI-002` は 200000（IMPORT）、`PRI-003` は 300000（CREATE）。価格の履歴 102（+4）、変更の履歴 185（+4）。アボガド店は変わらない |
| C3 | アプリと `katana-db` を止め、デスクトップの取込ファイルを削除する | 3000番・5433番が空く。データはボリュームに残る |

## 5. 結果の記録

| # | 結果（OK / NG / 確認できず） | メモ |
|---|---|---|
| T1 | OK | 2027-01-02。期待どおり（ユーザーの報告。アクセスの記録もある） |
| T2 | OK | 同上 |
| T3 | OK | 同上。DB の記録でも「追加・更新だけ」（`PARTIAL`）で確定されている |
| T4 | OK | 同上。`PRI-003` は1件だけで、重複の登録が拒まれたことを DB でも確かめた |

**後片付けの記録（2027-01-02）**

- C1：サーバーのエラーはない。URL にパスワードが付いたアクセスもない。
- C2：すべて期待どおり（ACTIVE 5・SOLD 63・非表示2、価格の履歴 102、変更の履歴 185、`PRI-` の3件の値と履歴）。
- C3：アプリと `katana-db` を止め、取込ファイルを削除した。`katana-db` のコンテナは、止めた状態で残っている（テストDB の道具を使うときは、先にコンテナだけを削除する）。`PRI-001`〜`PRI-003` は開発用DB に残る。
