import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ImportModePreview } from "@/lib/product-import/preview";
import ImportPlanSummary from "./ImportPlanSummary";

const EMPTY: ImportModePreview = {
  planKey: "key",
  createCount: 0,
  updateCount: 0,
  unchangedCount: 0,
  invalidCount: 0,
  relisted: [],
  sold: [],
  hidden: [],
  activeCount: 0,
  isLargeSold: false,
};

const render = (values: Partial<ImportModePreview>) =>
  renderToStaticMarkup(<ImportPlanSummary plan={{ ...EMPTY, ...values }} />);

describe("ImportPlanSummary", () => {
  it("SOLD になる商品と販売中に戻る商品を、件数と一覧で出す", () => {
    const html = render({
      sold: [{ id: "1", productCode: "GONE-1", title: "消えた刀" }],
      relisted: [{ id: "2", productCode: "BACK-1", title: "戻る刀" }],
    });
    expect(html).toContain("販売済み（SOLD）になる商品（1件）");
    expect(html).toContain("GONE-1");
    expect(html).toContain("消えた刀");
    expect(html).toContain("販売中に戻る商品（1件）");
    expect(html).toContain("BACK-1");
  });

  it("非表示のため取り込まない商品を、件数と一覧で出す", () => {
    const html = render({ hidden: [{ id: "3", productCode: "HIDDEN-1", title: "間違えた刀" }] });
    expect(html).toContain("非表示のため取り込まない商品（1件）");
    expect(html).toContain("HIDDEN-1");
  });

  it("対象がなければ一覧を出さない。マスタの変更によるエラーは、あるときだけ出す", () => {
    expect(render({})).not.toContain("<ul");
    expect(render({})).not.toContain("マスタが変わったため");
    expect(render({ invalidCount: 2 })).toContain("2件の行がエラーになり");
  });
});
