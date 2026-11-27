// Run with: node --test
const test = require("node:test");
const assert = require("node:assert");
const L = require("./logic.js");

const entry = (id, date, amount, bucket, extra = {}) =>
  ({ id, date, amount, bucket, category: "Other", note: "", ...extra });

function sample() {
  const data = L.emptyData();
  data.months["2026-10"] = { salary: 1000 };
  data.expenses = [
    entry("a", "2026-11-01", 400.1, "need"),
    entry("b", "2026-11-02", 100.2, "want"),
    entry("c", "2026-11-03", 100, "savings"),
    entry("d", "2026-10-03", 50, "want"),
  ];
  return data;
}

test("summary and 50/30/20 limits", () => {
  const s = L.summarize(sample(), "2026-11");
  assert.deepStrictEqual([s.need, s.want, s.savings, s.spent, s.left], [400.1, 100.2, 100, 500.3, 399.7]);
  assert.deepStrictEqual(L.budget(s).map((b) => b.limit), [500, 300, 200]);
  assert.strictEqual(L.budget(s)[1].left, 199.8);
});

test("verdict follows the rule", () => {
  const base = { salary: 100, count: 1, need: 40, want: 20, savings: 20, left: 20 };
  assert.strictEqual(L.verdict(base).level, "good");
  assert.strictEqual(L.verdict({ ...base, want: 31 }).level, "warning");
  assert.strictEqual(L.verdict({ ...base, need: 51 }).level, "warning");
  assert.strictEqual(L.verdict({ ...base, left: -1 }).level, "critical");
  assert.strictEqual(L.verdict({ ...base, salary: 0 }).level, "none");
});

test("words choose the category, and your correction wins", () => {
  assert.deepStrictEqual(L.guess("Pizza with friends"), { category: "Eating out", bucket: "want", learned: false });
  assert.strictEqual(L.guess("Electricity bill").bucket, "need");
  assert.strictEqual(L.guess("busy"), null);
  assert.strictEqual(L.guess(""), null);
  assert.strictEqual(L.guess("constructor"), null);
  const learned = { pizza: { category: "Family", bucket: "need" } };
  assert.deepStrictEqual(L.guess("  PIZZA ", learned), { category: "Family", bucket: "need", learned: true });
});

test("safe to spend uses the wants left over the days left", () => {
  const s = L.summarize(sample(), "2026-11");
  assert.strictEqual(L.safeToSpend(s, "2026-11-21"), 19.98);
  assert.strictEqual(L.safeToSpend(s, "2026-12-01"), null);
  assert.strictEqual(L.safeToSpend({ ...s, left: -5 }, "2026-11-21"), 0);
});

test("streak counts days without a want", () => {
  const data = sample();
  assert.strictEqual(L.streak(data, "2026-11-05"), 3);
  assert.strictEqual(L.streak(data, "2026-11-02"), 0);
  assert.strictEqual(L.streak(L.emptyData(), "2026-11-05"), 0);
});

test("goal progress and monthly amount", () => {
  const data = sample();
  data.goal = { kind: "house", name: "Home", target: 1000, start: 150, by: "", since: "2026-11-01" };
  assert.deepStrictEqual(L.goalProgress(data), { saved: 250, percent: 25 });
  assert.strictEqual(L.monthlyNeeded(1200, 0, 12), 100);
  assert.strictEqual(L.monthlyNeeded(1200, 1300, 12), 0);
  assert.ok(L.monthlyNeeded(1200, 0, 12, 12) < 100);
  assert.deepStrictEqual([12, 60, 120].map(L.horizon), ["short", "medium", "long"]);
  assert.strictEqual(L.monthsBetween("2026-11", "2028-01"), 14);
});

test("wait list and review", () => {
  const wish = { amount: 50, added: 1000, status: "skipped" };
  assert.strictEqual(L.waitLeft(wish, 1000), L.WAIT_MS);
  assert.strictEqual(L.waitLeft(wish, 1000 + L.WAIT_MS + 5), 0);
  assert.strictEqual(L.skippedTotal({ wishes: [wish] }), 50);
  assert.deepStrictEqual(L.toReview(sample(), "2026-11-27").map((e) => e.id), ["b", "d"]);
});

test("data from the previous version is converted, not lost", () => {
  const old = {
    version: 1, currency: "LKR", months: { "2026-11": { salary: 1000 } },
    expenses: [
      { id: "a", date: "2026-11-01", amount: 5, type: "mandatory", category: "Other", note: "" },
      { id: "b", date: "2026-11-01", amount: 6, type: "avoidable", category: "Other", note: "" },
    ],
    goal: { name: "Laptop", target: 400, since: "2026-11-01" },
  };
  const data = L.parseData(old);
  assert.deepStrictEqual(data.expenses.map((e) => [e.bucket, e.review]), [["need", undefined], ["want", "regret"]]);
  assert.deepStrictEqual(data.goal, { kind: "other", name: "Laptop", target: 400, start: 0, by: "", since: "2026-11-01" });
});

test("a backup survives export and restore, and damage is rejected", () => {
  const data = sample();
  data.learned = { pizza: { category: "Family", bucket: "need" } };
  data.wishes = [{ id: "w", name: "Shoes", amount: 50, category: "Shopping", added: 1, status: "waiting" }];
  assert.deepStrictEqual(L.parseData(JSON.parse(JSON.stringify(data))), data);
  assert.throws(() => L.parseData({}));
  data.expenses[0].date = "2026-02-31";
  assert.throws(() => L.parseData(data));
});
