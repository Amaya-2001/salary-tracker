(function () {
  "use strict";

  const L = window.Logic;
  const KEY = "salary-tracker-v1"; // same key as before, so existing entries carry over
  const $ = (id) => document.getElementById(id);

  // Builds an element. Text is always set as text, never as HTML.
  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function button(text, onClick) {
    const node = el("button", { type: "button", textContent: text, className: "small" });
    node.addEventListener("click", onClick);
    return node;
  }

  const pad = (n) => String(n).padStart(2, "0");
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const round = (value) => Math.round(Number(value) * 100) / 100;

  function notify(message) {
    $("notice").textContent = message;
    $("notice").hidden = !message;
  }

  let toastTimer;
  function toast(message) {
    $("toast").textContent = message;
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $("toast").hidden = true; }, 3000);
  }

  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      if (!raw) return L.emptyData();
      const parsed = JSON.parse(raw);
      const result = L.parseData(parsed);
      // Keep the old format once, in case the conversion is ever wrong.
      if (parsed.version === 1) localStorage.setItem(KEY + "-before-update", raw);
      return result;
    } catch (err) {
      try { if (raw) localStorage.setItem(KEY + "-damaged", raw); } catch (_) { /* storage blocked */ }
      notify("Saved data could not be read. Restore a backup if you have one.");
      return L.emptyData();
    }
  }

  let data = load();
  let month = today().slice(0, 7);
  let editing = null;
  let buying = null; // wait-list item being recorded as an expense
  let touched = false; // true once the user picks a category or bucket by hand

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      notify("");
    } catch (err) {
      notify("Could not save in this browser. Download a backup now so you do not lose your data.");
    }
  }

  function commit(message) {
    save();
    render();
    if (message) toast(message);
  }

  const money = (n) =>
    new Intl.NumberFormat("en-LK", {
      style: "currency", currency: data.currency,
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2,
    }).format(n);

  const monthLabel = (m, style = "long") =>
    new Date(m + "-15T00:00:00").toLocaleDateString("en-GB", { month: style, year: style === "long" ? "numeric" : "2-digit" });

  const bucket = (id) => L.BUCKETS.find((b) => b.id === id);
  const swatch = (cls) => el("span", { className: "swatch " + cls });
  const empty = (text) => el("p", { className: "muted", textContent: text });

  function tip(node, text) {
    const box = $("tooltip");
    const showAt = (x, y) => {
      box.textContent = text;
      box.hidden = false;
      box.style.left = Math.max(4, Math.min(x + 12, window.innerWidth - box.offsetWidth - 4)) + "px";
      box.style.top = Math.max(4, y - box.offsetHeight - 8) + "px";
    };
    const hide = () => { box.hidden = true; };
    node.tabIndex = 0;
    node.setAttribute("aria-label", text);
    node.addEventListener("pointermove", (e) => showAt(e.clientX, e.clientY));
    node.addEventListener("pointerleave", hide);
    node.addEventListener("focus", () => {
      const r = node.getBoundingClientRect();
      showAt(r.left, r.top);
    });
    node.addEventListener("blur", hide);
    return node;
  }

  function meter(label, value, limit, cls, sub) {
    const fill = el("div", { className: cls });
    fill.style.width = (limit > 0 ? Math.min((value / limit) * 100, 100) : 0) + "%";
    const track = el("div", { className: "track" }, fill);
    track.setAttribute("aria-hidden", "true");
    return el("div", { className: "meter" },
      el("div", { className: "meter-head" }, el("strong", {}, swatch(cls), label),
        el("span", { textContent: limit > 0 ? `${money(value)} of ${money(limit)}` : money(value) })),
      track, el("small", { textContent: sub }));
  }

  // ----- Home -----

  function renderHero(s) {
    const safe = L.safeToSpend(s, today());
    let label = "Left this month";
    let figure = money(s.left);
    if (s.salary <= 0) {
      label = "Start here";
      figure = "Add your salary";
    } else if (safe !== null) {
      label = "Safe to spend on wants today";
      figure = money(safe);
    }
    const fact = (name, value) => el("div", {}, el("span", { textContent: name }), el("strong", { textContent: value }));
    const days = L.streak(data, today());
    $("hero").replaceChildren(
      el("div", { className: "label", textContent: label }),
      el("div", { className: "figure", textContent: figure }),
      el("div", { className: "facts" },
        fact("Salary", money(s.salary)),
        fact("Spent", money(s.spent)),
        fact(s.left < 0 ? "Over by" : "Left", s.salary > 0 ? money(Math.abs(s.left)) : "-"),
        fact("No-want streak", `🔥 ${days} ${days === 1 ? "day" : "days"}`)));
    $("salary-summary").textContent = s.salary > 0 ? "Change salary" : "Set salary";
    $("salary").value = s.salary || "";

    const v = L.verdict(s);
    const icon = { good: "✔ ", warning: "⚠ ", critical: "✖ ", none: "👋 " }[v.level];
    $("verdict").className = "verdict " + v.level;
    $("verdict").textContent = icon + v.text;
  }

  function renderBuckets(s) {
    $("buckets").replaceChildren(...L.budget(s).map((b) => {
      let sub = `${b.share}% of salary`;
      if (s.salary > 0) {
        if (b.id === "savings") sub = b.left > 0 ? `${money(b.left)} more to reach it` : "Reached 🎉";
        else sub = b.left >= 0 ? `${money(b.left)} left` : `⚠ Over by ${money(-b.left)}`;
      }
      return meter(`${b.label} ${b.share}%`, b.used, b.limit, b.id, sub);
    }));
  }

  function renderDonut(s) {
    const parts = [
      ["need", "Needs", s.need], ["want", "Wants", s.want],
      ["savings", "Savings", s.savings], ["unused", "Not used", Math.max(s.left, 0)],
    ];
    const whole = parts.reduce((sum, p) => sum + p[2], 0);
    if (whole <= 0) return $("donut").replaceChildren(empty("Your chart appears after you add your salary."));
    let from = 0;
    const stops = [];
    for (const [cls, , value] of parts) {
      if (value <= 0) continue;
      const to = from + (value / whole) * 100;
      // The thin surface-coloured sliver separates neighbouring slices.
      const gap = Math.max(to - 0.6, from);
      stops.push(`var(--${cls}) ${from}% ${gap}%`, `var(--surface) ${gap}% ${to}%`);
      from = to;
    }
    const ring = el("div", { className: "donut" },
      el("div", {}, el("strong", { textContent: s.salary > 0 ? L.percent(s.savings, s.salary) + "%" : "-" }), "saved"));
    ring.style.background = `conic-gradient(${stops.join(",")})`;
    const rows = parts.map(([cls, label, value]) => el("tr", {},
      el("td", {}, swatch(cls), label),
      el("td", { className: "num", textContent: money(value) }),
      el("td", { className: "num", textContent: s.salary > 0 ? L.percent(value, s.salary) + "%" : "-" })));
    const children = [el("div", { className: "donut-wrap" }, ring, el("table", { className: "legend-table" }, el("tbody", {}, ...rows)))];
    if (s.regret > 0) children.push(empty(`${money(s.regret)} of this went on purchases you regret.`));
    $("donut").replaceChildren(...children);
  }

  function renderWishes() {
    const now = Date.now();
    const waiting = data.wishes.filter((w) => w.status === "waiting");
    const skipped = L.skippedTotal(data);
    $("wishes-card").hidden = !waiting.length && !skipped;
    const items = waiting.map((w) => {
      const left = L.waitLeft(w, now);
      const hours = Math.ceil(left / 3600000);
      const actions = [button("Skip it 💪", () => {
        w.status = "skipped";
        if (buying === w.id) resetForm();
        commit(`${money(w.amount)} kept. Nice choice.`);
      })];
      if (!left) actions.push(button("I bought it", () => buyWish(w)));
      actions.push(button("Remove", () => {
        data.wishes = data.wishes.filter((x) => x.id !== w.id);
        if (buying === w.id) resetForm();
        commit();
      }));
      return el("div", { className: "item" },
        el("span", { className: "grow" }, el("strong", { textContent: `${w.name} - ${money(w.amount)}` }),
          el("small", { textContent: left
            ? `About ${hours} ${hours === 1 ? "hour" : "hours"} to wait`
            : "Time is up. Do you still want it?" })),
        ...actions);
    });
    if (skipped > 0) {
      items.push(empty(`You have skipped ${money(skipped)} by waiting. Move it to savings and record it to grow your goal.`));
    }
    $("wishes").replaceChildren(...items);
  }

  function renderReview() {
    const pending = L.toReview(data, today());
    $("review-card").hidden = !pending.length;
    const judge = (expense, review) => {
      expense.review = review;
      if (editing === expense.id) resetForm();
      commit(review === "regret" ? "Noted. We will remind you next time." : "Good. Enjoy it guilt-free.");
    };
    const items = pending.slice(0, 3).map((e) => el("div", { className: "item" },
      el("span", { className: "grow" }, el("strong", { textContent: `${e.note || e.category} - ${money(e.amount)}` }),
        el("small", { textContent: `${e.category}, ${e.date}` })),
      button("👍 Worth it", () => judge(e, "worth")),
      button("👎 Regret", () => judge(e, "regret"))));
    if (pending.length > 3) items.push(empty(`${pending.length - 3} more after these.`));
    $("review").replaceChildren(...items);
  }

  // ----- Add -----

  const picked = (name) => document.querySelector(`input[name="${name}"]:checked`).value;
  const pick = (name, value) => {
    document.querySelector(`input[name="${name}"][value="${value}"]`).checked = true;
  };

  function updateForm() {
    const amount = Number($("amount").value);
    const salary = L.salaryFor(data, ($("date").value || today()).slice(0, 7));
    const hours = L.workHours(amount, salary);
    const wantIt = picked("bucket") === "want";
    $("work-time").hidden = !(wantIt && hours >= 1);
    $("work-time").textContent = hours < 8
      ? `⏱ This costs about ${Math.round(hours)} hours of your work.`
      : `⏱ This costs about ${(hours / 8).toFixed(1)} working days of your salary.`;

    const r = L.regrets(data, picked("category"));
    $("regret-hint").hidden = !r.count || editing !== null;
    $("regret-hint").textContent =
      `✋ Think twice: you regretted ${r.count} ${r.count === 1 ? "purchase" : "purchases"} here (${money(r.total)}).`;
    $("park").hidden = !wantIt || editing !== null || buying !== null;
  }

  // Chooses the category and bucket from the note, unless the user already chose.
  function suggest() {
    if (touched || editing !== null || buying !== null) return;
    const note = $("note").value;
    const found = L.guess(note, data.learned);
    pick("category", found ? found.category : "Other");
    pick("bucket", found ? found.bucket : "want");
    if (found) {
      $("guess").textContent = `✨ Sorted as ${found.category} · ${bucket(found.bucket).one}` +
        `${found.learned ? " (as you chose before)" : ""}. Tap below to change.`;
    } else {
      $("guess").textContent = note.trim() ? "Not recognised yet. Pick a category and I will remember it." : "";
    }
    updateForm();
  }

  function resetForm() {
    editing = null;
    buying = null;
    touched = false;
    $("expense-form").reset();
    $("date").value = today().startsWith(month) ? today() : month + "-01";
    $("guess").textContent = "";
    $("form-title").textContent = "Add expense";
    $("submit").textContent = "Save expense";
    $("cancel").hidden = true;
    updateForm();
  }

  function fillForm(entry) {
    $("note").value = entry.note;
    $("amount").value = entry.amount;
    $("date").value = entry.date;
    pick("category", entry.category);
    pick("bucket", entry.bucket);
    $("cancel").hidden = false;
    updateForm();
  }

  function startEdit(e) {
    resetForm();
    editing = e.id;
    fillForm(e);
    $("form-title").textContent = "Edit expense";
    $("submit").textContent = "Save changes";
    show("add");
  }

  function buyWish(w) {
    resetForm();
    buying = w.id;
    fillForm({ note: w.name, amount: w.amount, date: today(), category: w.category, bucket: "want" });
    show("add");
  }

  // ----- Goals -----

  const KNOWLEDGE = {
    savings: ["Savings account", "Easy to withdraw. Usually a low return."],
    deposit: ["Fixed deposit", "Set interest for a fixed term. Breaking it early usually costs you. Check what deposit insurance covers."],
    bills: ["Government treasury bills and bonds", "Money lent to the government for a set term. The price can change if sold early, and some risk remains."],
    moneyMarket: ["Money market unit trust", "A pooled fund of short-term investments. Not guaranteed. Check fees."],
    incomeFund: ["Income unit trust", "A pooled fund of interest-earning investments. Can lose value. Check fees."],
    balancedFund: ["Balanced or equity unit trust", "Includes shares. Can grow more and can also fall sharply."],
    shares: ["Shares", "Part ownership of companies. Large swings; you can lose much of your money."],
  };
  const OPTIONS = {
    short: ["Within 3 years the money is needed soon, so people usually avoid things whose value can drop.",
      ["savings", "deposit", "bills", "moneyMarket"]],
    medium: ["Over 3 to 7 years, some people mix safer choices with a smaller part that can rise and fall.",
      ["deposit", "bills", "incomeFund", "balancedFund"]],
    long: ["Over more than 7 years there is more time to recover from falls, though losses are still possible.",
      ["deposit", "bills", "balancedFund", "shares"]],
    emergency: ["An emergency fund needs to be easy to reach and unlikely to drop in value.",
      ["savings", "moneyMarket"]],
  };

  const card = (title, ...children) => el("div", { className: "card" }, el("h2", { textContent: title }), ...children);

  function renderGoal() {
    const progress = L.goalProgress(data);
    if (!progress) {
      $("plan").replaceChildren();
      return $("goal").replaceChildren(empty("🎯 Picture something you want: a home, a vehicle, a course. Set it below and watch it get closer."));
    }
    const g = data.goal;
    const kind = L.GOAL_KINDS.find((k) => k.id === g.kind);
    const reached = progress.saved >= g.target;
    $("goal").replaceChildren(meter(`${kind.icon} ${g.name}`, progress.saved, g.target, "savings",
      reached ? "Goal reached. Well done! 🎉" : `${progress.percent}% there · ${money(round(g.target - progress.saved))} to go`),
    empty(`Savings you record from ${g.since} are added automatically.`));
    if (reached) return $("plan").replaceChildren();

    const now = today().slice(0, 7);
    const months = g.by ? L.monthsBetween(now, g.by) : 0;
    const s = L.summarize(data, now);
    const twenty = L.budget(s)[2].limit;
    const steps = [];
    if (months > 0) {
      const need = L.monthlyNeeded(g.target, progress.saved, months);
      steps.push(el("p", {}, "Put aside about ", el("strong", { textContent: money(need) }),
        ` a month for ${months} months, with no growth counted.`));
      if (twenty > 0) {
        steps.push(empty(need <= twenty
          ? `That fits inside your 20% savings (${money(twenty)}).`
          : `That is more than your 20% savings (${money(twenty)}). Consider a later date, a smaller target or fewer wants.`));
      }
      // A what-if calculator. The rate is the user's own assumption.
      const rate = el("input", { type: "number", min: "0", max: "30", step: "0.5", inputMode: "decimal", placeholder: "e.g. 5" });
      const result = el("p", { className: "muted" });
      rate.addEventListener("input", () => {
        const r = Number(rate.value);
        result.textContent = r > 0 && r <= 30
          ? `If it earned ${r}% every year, about ${money(L.monthlyNeeded(g.target, progress.saved, months, r))} a month. Real returns can be lower, and tax and price rises are not counted.`
          : "";
      });
      steps.push(el("label", {}, "What if it grew by this % a year?", rate), result);
    } else {
      steps.push(empty(g.by
        ? "The target month has arrived. Pick a later one to get a new plan."
        : `Add a target month to see the monthly amount${twenty > 0 ? `. Your 20% is ${money(twenty)}` : ""}.`));
    }
    const cards = [card("Your plan", ...steps)];

    if (g.kind !== "emergency") {
      cards.push(card("🛟 First, a safety net",
        empty("A common guide is to keep 3 to 6 months of needs somewhere easy to reach before investing." +
          (s.need > 0 ? ` Based on this month's needs, that is ${money(round(s.need * 3))} to ${money(round(s.need * 6))}.` : ""))));
    }

    if (months > 0 || g.kind === "emergency") {
      const [intro, keys] = OPTIONS[g.kind === "emergency" ? "emergency" : L.horizon(months)];
      cards.push(card("📚 Options to learn about",
        el("p", { textContent: intro }),
        el("ul", {}, ...keys.map((k) => el("li", {}, el("strong", { textContent: KNOWLEDGE[k][0] + ". " }), KNOWLEDGE[k][1]))),
        ...(g.kind === "house" ? [empty("For a house, also plan for the down payment, legal fees and loan repayments, and compare housing loans from several lenders.")] : []),
        empty("General education only, not financial advice. This app does not know your full situation. Check current rates and speak to a licensed adviser before investing.")));
    }
    $("plan").replaceChildren(...cards);
  }

  // ----- History -----

  function renderTrend() {
    const months = [-5, -4, -3, -2, -1, 0].map((n) => L.summarize(data, L.shiftMonth(month, n)));
    const max = Math.max(...months.map((s) => s.spent + s.savings));
    if (max <= 0) return $("trend").replaceChildren(empty("Your monthly history will appear here."));
    const legend = el("div", { className: "legend" }, ...L.BUCKETS.map((b) => el("span", {}, swatch(b.id), b.label)));
    const chart = el("div", { className: "trend" }, ...months.map((s) => {
      const plot = el("div", { className: "plot" });
      for (const b of L.BUCKETS) {
        if (s[b.id] <= 0) continue;
        const segment = el("div", { className: b.id });
        // 150px leaves room for the 2px gaps inside the 160px plot.
        segment.style.height = Math.max((s[b.id] / max) * 150, 2) + "px";
        plot.append(tip(segment, `${monthLabel(s.month)}\n${b.label}: ${money(s[b.id])}`));
      }
      return el("div", { className: "column" }, plot, el("span", { textContent: monthLabel(s.month, "short") }));
    }));
    const head = el("tr", {}, ...["Month", "Salary", "Needs", "Wants", "Savings"].map((h) => el("th", { textContent: h })));
    const body = months.filter((s) => s.count).map((s) => el("tr", {},
      el("td", { textContent: monthLabel(s.month, "short") }),
      ...[s.salary, s.need, s.want, s.savings].map((n) => el("td", { textContent: money(n) }))));
    const details = el("details", {}, el("summary", { textContent: "Show as table" }),
      el("div", { className: "scroll" }, el("table", {}, el("thead", {}, head), el("tbody", {}, ...body))));
    $("trend").replaceChildren(legend, chart, details);
  }

  function renderCategories(s) {
    if (!s.categories.length) return $("by-category").replaceChildren(empty("No spending recorded."));
    const max = s.categories[0].value;
    $("by-category").replaceChildren(...s.categories.map((c) => {
      const bar = el("div", { className: "bar" });
      bar.style.width = (c.value / max) * 100 + "%";
      return el("div", { className: "bar-row" },
        el("span", { textContent: c.name }),
        el("div", {}, tip(bar, `${c.name}: ${money(c.value)} (${L.percent(c.value, s.spent)}% of spending)`)),
        el("span", { className: "num", textContent: money(c.value) }));
    }));
  }

  function renderList() {
    const list = L.expensesFor(data, month).sort((a, b) => b.date.localeCompare(a.date));
    if (!list.length) return $("list").replaceChildren(empty("No entries for this month."));
    $("list").replaceChildren(...list.map((e) => {
      const tags = [el("span", { className: "tag" }, swatch(e.bucket), bucket(e.bucket).one)];
      if (e.review === "regret") tags.push(el("span", { className: "tag", textContent: "👎 Skip next time" }));
      const icon = el("span", { className: "avatar", textContent: L.category(e.category).icon });
      icon.setAttribute("aria-hidden", "true");
      return el("div", { className: "item" }, icon,
        el("span", { className: "grow" }, el("strong", { textContent: e.note || e.category }),
          el("small", {}, `${e.date} · ${e.category}`, ...tags)),
        el("span", { className: "amount", textContent: money(e.amount) }),
        button("Edit", () => startEdit(e)),
        button("Delete", () => {
          if (!confirm(`Delete ${e.note || e.category}, ${money(e.amount)}?`)) return;
          data.expenses = data.expenses.filter((x) => x.id !== e.id);
          if (editing === e.id) resetForm();
          commit();
        }));
    }));
  }

  // ----- Shared -----

  function render() {
    $("tooltip").hidden = true;
    $("month-name").textContent = monthLabel(month);
    $("currency").value = data.currency;
    const s = L.summarize(data, month);
    renderHero(s);
    renderBuckets(s);
    renderDonut(s);
    renderWishes();
    renderReview();
    renderGoal();
    renderTrend();
    renderCategories(s);
    renderList();
    updateForm();
  }

  function show(tab) {
    for (const page of document.querySelectorAll(".page")) page.hidden = page.id !== tab;
    for (const item of document.querySelectorAll("nav button")) {
      if (item.dataset.tab === tab) item.setAttribute("aria-current", "page");
      else item.removeAttribute("aria-current");
    }
    $("tooltip").hidden = true;
    window.scrollTo(0, 0);
  }

  function goTo(next) {
    month = next;
    resetForm();
    render();
  }

  const radio = (name, value, checked, ...content) =>
    el("label", {}, el("input", { type: "radio", name, value, defaultChecked: checked }), el("span", {}, ...content));

  $("categories").append(...L.CATEGORIES.map((c) => radio("category", c.name, c.name === "Other", `${c.icon} ${c.name}`)));
  $("bucket-choice").append(...L.BUCKETS.map((b) =>
    radio("bucket", b.id, b.id === "want", swatch(b.id), b.one, el("small", { textContent: b.hint }))));
  $("goal-kind").append(...L.GOAL_KINDS.map((k) => el("option", { value: k.id, textContent: `${k.icon} ${k.label}` })));

  for (const item of document.querySelectorAll("nav button")) {
    item.addEventListener("click", () => show(item.dataset.tab));
  }
  $("prev").addEventListener("click", () => goTo(L.shiftMonth(month, -1)));
  $("next").addEventListener("click", () => goTo(L.shiftMonth(month, 1)));
  $("currency").addEventListener("change", (e) => {
    data.currency = e.target.value;
    commit();
  });

  $("salary-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const value = round($("salary").value);
    if (!L.isAmount(value)) return notify("Enter a valid salary.");
    data.months[month] = { salary: value };
    $("salary-box").open = false;
    commit("Salary saved. Your plan is updated.");
  });

  $("note").addEventListener("input", suggest);
  $("amount").addEventListener("input", updateForm);
  $("date").addEventListener("change", updateForm);
  $("categories").addEventListener("change", () => {
    touched = true;
    pick("bucket", L.category(picked("category")).bucket);
    $("guess").textContent = "";
    updateForm();
  });
  $("bucket-choice").addEventListener("change", () => {
    touched = true;
    updateForm();
  });

  $("expense-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const amount = round($("amount").value);
    const date = $("date").value;
    if (!L.isAmount(amount) || amount <= 0 || !L.isDate(date)) return notify("Enter a valid amount and date.");
    const entry = {
      id: editing || newId(), date, amount,
      bucket: picked("bucket"), category: picked("category"), note: $("note").value.trim(),
    };
    const index = data.expenses.findIndex((e) => e.id === entry.id);
    if (index >= 0) {
      // A verdict on a purchase only applies while it is still a want.
      const { review } = data.expenses[index];
      if (review && entry.bucket === "want") entry.review = review;
      data.expenses[index] = entry;
    } else data.expenses.push(entry);

    // Remember a hand-picked choice for the next time this note is typed.
    const key = L.noteKey(entry.note);
    if (key && key !== "__proto__" && (touched || editing !== null)) {
      data.learned = { ...data.learned, [key]: { category: entry.category, bucket: entry.bucket } };
    }
    const wish = data.wishes.find((w) => w.id === buying);
    if (wish) wish.status = "bought";
    const wasEditing = editing !== null;
    month = date.slice(0, 7);
    resetForm();
    commit(`${wasEditing ? "Updated" : "Saved"}: ${money(entry.amount)} · ${bucket(entry.bucket).one}`);
    show(wasEditing ? "history" : "home");
  });

  $("park").addEventListener("click", () => {
    const name = $("note").value.trim() || picked("category");
    const amount = round($("amount").value);
    if (!L.isAmount(amount) || amount <= 0) {
      $("amount").focus();
      return toast("Enter the price first.");
    }
    data.wishes.push({ id: newId(), name, amount, category: picked("category"), added: Date.now(), status: "waiting" });
    resetForm();
    commit("Parked for 24 hours. Decide tomorrow.");
    show("home");
  });

  $("cancel").addEventListener("click", () => {
    resetForm();
    show("home");
  });

  $("goal-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = $("goal-name").value.trim();
    const target = round($("goal-target").value);
    const start = round($("goal-start").value);
    const by = $("goal-by").value;
    if (!name || !L.isAmount(target) || target <= 0 || !L.isAmount(start)) return notify("Enter a goal name and a target amount.");
    if (by && (!L.isMonth(by) || by <= today().slice(0, 7))) return notify("Choose a target month in the future.");
    // Keeping the same name keeps the start date, so recorded savings still count.
    const since = data.goal && data.goal.name === name ? data.goal.since : today();
    data.goal = { kind: $("goal-kind").value, name, target, start, by, since };
    $("goal-edit").open = false;
    commit("Goal saved.");
  });

  $("goal-edit").addEventListener("toggle", () => {
    if (!$("goal-edit").open || !data.goal) return;
    $("goal-kind").value = data.goal.kind;
    $("goal-name").value = data.goal.name;
    $("goal-target").value = data.goal.target;
    $("goal-start").value = data.goal.start || "";
    $("goal-by").value = data.goal.by;
  });

  $("export").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    el("a", { href: url, download: `salary-backup-${today()}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  $("import").addEventListener("click", () => $("file").click());
  $("file").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const incoming = L.parseData(JSON.parse(await file.text()));
      if (!confirm(`Replace what is here with ${incoming.expenses.length} entries from the backup?`)) return;
      data = incoming;
      resetForm();
      commit("Backup restored.");
    } catch (err) {
      notify("Could not restore: " + (err instanceof SyntaxError ? "the file is not valid JSON." : err.message));
    }
  });

  // Keeps the countdown current while the page stays open.
  setInterval(() => {
    if (!$("wishes").contains(document.activeElement)) renderWishes();
  }, 60000);

  resetForm();
  render();
  show("home");

  // Offline support. Only works on a web address, not on a double-clicked file.
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* the app still works online */ });
  }
})();
