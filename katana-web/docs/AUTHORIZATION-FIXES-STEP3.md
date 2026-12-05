# 認可の修正：Phase 3（実装）の工程

作成日: 2026-11-28
ブランチ: `fix/authorization`
計画の本体: [PLAN-authorization-fixes.md](PLAN-authorization-fixes.md)（方針・判断の経緯はこちらが正）

この資料は、認可の3件の修正のうち **Phase 3（実装）の4つの Step** を、図で説明するものです。各 Step で何を変えるか、なぜその順番なのか、いまどこまで進んでいるかをまとめます。

---

## 1. 全体像

### 1-1. 直す3件と、対応する Step

F-01 の E2E の途中で見つけ、F-01 の範囲外として残した3件を直します。

```mermaid
flowchart LR
    subgraph problems["問題"]
        P1["① 自己登録で<br/>ADMIN ができる"]
        P2["② 承認されていない店舗が<br/>市場データを見られる"]
        P3["③ proxy.ts が<br/>JWT の role で判定"]
    end
    subgraph steps["Step"]
        S1["3-1<br/>自己登録の role を STORE に"]
        S2["3-2<br/>自己登録を止める（案 C-1）"]
        S3["3-3<br/>ADMIN の判定をサーバー側に"]
        S4["3-4<br/>文書の更新"]
    end
    P1 --> S1
    P1 --> S2
    P2 --> S2
    P3 --> S3
    S1 & S2 & S3 --> S4
```

- ① と ② は、どちらも「誰でも `/register` から登録できる」ことが原因です。登録そのものを止める（3-2）と、両方がふさがります。3-1 は、その前に入れた多重の防御です。
- ③ は、今は `/dashboard/admin` の画面がないので実害はありません。管理者の機能を作るときの穴にならないよう、3-3 で先に備えます。
- Prisma のスキーマは変えません（承認の流れ・管理者の機能は、この工程の範囲外です）。

### 1-2. 進み具合（2026-11-29 時点。Phase 3 は完了）

```mermaid
flowchart LR
    A["3-1<br/>role を STORE に<br/>✅ 完了<br/>3dffaf7"] --> B["3-2<br/>自己登録を止める<br/>✅ 完了<br/>646c393"]
    B --> C["3-3<br/>ADMIN の判定<br/>✅ 完了<br/>55008a3"]
    C --> D["3-4<br/>文書の更新<br/>✅ 完了"]

    classDef done fill:#1f2937,color:#fff,stroke:#1f2937
    classDef wait fill:#fff,color:#111,stroke:#c2410c,stroke-width:2px
    classDef todo fill:#f3f4f6,color:#555,stroke:#d1d5db
    class A,B,C,D done
```

| Step | 状態 | commit | 確認したこと |
|---|---|---|---|
| 3-1 | 完了 | `3dffaf7` | **未確認。** role が `STORE` になることを確かめる `register.test.ts`（モック）を加えたが、実行しないまま 3-2 で置き換えた。型検査・ESLint も、この時点では実行していない（3-2 で作成の処理を消したため、今のコードには残っていない） |
| 3-2 | 完了 | `646c393` | `register.test.ts`・`dbConnectionPaths.test.ts`（155件成功）、型検査、ESLint。**ブラウザでの表示は未確認** |
| 3-3 | 完了 | `55008a3` | `context.test.ts`・`proxy.test.ts`・`dbConnectionPaths.test.ts`（195件成功）、型検査、ESLint |
| 3-4 | 完了 | `2444c80` | 文書だけの変更 |

どの Step も、承認を得てから1つずつ進めます。テストは、名前を指定した、DB・Docker・子プロセスを使わないファイルだけを実行します。

### 1-3. ADMIN と STORE の違い（2026-11-29 時点）

ロールは `prisma/schema.prisma` の `enum UserRole` にある **`ADMIN` と `STORE` の2つだけ**です（`USER` というロールはありません）。

**要点：今のコードでは、ADMIN と STORE の権限の差はありません。** ADMIN だけが使える画面や処理がまだないためです。差が出るのは、管理者の機能を作ってからです。

#### 定義

| | ADMIN | STORE |
|---|---|---|
| 意味（`CLAUDE.md`） | KatanaService の運営者 | 参加している刀剣店のユーザー |
| 既定値 | — | `User.role` の既定値は `STORE` |
| 所属店舗（`shopId`） | **必須**（スキーマ上、店舗なしでは作れない） | 必須 |
| 作り方（今） | **方法がない**。自己登録は閉じた（Step 3-2）。seed もユーザーを作らない。作るなら DB を直接変える | 同じく方法がない（運営者が手作業で作る） |

#### 今のアプリでの扱い

| 場面 | ADMIN | STORE | 差 |
|---|---|---|---|
| ログイン（`data/user.ts`） | 所属店舗が有効ならできる | 同じ | なし |
| ダッシュボード（市場分析・自店の商品・取込） | 自店（`shopId`）の範囲で使える | 同じ | **なし** |
| 他店のデータの変更 | できない | できない | なし |
| 所属店舗が無効になったとき | 拒否（アクセス停止の画面） | 同じ | なし |
| `/dashboard/admin/*`（`proxy.ts`） | 通す | `/403` へ | ある。ただしページはまだなく、判定は JWT の値（4-1） |
| `getAdminContext()`（Step 3-3） | 許可 | `NOT_ADMIN` で拒否 | ある。ただし、どこからも呼ばれていない |

今の ADMIN は「自分の店舗を持つ STORE」と同じ動きをします。ADMIN でも、他店のデータには触れず、全店舗の管理もできません。

> （2026-12-03 追記）上の表は 2026-11-29 時点のものです。その後、PR #12（ブランチ `feature/admin-onboarding`。`docs/PLAN-admin-onboarding.md`）で、管理者の画面（`/dashboard/admin` 以下。店舗の一覧と作成、店舗のユーザーの一覧と作成）を作り、そのページと Server Action が `getAdminContext()` で認可するようになりました。最初の ADMIN は seed で作り、運営者は運営用の店舗に属させることにしました（下の「これから決めること」のうち、最初の2つ）。

```mermaid
flowchart LR
    subgraph now["今（2026-11-29）"]
        direction TB
        N1["ADMIN"] --> NS["自店の範囲だけ<br/>（STORE と同じ）"]
        N2["STORE"] --> NS
    end
    subgraph future["管理者の機能を作った後（予定）"]
        direction TB
        F1["ADMIN（運営者）"] --> FA["店舗・ユーザー・マスタの管理<br/>運用（承認の流れなど）<br/>判定：getAdminContext()"]
        F2["STORE（刀剣店）"] --> FS["匿名化した市場分析・市場の商品の検索<br/>自店の商品の管理・取込・取込の履歴<br/>判定：getAuthContext() の shopId"]
    end
    now --> future
```

#### これから決めること

- **最初の ADMIN の作り方**（計画の2章「まだ決めていないこと」）。
- **運営者を店舗に属させるかどうか。** 今の作りでは、ADMIN も必ず店舗に属し、`getAdminContext()` は所属店舗が無効なら拒否します。そのため、今のままなら運営者用の店舗を有効にしておく必要があります。運営者を店舗に属さない形にするなら、管理者の機能を作るときに、スキーマ（`User.shopId`）と判定（`getAuthContext()`）の両方を見直します。
- **承認を待つ店舗の扱い**（承認の流れと一緒に決める）。

---

## 2. Step 3-1：自己登録の role を `STORE` にする（完了）

`registerUser` が、新しいユーザーを `role: ADMIN` で作っていました。スキーマの既定値は `STORE` です。

```mermaid
flowchart LR
    subgraph before["修正前"]
        R1["registerUser"] --> U1["User<br/>role: ADMIN ❌"]
    end
    subgraph after["修正後（3dffaf7）"]
        R2["registerUser"] --> U2["User<br/>role: STORE ✅"]
    end
```

- 3-2 で登録そのものを止めるので、この処理は 3-2 でコードから消えました（ユーザーの判断で「消す案」を採用）。修正の内容は `3dffaf7` に残っています。
- 登録を再開するときは、承認の流れと一緒に改めて作ります。そのときも role は必ず `STORE` にします（計画の2章）。

---

## 3. Step 3-2：自己登録を止める（完了）

### 3-1. なぜサーバー側で止めるのか

`registerUser` は Server Action です。画面やリンクを消しても、POST で直接呼べます。**止める場所は Server Action の中**で、画面の変更は「利用者に見せない」ためのものです。

```mermaid
sequenceDiagram
    autonumber
    actor 利用者
    participant 画面 as /register の画面
    participant SA as registerUser（Server Action）
    participant DB as PostgreSQL

    Note over 利用者,DB: 修正前
    利用者->>画面: フォームを送信
    画面->>SA: registerUser(values)
    SA->>DB: User を検索・Shop と User を作成
    DB-->>SA: 作成（isActive: true の店舗）
    SA-->>画面: success
    Note right of DB: 登録した直後から<br/>市場データを見られる（②）

    Note over 利用者,DB: 修正後（646c393）
    利用者->>画面: /register を開く
    画面-->>利用者: 「受付停止中」の案内だけ（フォームなし）
    利用者->>SA: POST で直接呼ぶ
    SA-->>利用者: { error: "現在、新規登録は受け付けていません。" }
    Note right of SA: 引数を読まない<br/>DB・bcrypt に触れない
```

### 3-2. 変えたファイル

```mermaid
flowchart TB
    subgraph server["サーバー側（止める）"]
        F1["actions/auth/register.ts<br/>作成の処理を消し、エラーを返すだけ"]
        T1["actions/auth/register.test.ts<br/>DB・bcrypt が呼ばれないことを確認"]
    end
    subgraph ui["画面（見せない）"]
        F2["app/[locale]/register/page.tsx<br/>フォーム → 案内"]
        F3["app/[locale]/page.tsx<br/>「新規アカウント登録」ボタンを削除"]
        F4["app/[locale]/login/page.tsx<br/>「新規登録はこちら」を削除"]
    end
    subgraph keep["変えないもの"]
        K1["proxy.ts の publicRoutes の /register<br/>（URL を直接開いた人に案内を見せる）"]
        K2["messages/*.json の noAccount・registerHere<br/>（使われなくなったが残す）"]
    end
    T1 -.確かめる.-> F1
```

### 3-3. テストで確かめていること

`actions/auth/register.test.ts`（Prisma と bcrypt はモック）：

| ケース | 期待 |
|---|---|
| 正しい入力で呼ぶ | エラーを返す。`success` はない |
| `role: "ADMIN"` を混ぜて直接呼ぶ | エラーを返す |
| 引数なしで呼ぶ | 同じエラーを返す |
| すべてのケース | `user.findUnique`・`user.create`・`shop.create`・`$transaction`・`bcrypt.hash` が一度も呼ばれない |

### 3-4. 止めたあとの影響

- 新しい店舗は、承認の流れができるまで、運営者が手作業で作ります。
- **無効の店舗は、もともと市場の集計から外れ、ログインもできません**（`shop: { isActive: true }` の条件、`data/user.ts`）。登録を止めたことで、②の「承認されていない店舗」が新しく生まれなくなりました。
- 開発用DB に、過去の自己登録で作られた ADMIN のユーザーがいるかは、まだ確かめていません（DB への接続には承認が必要。今回の変更には含めない）。

---

## 4. Step 3-3：ADMIN の判定をサーバー側に用意する（完了）

### 4-1. 問題：JWT の role は古くなる

`auth.config.ts` の `jwt` コールバックは、ログインしたときだけ `role`・`shopId` を token に書きます。DB で role を変えても、ログアウトするまで JWT は古い値のままです。`proxy.ts` はこの JWT の値で `/dashboard/admin` を判定しています。

```mermaid
sequenceDiagram
    autonumber
    actor U as ユーザー（元 ADMIN）
    participant P as proxy.ts
    participant J as JWT（Cookie）
    participant DB as PostgreSQL

    U->>J: ログイン（role: ADMIN を書き込む）
    Note over DB: 運営者が DB で role を STORE に変更
    U->>P: /dashboard/admin を開く
    P->>J: role を読む
    J-->>P: ADMIN（古い値）
    P-->>U: 通してしまう ❌
    Note over P,DB: proxy.ts は DB を見ない
```

F-01 の E2E-05 で見た「DB で ADMIN を外しても動作が変わらない」ことと同じ原因です。

### 4-2. 方針：判定の役割を分ける

計画の2章で決めた方針です。

```mermaid
flowchart TB
    Req["/dashboard/admin/* へのリクエスト"] --> P

    subgraph stage1["proxy.ts（使いやすさのため・認可の根拠にしない）"]
        P{"JWT の role が<br/>ADMIN？"}
    end
    P -- いいえ --> F403["/403 へ振り分け"]
    P -- はい --> Page

    subgraph stage2["ページ・Server Action（認可の根拠）"]
        Page["getAdminContext()（3-3 で用意）"] --> Ctx["getAuthContext()<br/>JWT からは user.id だけを使い<br/>DB で User と Shop を読み直す"]
        Ctx --> C1{"ログイン中？<br/>ユーザーがいる？<br/>店舗が有効？"}
        C1 -- いいえ --> Deny1["拒否"]
        C1 -- はい --> C2{"DB の role が<br/>ADMIN？"}
        C2 -- いいえ --> Deny2["拒否"]
        C2 -- はい --> OK["処理を続ける"]
    end

    classDef deny fill:#fee2e2,stroke:#b91c1c,color:#111
    classDef ok fill:#dcfce7,stroke:#15803d,color:#111
    class Deny1,Deny2,F403 deny
    class OK ok
```

- `getAuthContext()`（`lib/auth/context.ts`）は、すでに DB の最新の `role` を返します。ダッシュボードの認可（`requireDashboardContext`）もこれを使っています。
- DB の障害は捕まえずに伝えます（古い JWT の値で許可しない）。新しい判定もこの考え方に合わせます。
- `proxy.ts` の判定は残し、「認可の根拠ではない」とコメントで明記します。

### 4-3. 実装したもの

ユーザーの判断で「関数とテストを用意する」案にしました。

```mermaid
flowchart LR
    G["getAdminContext()"] --> A["getAuthContext()"]
    A -- "ok: false<br/>UNAUTHENTICATED<br/>USER_NOT_FOUND<br/>SHOP_INACTIVE" --> R1["そのまま返す"]
    A -- ok: true --> H{"hasRole(context, ADMIN)<br/>※ DB の role"}
    H -- いいえ --> R2["ok: false<br/>NOT_ADMIN"]
    H -- はい --> R3["ok: true<br/>DB 由来の context"]
```

- **場所：** `lib/auth/context.ts` の `getAdminContext()`。結果型（`AdminAuthResult`）を返し、ページなら redirect、Server Action ならエラーを返す、と呼ぶ側で使い分けます（そのため、計画の例の `requireAdminContext` ではなくこの名前にしました）。
- **ADMIN も、所属店舗が有効でないと拒否されます**（`getAuthContext()` の条件を通るため）。
- **今は、どこからも呼ばれていません。** 管理者の機能を作るときに、ページと Server Action の両方で必ず使います。
- `proxy.ts` の振り分けの上に、「認可の根拠ではない。`getAdminContext()` で判定する」とコメントを加えました。
- `CLAUDE.md` の Market Data Privacy の節に、「管理者の機能は `getAdminContext()` で認可し、JWT の role を使わない」規則を追記しました（ユーザーの承認による）。

テスト（`lib/auth/context.test.ts` に追加した7件。`auth()` と Prisma はモック）：

| ケース | 期待 |
|---|---|
| DB の role が ADMIN | DB 由来の context で許可 |
| JWT は ADMIN、DB は STORE（E2E-05 と同じ状況） | `NOT_ADMIN` |
| JWT は STORE、DB は ADMIN | 許可 |
| 未ログイン | `UNAUTHENTICATED`。DB に問い合わせない |
| DB にユーザーがいない（JWT は ADMIN） | `USER_NOT_FOUND` |
| DB は ADMIN、店舗が無効 | `SHOP_INACTIVE` |
| DB の取得で例外 | 例外を伝える（許可しない） |

### 4-4. 検討した2案（記録）

今は ADMIN だけが使う画面も処理もありません（`hasRole` もどこからも使われていません）。そのため、次の2案から選びます。

| 案 | すること | 長所 | 短所 |
|---|---|---|---|
| **関数とテストを用意する** | `lib/auth/context.ts` に ADMIN を確かめる関数（例：`requireAdminContext`）を加え、単体テストを書く（`auth()` と Prisma はモック）。「DB で STORE に変えたユーザーは、JWT が ADMIN のままでも拒否される」ことを確かめる | 管理者の機能を作るときに、正しい判定がすでにある | 使う場所のない関数が増える |
| **規則を書くだけにする** | 関数は作らず、「管理者の機能では、DB の role で判定する」という規則を計画と `CLAUDE.md`（変更には承認が必要）に書く | コードが増えない | 管理者の機能を作るときに、判定も一緒に作る必要がある |

どちらの案でも、`proxy.ts` に「認可の根拠ではない」コメントは加えます。

---

## 5. Step 3-4：文書の更新（完了）

| 文書 | 書いたこと |
|---|---|
| `docs/PLAN-authorization-fixes.md` | 各 Step の結果と状態の表 |
| `docs/E2E-F01-RUNBOOK.md` の10章 | 「範囲外として残した3件」の対応の結果 |
| `docs/PLAN-test-db-isolation.md` | 3件に触れている箇所への、対応の結果 |
| 本資料 | 進み具合の図と表 |

---

## 6. Phase 3 のあと（Phase 4：検証。完了）

```mermaid
flowchart LR
    S["Phase 3 の完了"] --> T1["変えたテストファイルを<br/>名前を指定して実行"]
    T1 --> T2["npm test（全体）<br/>承認を得て1回"]
    T2 --> T3["npm run build<br/>承認を得て1回"]
    T3 --> T4["ブラウザでの確認<br/>⏭ 行わない（未確認）"]
    T4 --> PR["PR を作る<br/>（向き先は develop）"]
    class T1,T2,T3 done
    class T4 skip
    classDef done fill:#1f2937,color:#fff,stroke:#1f2937
    classDef skip fill:#f3f4f6,color:#555,stroke:#d1d5db
```

**Phase 4 は完了しました（2026-11-29。HEAD `2444c80`）。**

| 検証 | 結果 |
|---|---|
| 変えたテストファイル（名前を指定） | 各 Step で実行し、すべて成功 |
| `npm test`（全体・1回） | 46 ファイル・2,309 件が成功。統合テストは除外、DB には接続していない |
| `npm run build`（1回） | 成功。`/[locale]/register` を含む全ルートをビルド |
| ブラウザでの確認 | **行っていない（未確認）。** 開発用DB と開発サーバーの起動が要るため、ユーザーの判断で省いた。画面の変更は小さく、build でコンパイルまでは確かめている |

## 7. 範囲外（この工程では作らない）

- 承認の流れ（`Shop` に承認の状態を持たせる migration、管理者の承認の画面）
- 管理者の機能（店舗・ユーザー・マスタの管理）と、最初の ADMIN の作り方
- ログインの失敗の理由を分けて表示すること
- ヘッダーのログアウトが、言語の付かない `/login` へ移る件（`actions/auth/logout.ts`）
