import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * すべての <form> の送り方の棚卸し（docs/PLAN-form-url-leak.md の D3）。
 * `method` も `action` もない <form> は、画面の JavaScript の準備が終わる前に送信されると、
 * ブラウザの既定（GET）で、入力内容（パスワードなど）が URL に付く。
 * onSubmit で送るフォームには `method="post"` を付ける。`encType` は付けない（Next.js が 400 を返すため）。
 */
const ROOT = path.resolve(__dirname, "../..");
const SCAN_DIRS = ["app", "components"];

/** 検索の条件を URL に入れるフォーム。秘密の値を入れる欄を置かない */
const SEARCH_FORMS = [
  "app/[locale]/dashboard/market/_components/MarketProductControls.tsx",
  "app/[locale]/dashboard/products/_components/ProductListControls.tsx",
];

type FormTag = { attributes: Map<string, string | undefined>; hasSpread: boolean };

/** JSX の <form> を集める。値は、文字列で書かれたときだけ入れる */
function formTags(source: string): FormTag[] {
  const tags: FormTag[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText() === "form") {
      const attributes = new Map<string, string | undefined>();
      let hasSpread = false;
      for (const attribute of node.attributes.properties) {
        if (ts.isJsxSpreadAttribute(attribute)) {
          hasSpread = true;
          continue;
        }
        const { initializer } = attribute;
        attributes.set(
          attribute.name.getText(),
          initializer && ts.isStringLiteral(initializer) ? initializer.text : undefined,
        );
      }
      tags.push({ attributes, hasSpread });
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile("form.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return tags;
}

/** 入力内容が URL に付かない送り方か。文字列の action（URL）は、method="post" がなければ GET になるので認めない */
function isSafe({ attributes, hasSpread }: FormTag): boolean {
  if (hasSpread || attributes.has("encType")) return false;
  if (attributes.get("method") === "post") return true;
  return attributes.has("action") && attributes.get("action") === undefined && !attributes.has("method");
}

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir)).flatMap((entry) => {
    const relative = path.posix.join(dir, entry);
    if (statSync(path.join(ROOT, relative)).isDirectory()) return sourceFiles(relative);
    return /\.(tsx|jsx)$/.test(entry) && !/\.test\.tsx$/.test(entry) ? [relative] : [];
  });
}

const files = SCAN_DIRS.flatMap(sourceFiles)
  .map((file) => ({ file, source: readFileSync(path.join(ROOT, file), "utf8") }))
  .map(({ file, source }) => ({ file, source, forms: formTags(source) }))
  .filter(({ forms }) => forms.length > 0);

describe("フォームの入力内容が URL に付かないこと", () => {
  it("検索のほかの <form> は、method=\"post\" か、Server Action などの関数の action を持つ", () => {
    const unsafe = files.filter(({ file, forms }) => !SEARCH_FORMS.includes(file) && !forms.every(isSafe));
    expect(unsafe.map(({ file }) => file)).toEqual([]);
  });

  it("検査が空振りしていない（パスワードを送る3つの画面を見つけている）", () => {
    const withPassword = files.filter(({ source }) => source.includes('type="password"')).map(({ file }) => file);
    expect(withPassword.sort()).toEqual([
      "app/[locale]/dashboard/account/_components/ChangePasswordForm.tsx",
      "app/[locale]/dashboard/admin/shops/[shopId]/_components/CreateShopUserForm.tsx",
      "app/[locale]/login/page.tsx",
    ]);
  });

  it("例外は検索のフォームだけで、role=\"search\" を持ち、パスワードの欄がない", () => {
    for (const file of SEARCH_FORMS) {
      const found = files.find((entry) => entry.file === file);
      expect(found, file).toBeDefined();
      expect(found?.forms.every(({ attributes }) => attributes.get("role") === "search"), file).toBe(true);
      expect(found?.source, file).not.toContain("password");
    }
  });

  it.each([
    ["送り方の指定がない", "<form onSubmit={f} />", false],
    ["GET", '<form method="get" onSubmit={f} />', false],
    ["POST", '<form method="post" onSubmit={f}></form>', true],
    ["関数の action", "<form action={save} />", true],
    ["URL の action", '<form action="/save" />', false],
    ["関数の action と GET", '<form method="get" action={save} />', false],
    ["encType がある", '<form method="post" encType="multipart/form-data" />', false],
    ["属性をまとめて渡す", '<form method="post" {...props} />', false],
    ["コメントの中", "<div>{/* <form> */}</div>", undefined],
  ])("判定：%s", (_name, jsx, expected) => {
    expect(formTags(`const x = ${jsx};`).map(isSafe)).toEqual(expected === undefined ? [] : [expected]);
  });
});
