import { describe, expect, it } from "vitest";
import { readStatusChange, toRelistedHistory, toSoldHistory } from "./statusChange";

const SOLD_AT = new Date("2026-12-20T01:02:03Z");

describe("状態の変更の履歴", () => {
  it("書いた値から、変更後の状態と前の販売日時を読める", () => {
    const sold = toSoldHistory(SOLD_AT, "job-1");
    const relisted = toRelistedHistory(SOLD_AT);
    expect(readStatusChange(sold.oldValue, sold.newValue)).toEqual({ to: "SOLD", previousSoldAt: null });
    expect(readStatusChange(relisted.oldValue, relisted.newValue)).toEqual({ to: "ACTIVE", previousSoldAt: SOLD_AT });
  });

  it("取込のIDは、取込で変わったときだけ残す", () => {
    expect(toSoldHistory(SOLD_AT, "job-1").newValue).toHaveProperty("importJobId", "job-1");
    expect(toRelistedHistory(SOLD_AT).newValue).not.toHaveProperty("importJobId");
  });

  it("「販売済みにする」が残した、日時のない以前の形も読める", () => {
    expect(readStatusChange({ status: "ACTIVE" }, { status: "SOLD" })).toEqual({ to: "SOLD", previousSoldAt: null });
  });

  it.each([null, "SOLD", [], {}, { status: "OTHER" }])("読めない形（%j）なら null", (value) => {
    expect(readStatusChange(null, value)).toBeNull();
  });

  it("前の販売日時が日時として読めなければ、日時だけを null にする", () => {
    expect(readStatusChange({ soldAt: "いつか" }, { status: "ACTIVE" })).toEqual({ to: "ACTIVE", previousSoldAt: null });
  });
});
