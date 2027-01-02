# フォームの入力内容が URL に付く問題：ブラウザ確認の手順書

作成日: 2027-01-02
対象: ブランチ `fix/login-form-url-leak`（`docs/PLAN-form-url-leak.md` の Phase 4）

**実行済み（2027-01-02）。合格。** 結果は7章。 準備の P1〜P5 は期待どおり（ユーザーは5人）。期待する結果は、実行の前に、コードと文言のファイル、前回の確認（`docs/DEPENDENCY-UPDATE-BROWSER-CHECK.md`）の終わりの記録から書いた。

## 1. 確かめること

| # | 内容 | 必須か |
|---|---|---|
| T1 | JavaScript が動いていないとき、パスワードのある3つの画面で送信できず、URL に何も付かない | 必須 |
| T2 | JavaScript が動いているとき、5つのフォームが前と同じに動く | 必須 |
| T3 | 不要なファイルの削除（PR #21）の後も、主な画面が前と同じに見える | 必須 |

JavaScript を無効にするのは、「画面の準備が終わる前」と同じ状態を、ゆっくり確かめるため。

## 2. 分担と決まり

- **ユーザー：** ブラウザの操作のすべて。パスワードは、報告・チャット・スクリーンショットに書かない。
- **Claude：** 3章と5章のコマンド（**承認を得てから**）、サーバーのログの確認、結果の記録。
- URL は、必ず `http://localhost:3000` を使う。
- アプリは Claude のセッションが終わると止まる。終わるまで、セッションを閉じない。
- **データは1件も変えない。** フォームは、エラーになる入力か、変更なしで送る。
- 期待と違ったら、そこで止まる（6章）。
- **T1 では、本物のパスワードを入れない。** `dummy-pass` のような、でたらめな値を使う。

ユーザーは、`test1-admin`（ADMIN）と `確認用店舗１ユーザ２`（STORE）。

**JavaScript を無効にする方法（Chrome）：** 開発者ツールを開く（`Option + Command + I`）→ `Shift + Command + P` → `JavaScript` と入れて「Disable JavaScript（JavaScript を無効にする）」を選ぶ → 画面を読み直す。**開発者ツールを開いている間だけ無効になる**ので、T1 の間は閉じない。戻すときは、同じ方法で「Enable JavaScript（JavaScript を有効にする）」を選び、読み直す。

## 3. 準備（Claude）

| # | 操作 | コマンド | 期待する結果 |
|---|---|---|---|
| P1 | ブランチとポートを見る | `git status -sb`、`lsof -nP -iTCP:3000 -iTCP:5433 -iTCP:5434 -sTCP:LISTEN` | `fix/login-form-url-leak`。ポートはどれも空き |
| P2 | 開発用DB の起動【承認】 | `docker compose up -d db`（コンテナを削除したので、今回だけ `up`） | 終了コード0。ボリューム `katana-web_postgres_data` を使う |
| P3 | 始める前の数を読む【承認】 | 下の SQL | `確認用店舗１` が ACTIVE 2・SOLD 63・非表示2、アボガド店が ACTIVE 20・SOLD 1。店舗4、ユーザー数を記録する。価格の履歴 98、変更の履歴 181 |
| P4 | build と起動【承認】 | `npm run build`、`AUTH_TRUST_HOST=true npm run start` | 警告なし、`Ready` |
| P5 | `curl` で、偽の値を POST で送る | ログイン画面へ `email` と `password` | 200。送った値が、返ってきた HTML に出ない |

SQL（読み取り専用。P3 と C2 で使う）：

```bash
docker exec -e PGOPTIONS='-c default_transaction_read_only=on' katana-db \
  psql -U user -d katana -v ON_ERROR_STOP=1 \
  -c 'SELECT s.name, s."isActive", p.status, count(p.id) FILTER (WHERE p."deletedAt" IS NULL) AS visible, count(p."deletedAt") AS hidden FROM "Shop" s LEFT JOIN "Product" p ON p."shopId" = s.id GROUP BY s.id, p.status ORDER BY s.name, p.status' \
  -c 'SELECT count(*) AS users FROM "User"' \
  -c 'SELECT count(*) AS price_histories FROM "PriceHistory"' \
  -c 'SELECT count(*) AS product_histories FROM "ProductHistory"'
```

## 4. ブラウザでの確認（ユーザー）

### T1. JavaScript が動いていないとき

1. `/ja/login` で、`test1-admin` でログインする（ここでは JavaScript は有効のまま）。
2. `/ja/dashboard/account` を開き、JavaScript を無効にして読み直す。3つの欄に `dummy-pass` と入れる。
   - [ ] 「変更する」が薄くなっていて、押せない
   - [ ] 欄の中で Enter キーを押しても、何も起きない。アドレス欄の URL に `?` が付かない
3. 無効のまま、`/ja/dashboard/admin/shops` を開き、どれかの店舗の名前を押して、「ユーザーを作成」の欄に、名前 `dummy`、メールアドレス `dummy@example.com`、パスワード `dummy-pass` と入れる。
   - [ ] 「作成する」が押せない
   - [ ] Enter キーを押しても、何も起きない。URL に `?` が付かない
4. JavaScript を有効に戻して読み直し、ログアウトする。`/ja/login` で、もう一度無効にして読み直す。メールアドレス `dummy@example.com`、パスワード `dummy-pass` と入れる。
   - [ ] 「ログイン」が押せない
   - [ ] Enter キーを押しても、何も起きない。URL に `?` が付かない
5. JavaScript を有効に戻して読み直し、開発者ツールを閉じる。

### T2. JavaScript が動いているとき

1. `/ja/login` で、メールアドレス `dummy@example.com`、パスワード `dummy-pass` でログインする。
   - [ ] 「メールアドレスまたはパスワードが正しくありません」が出る。URL に `?` が付かない
2. `test1-admin` で、正しいパスワードを入れて **Enter キー**でログインする。
   - [ ] `/ja/dashboard` が開く
3. `/ja/dashboard/account` で、現在のパスワードに `dummy-pass`、新しいパスワードと確認に `dummy-pass-2` を入れて「変更する」を押す。
   - [ ] 「現在のパスワードが正しくありません。」が出る。ログアウトしない
4. `/ja/dashboard/admin/shops` で、店舗名を**空のまま**「作成する」を押す。
   - [ ] 店舗名のエラーが出て、店舗は増えない
5. どれかの店舗を開き、何も入れずに「作成する」を押す。
   - [ ] 名前・メールアドレス・パスワードのエラーが出て、ユーザーは増えない
6. ログアウトし、`確認用店舗１ユーザ２` でログインする。`/ja/dashboard/products/create` で、何も入れずに「登録する」を押す。
   - [ ] 管理番号・品名・種類・区分の下に、エラーが出る
7. `UPD-001` の「編集」を開き、何も変えずに「保存する」を押す。
   - [ ] 「変更はありませんでした。」が出る

### T3. 主な画面

次の画面を開くだけで、何も変えない。

1. `/ja`、`/ja/register`、`/ja/dashboard`、`/ja/dashboard/products`、`/ja/dashboard/market`、`/ja/dashboard/import`
   - [ ] どれもエラーにならず、前と同じに見える。アイコンや画像が欠けていない
   - [ ] `/ja/register` に「現在、新規登録は受け付けていません。」が出る

## 5. 後片付け（Claude）

| # | 操作 | 期待する結果 |
|---|---|---|
| C1 | ログを見る | エラーは、T2 の1の `CredentialsSignin` だけ（打ち間違いがあれば、その回数だけ増える） |
| C2 | 終わった後の数を読む【承認】 | P3 とすべて同じ |
| C3 | アプリの停止 | 3000番が空く |
| C4 | 開発用DB の停止と、コンテナの削除【承認】：`docker compose stop db`、`docker compose rm --force db` | 5433番が空く。データはボリュームに残る |

`docker compose down -v` は、開発用DB のデータを消すので使わない。

## 6. 期待と違ったとき

1. 次の操作に進まず、画面もそのままにする。
2. 手順の番号、URL（パスワードが付いていたら、その部分は書かない）、画面の文言、時刻を Claude に伝える。
3. Claude は、ログとコードを読んで原因を調べ、報告する。コードと DB の修正は、承認を得てから行う。

## 7. 結果の記録

| # | 結果（OK / NG / 確認できず / 省略） | メモ |
|---|---|---|
| T1 | OK | 2027-01-02。すべて期待どおり（ユーザーの報告。アクセスの記録もある）。4（ログインの画面）は、初めの報告では記録がなかったので、もう一度行った |
| T2 | OK | 2027-01-02。すべて期待どおり（ユーザーの報告。アクセスの記録もある） |
| T3 | OK | 2027-01-02。すべて期待どおり（ユーザーの報告） |

**後片付けの記録（2027-01-02）**

- C1：エラーは `CredentialsSignin` の2回だけ（T2 の1と、T1 の初めのログインの前後に1回）。
- C2：店舗・商品・ユーザー（5人）・価格の履歴（98件）・変更の履歴（181件）は、始める前とすべて同じ。
- C3・C4：アプリと開発用DB を止め、コンテナ `katana-db` を削除した。ボリューム `katana-web_postgres_data` は残っている。次に使うときは、1回目だけ `docker compose up -d db` で起動する。

**合格の条件：** T1〜T3 が OK で、C1・C2 が期待どおり。

終わったら、結果を `docs/PLAN-form-url-leak.md` の「状態」に書く。commit・push・PR は、ユーザーの指示を受けてから行う。
