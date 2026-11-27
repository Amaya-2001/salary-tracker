// Calculations and data checks. No screen code here, so it can be tested with Node.
(function (root) {
  "use strict";

  // The 50/30/20 rule.
  const BUCKETS = [
    { id: "need", label: "Needs", one: "Need", share: 50, hint: "Must pay" },
    { id: "want", label: "Wants", one: "Want", share: 30, hint: "Nice to have" },
    { id: "savings", label: "Savings", one: "Savings", share: 20, hint: "Put aside" },
  ];

  // Each category has a usual bucket and the words that point to it.
  const CATEGORIES = [
    { name: "Food & groceries", icon: "🛒", bucket: "need", words: "grocery groceries rice vegetable vegetables fruit milk bread meat fish egg eggs supermarket keells cargills market food lunch breakfast" },
    { name: "Rent & housing", icon: "🏠", bucket: "need", words: "rent boarding lease mortgage annex" },
    { name: "Bills & utilities", icon: "💡", bucket: "need", words: "bill electricity water gas internet wifi broadband phone mobile reload dialog mobitel hutch airtel ceb leco slt" },
    { name: "Transport", icon: "🚌", bucket: "need", words: "bus train fuel petrol diesel taxi uber pickme tuk fare parking transport" },
    { name: "Loans & debt", icon: "🏦", bucket: "need", words: "loan emi instalment installment debt leasing interest" },
    { name: "Health", icon: "💊", bucket: "need", words: "medicine pharmacy doctor hospital clinic dental health channelling" },
    { name: "Education", icon: "🎓", bucket: "need", words: "course class tuition book books exam university school campus education" },
    { name: "Family", icon: "👨‍👩‍👧", bucket: "need", words: "parents mother father child children family baby" },
    { name: "Shopping", icon: "🛍️", bucket: "want", words: "clothes clothing dress shirt shoes bag gadget headphones watch daraz shopping cosmetics" },
    { name: "Eating out", icon: "🍔", bucket: "want", words: "pizza burger restaurant cafe coffee kfc takeaway delivery snacks dinner party drinks" },
    { name: "Entertainment", icon: "🎬", bucket: "want", words: "movie cinema film netflix spotify youtube game games concert trip tour holiday subscription" },
    { name: "Savings & investment", icon: "🌱", bucket: "savings", words: "savings save deposit invest investment fd shares unit seettu" },
    { name: "Other", icon: "📦", bucket: "want", words: "" },
  ];

  const GOAL_KINDS = [
    { id: "emergency", label: "Emergency fund", icon: "🛟" },
    { id: "house", label: "House", icon: "🏡" },
    { id: "vehicle", label: "Vehicle", icon: "🚗" },
    { id: "education", label: "Education", icon: "🎓" },
    { id: "other", label: "Something else", icon: "✨" },
  ];

  const emptyData = () => ({
    version: 2, currency: "LKR", months: {}, expenses: [], wishes: [], goal: null, learned: {},
  });

  // Money is summed in cents to avoid rounding drift.
  const cents = (n) => Math.round(n * 100);
  const total = (list) => list.reduce((sum, e) => sum + cents(e.amount), 0) / 100;

  const isMonth = (s) => typeof s === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

  function isDate(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(s + "T00:00:00Z");
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }

  const isAmount = (n) => typeof n === "number" && isFinite(n) && n >= 0 && n <= 1e12;
  const category = (name) => CATEGORIES.find((c) => c.name === name);
  const noteKey = (note) => note.trim().toLowerCase().replace(/\s+/g, " ");

  // Works out category and bucket from what was typed. Your own earlier choice wins.
  function guess(note, learned = {}) {
    const key = noteKey(note);
    if (!key) return null;
    if (Object.prototype.hasOwnProperty.call(learned, key)) return { ...learned[key], learned: true };
    const words = key.split(/[^a-z]+/);
    const found = CATEGORIES.find((c) => c.words.split(" ").some((w) => w && words.includes(w)));
    return found ? { category: found.name, bucket: found.bucket, learned: false } : null;
  }

  function salaryFor(data, month) {
    const earlier = Object.keys(data.months).filter((m) => m <= month).sort();
    return earlier.length ? data.months[earlier[earlier.length - 1]].salary : 0;
  }

  function shiftMonth(month, by) {
    const [y, m] = month.split("-").map(Number);
    const sum = y * 12 + (m - 1) + by;
    return `${Math.floor(sum / 12)}-${String((sum % 12) + 1).padStart(2, "0")}`;
  }

  const monthsBetween = (from, to) =>
    (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));

  const expensesFor = (data, month) => data.expenses.filter((e) => e.date.slice(0, 7) === month);

  function summarize(data, month) {
    const salary = salaryFor(data, month);
    const list = expensesFor(data, month);
    const need = total(list.filter((e) => e.bucket === "need"));
    const want = total(list.filter((e) => e.bucket === "want"));
    const savings = total(list.filter((e) => e.bucket === "savings"));
    const regret = total(list.filter((e) => e.review === "regret"));
    const left = (cents(salary) - cents(need) - cents(want) - cents(savings)) / 100;
    const byCategory = {};
    for (const e of list) {
      if (e.bucket !== "savings") byCategory[e.category] = (byCategory[e.category] || 0) + cents(e.amount);
    }
    return {
      month, count: list.length, salary, need, want, savings, regret, left,
      spent: (cents(need) + cents(want)) / 100,
      categories: Object.entries(byCategory)
        .map(([name, value]) => ({ name, value: value / 100 }))
        .sort((a, b) => b.value - a.value),
    };
  }

  const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

  const budget = (s) => BUCKETS.map((b) => {
    const limit = Math.round(s.salary * b.share) / 100;
    return { ...b, used: s[b.id], limit, left: (cents(limit) - cents(s[b.id])) / 100 };
  });

  function verdict(s) {
    if (s.salary <= 0) return { level: "none", text: "Enter your salary to get your 50/30/20 plan." };
    if (s.left < 0) return { level: "critical", text: "You have gone over your salary this month." };
    if (s.count === 0) return { level: "none", text: "Your plan is ready. Add your first expense." };
    const [need, want, savings] = budget(s);
    if (want.left < 0) return { level: "warning", text: "Wants are over 30%. Try waiting before the next one." };
    if (need.left < 0) return { level: "warning", text: "Needs are over 50%. Look for one bill you can lower." };
    if (savings.left > 0) return { level: "good", text: "Spending is within plan. Savings have not reached 20% yet." };
    return { level: "good", text: "Excellent. You are meeting the 50/30/20 rule." };
  }

  const daysInMonth = (month) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

  // What is left for wants, spread over the days left. Never more than the money left.
  function safeToSpend(s, today) {
    if (s.salary <= 0 || s.month !== today.slice(0, 7)) return null;
    const days = daysInMonth(s.month) - Number(today.slice(8, 10)) + 1;
    const room = Math.max(Math.min(budget(s)[1].left, s.left), 0);
    return Math.floor((room / days) * 100) / 100;
  }

  const dayBefore = (date) => new Date(Date.parse(date + "T00:00:00Z") - 86400000).toISOString().slice(0, 10);

  // Days in a row, ending today, without a want. Starts from the first entry ever recorded.
  function streak(data, today) {
    if (!data.expenses.length) return 0;
    const first = data.expenses.reduce((min, e) => (e.date < min ? e.date : min), data.expenses[0].date);
    const wantDays = new Set(data.expenses.filter((e) => e.bucket === "want").map((e) => e.date));
    let days = 0;
    for (let d = today; d >= first && !wantDays.has(d); d = dayBefore(d)) days++;
    return days;
  }

  // Assumes 22 working days of 8 hours.
  const workHours = (amount, salary) => (salary > 0 ? amount / (salary / 176) : 0);

  const WAIT_MS = 24 * 60 * 60 * 1000;
  const waitLeft = (wish, now) => Math.max(wish.added + WAIT_MS - now, 0);
  const skippedTotal = (data) => total(data.wishes.filter((w) => w.status === "skipped"));

  const toReview = (data, today) =>
    data.expenses
      .filter((e) => e.bucket === "want" && !e.review && e.date < today)
      .sort((a, b) => b.date.localeCompare(a.date));

  function regrets(data, name) {
    const list = data.expenses.filter((e) => e.review === "regret" && e.category === name);
    return { count: list.length, total: total(list) };
  }

  function goalProgress(data) {
    if (!data.goal) return null;
    const { since, start, target } = data.goal;
    const added = total(data.expenses.filter((e) => e.bucket === "savings" && e.date >= since));
    const saved = (cents(start) + cents(added)) / 100;
    return { saved, percent: Math.min(Math.floor((saved / target) * 100), 100) };
  }

  // Amount to put aside each month. rate is an assumed yearly return in percent.
  function monthlyNeeded(target, saved, months, rate = 0) {
    if (saved >= target) return 0;
    const n = Math.max(months, 1);
    const i = rate / 100 / 12;
    if (i === 0) return Math.ceil((target - saved) / n);
    const growth = Math.pow(1 + i, n);
    return Math.max(Math.ceil(((target - saved * growth) * i) / (growth - 1)), 0);
  }

  const horizon = (months) => (months <= 36 ? "short" : months <= 84 ? "medium" : "long");

  // Checks saved data or a backup and returns a clean copy. Version 1 data is converted.
  function parseData(raw) {
    const fail = (why) => { throw new Error(why); };
    const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
    if (!isObject(raw) || (raw.version !== 1 && raw.version !== 2) || !isObject(raw.months) || !Array.isArray(raw.expenses)) {
      fail("This is not a salary tracker backup.");
    }
    const old = raw.version === 1;
    const data = emptyData();
    if (typeof raw.currency === "string" && /^[A-Z]{3}$/.test(raw.currency)) data.currency = raw.currency;
    for (const [m, v] of Object.entries(raw.months)) {
      if (!isMonth(m) || !isObject(v) || !isAmount(v.salary)) fail("A salary entry in the file is damaged.");
      data.months[m] = { salary: v.salary };
    }
    const OLD_TYPES = { mandatory: "need", optional: "want", avoidable: "want", savings: "savings" };
    const isBucket = (id) => BUCKETS.some((b) => b.id === id);
    const seen = new Set();
    raw.expenses.forEach((e, i) => {
      const bucket = isObject(e) ? (old ? OLD_TYPES[e.type] : e.bucket) : null;
      const ok = isObject(e) && typeof e.id === "string" && !seen.has(e.id) && isDate(e.date) &&
        isAmount(e.amount) && e.amount > 0 && isBucket(bucket) && category(e.category) && typeof e.note === "string";
      if (!ok) fail(`Expense number ${i + 1} in the file is damaged.`);
      seen.add(e.id);
      // The old "avoidable" type meant a purchase you regret.
      const review = old && e.type === "avoidable" ? "regret" : e.review;
      data.expenses.push({
        id: e.id, date: e.date, amount: e.amount, bucket, category: e.category, note: e.note.slice(0, 120),
        ...(review === "worth" || review === "regret" ? { review } : {}),
      });
    });
    if (raw.wishes !== undefined) {
      if (!Array.isArray(raw.wishes)) fail("The wait list in the file is damaged.");
      data.wishes = raw.wishes.map((w) => {
        const ok = isObject(w) && typeof w.id === "string" && typeof w.name === "string" &&
          isAmount(w.amount) && w.amount > 0 && category(w.category) &&
          Number.isFinite(w.added) && ["waiting", "skipped", "bought"].includes(w.status);
        if (!ok) fail("The wait list in the file is damaged.");
        return { id: w.id, name: w.name.slice(0, 120), amount: w.amount, category: w.category, added: w.added, status: w.status };
      });
    }
    if (raw.goal !== undefined && raw.goal !== null) {
      const g = raw.goal;
      const kind = isObject(g) && g.kind !== undefined ? g.kind : "other";
      const start = isObject(g) && g.start !== undefined ? g.start : 0;
      const by = isObject(g) && g.by !== undefined ? g.by : "";
      const ok = isObject(g) && typeof g.name === "string" && isAmount(g.target) && g.target > 0 && isDate(g.since) &&
        GOAL_KINDS.some((k) => k.id === kind) && isAmount(start) && (by === "" || isMonth(by));
      if (!ok) fail("The savings goal in the file is damaged.");
      data.goal = { kind, name: g.name.slice(0, 60), target: g.target, start, by, since: g.since };
    }
    if (isObject(raw.learned)) {
      const entries = Object.entries(raw.learned)
        .filter(([, v]) => isObject(v) && category(v.category) && isBucket(v.bucket))
        .map(([k, v]) => [k, { category: v.category, bucket: v.bucket }]);
      data.learned = Object.fromEntries(entries);
    }
    return data;
  }

  const api = {
    BUCKETS, CATEGORIES, GOAL_KINDS, WAIT_MS, emptyData, isMonth, isDate, isAmount, category, noteKey, guess,
    salaryFor, shiftMonth, monthsBetween, expensesFor, summarize, percent, budget, verdict, safeToSpend,
    streak, workHours, waitLeft, skippedTotal, toReview, regrets, goalProgress, monthlyNeeded, horizon, parseData,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.Logic = api;
})(this);
