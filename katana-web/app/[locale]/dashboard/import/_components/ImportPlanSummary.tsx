import type { ImportModePreview, ImportPreviewProduct } from "@/lib/product-import/preview";

const count = (n: number) => `${n.toLocaleString("ja-JP")}件`;

function ProductList({ title, note, products }: { title: string; note: string; products: ImportPreviewProduct[] }) {
  if (products.length === 0) return null;
  return (
    <div className="space-y-2">
      <h3 className="font-semibold">
        {title}（{count(products.length)}）
      </h3>
      <p className="text-muted-foreground text-sm">{note}</p>
      <ul className="max-h-72 divide-y overflow-y-auto rounded-md border text-sm" tabIndex={0} aria-label={title}>
        {products.map((product) => (
          <li key={product.id} className="flex flex-wrap gap-x-4 px-3 py-2">
            <span className="font-medium break-all">{product.productCode}</span>
            <span className="text-muted-foreground break-all">{product.title}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 選んだ種類で確定したときに起きること */
export default function ImportPlanSummary({ plan }: { plan: ImportModePreview }) {
  const counts = [
    ["新しく登録", plan.createCount],
    ["内容を更新", plan.updateCount],
    ["変更なし", plan.unchangedCount],
    ["販売中に戻る", plan.relisted.length],
    ["販売済みになる", plan.sold.length],
  ] as const;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {counts.map(([label, value]) => (
          <div key={label} className="rounded-md border p-3">
            <dt className="text-muted-foreground text-sm">{label}</dt>
            <dd className="text-xl font-bold">{count(value)}</dd>
          </div>
        ))}
      </dl>
      {plan.invalidCount > 0 && (
        <p className="text-destructive text-sm">
          アップロードの後にマスタが変わったため、{count(plan.invalidCount)}の行がエラーになり、取り込まれません。
        </p>
      )}
      <ProductList
        title="販売済み（SOLD）になる商品"
        note="ファイルに載っていない、販売中の商品です。"
        products={plan.sold}
      />
      <ProductList
        title="販売中に戻る商品"
        note="販売済みですが、ファイルに載っている商品です。販売日時は消え、変更の履歴に残ります。"
        products={plan.relisted}
      />
      <ProductList
        title="非表示のため取り込まない商品"
        note="ファイルに載っていますが、非表示にしているので変わりません。取り込むには、商品の一覧で「非表示」を選び、先に表示に戻してください。"
        products={plan.hidden}
      />
    </div>
  );
}
