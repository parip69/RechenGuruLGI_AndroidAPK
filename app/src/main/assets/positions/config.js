/* Shared, pure configuration adapter for the visual primary-school editor. */
(function (root) {
  "use strict";
  const C =
    root.MatheChains ||
    (typeof require === "function" ? require("../rechenketten.js") : null);
  const symbols = { plus: "+", minus: "−", mal: "×", geteilt: "÷" };
  const MAX_LIMIT = 10000;
  const VALID_STEPS = [1, 2, 5, 10, 25, 50, 100, 500, 1000];
  const VALID_RESULT_STEPS = [1, 5, 10, 50, 100, 1000];
  const VALID_NEXT_STEPS = [10, 100, 1000];
  const VALID_PARITIES = ["any", "even", "odd"];
  const VALID_CARRY_PLACES = ["any", "ones", "tens", "hundreds", "multi"];
  const clone = (value) => JSON.parse(JSON.stringify(value));

  function numberSlot(id, min = 0, max = 9) {
    return { id, kind: "range", min, max, allowZero: min === 0, query: false };
  }

  function describeSlot(n) {
    if (!n) return "";
    if (n.kind === "fixed") return String(n.value);
    if (n.kind === "rows") return "Reihen";
    const parts = [n.min + "–" + n.max];
    if (n.step && n.step > 1) parts.push(n.step + "er");
    if (n.parity === "even") parts.push("ger.");
    else if (n.parity === "odd") parts.push("ung.");
    return parts.join(" · ");
  }

  function fromLegacy(mode, s = {}, grade = "0") {
    const max = Math.max(
      5,
      Math.min(
        MAX_LIMIT,
        Number(s.maxWert) ||
          (["mal", "geteilt", "mixMD", "mixALL"].includes(mode) ? 100 : 20),
      ),
    );
    const allowed =
      mode === "plus"
        ? ["plus"]
        : mode === "minus"
          ? ["minus"]
          : mode === "mix"
            ? ["plus", "minus"]
            : mode === "mal" || mode === "squareMal"
              ? ["mal"]
              : mode === "geteilt" || mode === "squareDiv"
                ? ["geteilt"]
                : ["mal", "geteilt"];
    if (mode === "mixALL" || mode === "chain")
      allowed.splice(
        0,
        allowed.length,
        ...(mode === "chain"
          ? C.normalizeOps(s.chainOps)
          : Object.keys(symbols)),
      );
    const count =
      mode === "chain"
        ? s.chainLength === "mixed"
          ? 10
          : Number(s.chainLength) || 4
        : Number(s.operandCount) === 3 &&
            ["plus", "minus", "mix"].includes(mode)
          ? 3
          : 2;
    const numbers = Array.from({ length: count }, (_, i) => {
      const p = s["op" + (i + 1) + "Mode"];
      return numberSlot(
        "n" + i,
        p === "tens" ? 10 : 0,
        p === "tens"
          ? Math.min(99, max)
          : p === "ones"
            ? Math.min(9, max)
            : max,
      );
    });
    const rowsRaw = s.rowTrain || "mixed";
    let rows = rowsRaw;
    try {
      rows = JSON.parse(rowsRaw);
    } catch (_) {
      if (typeof rowsRaw === "string") rows = rowsRaw.split(",");
    }
    if (!Array.isArray(rows)) rows = [rows];
    const squares = rows.includes("squares");
    const config = {
      schema: 1,
      family: mode,
      grade: String(grade),
      numbers,
      operators: Array.from({ length: count - 1 }, (_, i) => ({
        id: "o" + i,
        allowed: allowed.slice(),
        query: false,
      })),
      lengthMode:
        mode === "chain" && s.chainLength === "mixed" ? "mixed" : "fixed",
      pattern: mode === "chain" ? s.chainPattern || "free" : "free",
      resultQuery: true,
      format: ["wahrfalsch", "compare"].includes(s.taskFormat)
        ? s.taskFormat
        : "gap",
      difficulty: ["easy", "hard", "mixed"].includes(s.difficulty)
        ? s.difficulty
        : "standard",
      max,
      intermediateMax: max,
      carry: ["carry", "borrow"].includes(s.difficulty)
        ? "with"
        : ["noCarry", "noBorrow"].includes(s.difficulty)
          ? "without"
          : "any",
      rows: rows.includes("mixed")
        ? Array.from({ length: 10 }, (_, i) => i + 1)
        : rows.map(Number).filter((n) => n >= 1 && n <= 10),
      requireAllRows: !rows.includes("mixed") && rows.some((n) => /^\d+$/.test(String(n))),
      profile: s.mulProfile || "free",
      table: ["mal", "geteilt", "mixMD", "squareMal", "squareDiv"].includes(
        mode,
      ),
      square:
        mode === "squareMal" || mode === "squareDiv"
          ? "only"
          : squares
            ? "mix"
            : "normal",
      taskCount: Number(s.taskCount) || 1,
      legacy: clone(s),
    };
    if (s.onesOnly === "1" && !["plus", "minus", "mix", "chain"].includes(mode))
      numbers.slice(1).forEach((n) => (n.max = Math.min(9, n.max)));
    if (allowed.includes("geteilt"))
      numbers.slice(1).forEach((n) => (n.allowZero = false));
    if (config.profile === "table9")
      config.rows = config.rows.filter((n) => n <= 9);
    if (!config.rows.length)
      config.rows = Array.from(
        { length: config.profile === "table9" ? 9 : 10 },
        (_, i) => i + 1,
      );
    if (["squareMal", "squareDiv"].includes(mode) && !rows.some((n) => /^\d+$/.test(String(n)))) {
      const rootMax = Math.floor(Math.sqrt(max));
      const limit = config.profile === "table9" ? Math.min(9, rootMax) : config.profile === "table" ? Math.min(10, rootMax) : rootMax;
      config.rows = Array.from({ length: limit }, (_, i) => i + 1).filter((n) => config.profile !== "tens" || n % 10 === 0);
    }
    if (s.taskFormat === "faktor") {
      config.resultQuery = false;
      numbers[0].query = true;
      numbers[1].query = true;
    }
    if (s.taskFormat === "operator") {
      config.resultQuery = false;
      config.operators.forEach((o) => (o.query = true));
    }
    return config;
  }

  function domain(n, c) {
    const lo = n.kind === "fixed" ? n.value : n.min,
      hi = n.kind === "fixed" ? n.value : n.max;
    if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo > hi) return [];
    const step = Number.isInteger(n.step) && n.step > 1 ? n.step : 1;
    const parity = n.parity || "any";
    const allowZero = n.allowZero !== false;
    const allowOne = n.allowOne !== false;
    const rowSet = n.kind === "rows" ? new Set(c.rows || []) : null;
    const out = [];
    const first = step > 1 ? Math.ceil(lo / step) * step : lo;
    for (let x = first; x <= hi; x += step) {
      if (!allowZero && x === 0) continue;
      if (!allowOne && x === 1) continue;
      if (parity === "even" && x % 2 !== 0) continue;
      if (parity === "odd" && x % 2 === 0) continue;
      if (rowSet && !rowSet.has(x)) continue;
      out.push(x);
    }
    return out;
  }

  function validate(c) {
    const errors = [];
    const add = (field, message) => errors.push({ field, message });
    if (
      !c ||
      c.schema !== 1 ||
      !Array.isArray(c.numbers) ||
      !Array.isArray(c.operators)
    )
      return [
        {
          field: "config",
          message:
            "Diese Vorlage hat ein unbekanntes Format. Bitte die App aktualisieren.",
        },
      ];
    if (
      c.numbers.length < 2 ||
      c.numbers.length > 10 ||
      c.operators.length !== c.numbers.length - 1
    )
      add(
        "chain",
        "Eine Rechnung braucht 2 bis 10 Zahlen mit je einem Zeichen dazwischen.",
      );
    for (const key of ["max", "intermediateMax"])
      if (!Number.isInteger(c[key]) || c[key] < 1 || c[key] > MAX_LIMIT)
        add(key, "Bitte eine ganze Grenze von 1 bis " + MAX_LIMIT + " eingeben.");
    if (c.resultRule && !["auto", "max", "fixed", "range", "nextMultiple"].includes(c.resultRule))
      add("result", "Bitte eine gültige Ergebnisvorgabe wählen.");
    if ((c.resultRule === "max" || c.resultRule === "fixed") &&
        (!Number.isInteger(c.resultValue) || c.resultValue < 0 || c.resultValue > c.max))
      add("result", "Die Ergebnisvorgabe muss zwischen 0 und der allgemeinen Grenze liegen.");
    if (c.resultRule === "range") {
      if (
        !Number.isInteger(c.resultMin) ||
        !Number.isInteger(c.resultMax) ||
        c.resultMin < 0 ||
        c.resultMax > c.max ||
        c.resultMin > c.resultMax
      )
        add("result", "Der Ergebnisbereich (Von–Bis) muss zwischen 0 und der Grenze liegen und gültig sein.");
    }
    if (c.resultRule === "nextMultiple") {
      if (!VALID_NEXT_STEPS.includes(c.resultStep))
        add("result", "Für „Nächster Zehner/Hunderter/Tausender“ bitte 10er, 100er oder 1000er wählen.");
      if (c.numbers.length !== 2 || c.operators.some((o) => !o?.allowed?.length || o.allowed.some((op) => op !== "plus" && op !== "minus")))
        add("result", "„Nächster Zehner/Hunderter/Tausender“ gilt für 2 Zahlen mit Plus oder Minus.");
    }
    if (c.resultStep != null && !VALID_RESULT_STEPS.includes(c.resultStep))
      add("result", "Ungültige Schrittweite für das Ergebnis.");
    if (c.carryPlace != null && !VALID_CARRY_PLACES.includes(c.carryPlace))
      add("carry", "Ungültige Übergangsstelle.");
    if (c.avoidTrivial != null && typeof c.avoidTrivial !== "boolean")
      add("config", "Ungültige Einstellung für einfache Aufgaben.");
    if (c.analogyPack != null && typeof c.analogyPack !== "boolean")
      add("config", "Ungültige Einstellung für Analogie-Päckchen.");
    if (typeof c.resultQuery !== "boolean" || typeof c.table !== "boolean")
      add("config", "Ungültige Abfrage- oder Reiheneinstellung.");
    if (!["gap", "wahrfalsch", "compare"].includes(c.format || "gap"))
      add("format", "Unbekanntes Aufgabenformat.");
    if (
      !["standard", "easy", "hard", "mixed"].includes(
        c.difficulty || "standard",
      )
    )
      add("difficulty", "Unbekannte Schwierigkeit.");
    if (!["fixed", "mixed"].includes(c.lengthMode || "fixed"))
      add("length", "Bitte feste oder gemischte Kettenlänge wählen.");
    if (!["free", "terms", "startHigh", "mixed"].includes(c.pattern || "free"))
      add("pattern", "Unbekannter Kettenaufbau.");
    const ids = new Set();
    c.numbers.forEach((n, i) => {
      if (!n || typeof n.id !== "string" || ids.has(n.id)) {
        add("chain", "Jedes Kästchen braucht eine eigene Kennung.");
        return;
      }
      ids.add(n.id);
      let slotError = false;
      if (!["fixed", "range", "rows"].includes(n.kind)) {
        add(
          n.id,
          "Bitte feste Zahl, Zahlenbereich oder ausgewählte Reihen wählen.",
        );
        slotError = true;
      }
      const lo = n.kind === "fixed" ? n.value : n.min,
        hi = n.kind === "fixed" ? n.value : n.max;
      if (
        !Number.isInteger(lo) ||
        !Number.isInteger(hi) ||
        lo < 0 ||
        hi > MAX_LIMIT ||
        lo > hi
      ) {
        add(
          n.id,
          "Minimum und Maximum müssen ganze Zahlen von 0 bis " + MAX_LIMIT + " sein; Minimum darf nicht größer sein.",
        );
        slotError = true;
      }
      if (typeof n.query !== "boolean" || typeof n.allowZero !== "boolean") {
        add(n.id, "Ungültige Einstellung für Null oder Lücken.");
        slotError = true;
      }
      if (n.allowOne != null && typeof n.allowOne !== "boolean") {
        add(n.id, "Ungültige Einstellung für die Zahl 1.");
        slotError = true;
      }
      if (n.step != null && !VALID_STEPS.includes(n.step)) {
        add(n.id, "Bitte eine gültige Schrittweite wählen.");
        slotError = true;
      }
      if (n.parity != null && !VALID_PARITIES.includes(n.parity)) {
        add(n.id, "Bitte eine gültige Zahlenart (Alle, Gerade, Ungerade) wählen.");
        slotError = true;
      }
      if (n.allowZero === false && hi === 0) {
        add(
          n.id,
          "Ohne Null bleibt hier keine Zahl. Bitte mindestens 1 erlauben.",
        );
        slotError = true;
      }
      if (
        i > 0 &&
        c.operators[i - 1]?.allowed?.includes("geteilt") &&
        lo === 0 &&
        n.allowZero !== false
      ) {
        add(
          n.id,
          "Ein Teiler darf nicht Null sein. Bitte „Null erlauben“ ausschalten oder Minimum 1 wählen.",
        );
        slotError = true;
      }
      if (!slotError && n.kind !== "rows" && !domain(n, c).length) {
        add(n.id, "In diesem Kästchen passt keine Zahl zu Bereich, Schrittweite und Filter.");
      }
    });
    c.operators.forEach((o) => {
      if (!o || typeof o.id !== "string" || ids.has(o.id)) {
        add("chain", "Jedes Zeichen braucht eine eigene Kennung.");
        return;
      }
      ids.add(o.id);
      if (
        !Array.isArray(o.allowed) ||
        !o.allowed.length ||
        new Set(o.allowed).size !== o.allowed.length ||
        o.allowed.some((op) => !symbols[op])
      )
        add(o.id, "Bitte mindestens eine gültige Rechenart auswählen.");
    });
    if (
      (c.format || "gap") === "gap" &&
      !c.resultQuery &&
      !c.numbers.some((n) => n?.query) &&
      !c.operators.some((o) => o?.query)
    )
      add("query", "Bitte mindestens ein Kästchen zur Abfrage markieren.");
    if (!["any", "with", "without"].includes(c.carry))
      add("carry", "Bitte eine gültige Regel zum Zehnerübergang wählen.");
    if (
      c.carry === "with" &&
      c.carryPlace === "ones" &&
      c.numbers.every((n) => n && (n.step || 1) % 10 === 0)
    )
      add("carry", "Für einen Einerübergang dürfen nicht alle Zahlen 10er/100er-Schritte haben.");
    if (!["free", "table9", "table", "tens"].includes(c.profile))
      add("profile", "Unbekanntes Zahlenprofil.");
    if (!["normal", "only", "mix"].includes(c.square))
      add("square", "Bitte eine gültige Quadratauswahl wählen.");
    if (!Number.isInteger(c.taskCount) || c.taskCount < 1 || c.taskCount > 20)
      add("taskCount", "Bitte 1 bis 20 Aufgaben wählen.");
    if (c.table || c.numbers.some((n) => n?.kind === "rows")) {
      if (
        !Array.isArray(c.rows) ||
        !c.rows.length ||
        c.rows.some((n) => !Number.isInteger(n) || n < 1 || n > (c.square === "only" ? Math.floor(Math.sqrt(c.intermediateMax)) : 10))
      )
        add(
          "rows",
          "Bitte mindestens eine Einmaleinsreihe von 1 bis 10 wählen.",
        );
      if (c.profile === "table9" && c.rows?.includes(10))
        add(
          "profile",
          "Die 10er-Reihe braucht das Profil „1×1 bis 10“ oder „Frei“.",
        );
    }
    if (
      c.table &&
      (c.numbers.length !== 2 ||
        c.operators.some(
          (o) =>
            !o?.allowed ||
            o.allowed.some((op) => !["mal", "geteilt"].includes(op)),
        ))
    )
      add(
        "table",
        "Reihentraining braucht zwei Zahlen und Mal/Geteilt. Für freie Ketten Reihentraining ausschalten.",
      );
    if (
      c.legacy?.flashMode === "1" &&
      ((c.format || "gap") !== "gap" ||
        !c.resultQuery ||
        c.numbers.some((n) => n?.query) ||
        c.operators.some((o) => o?.query))
    )
      add(
        "flash",
        "Blitzmodus braucht „Nur Ergebnis abfragen“ und das Format „Ein fehlendes Kästchen“. Bitte Lückenwahl ändern oder Blitzmodus ausschalten.",
      );
    for (const field of ["flashShowSec", "flashPeekSec"])
      if (
        c.legacy?.[field] != null &&
        (!/^\d{1,2}$/.test(String(c.legacy[field])) ||
          Number(c.legacy[field]) > 30)
      )
        add(
          "flash",
          "Bitte eine Blitz-Anzeigedauer von 0 bis 30 Sekunden eingeben.",
        );
    if (
      c.legacy?.timeLimitSec != null &&
      !/^\d{1,3}$/.test(String(c.legacy.timeLimitSec))
    )
      add("time", "Bitte ein Zeitlimit von 0 bis 999 Sekunden eingeben.");
    return errors;
  }

  function placeCrossings(a, b, op) {
    const ones = op === "plus" ? (a % 10) + (b % 10) >= 10 : a % 10 < b % 10;
    const tens = op === "plus" ? (a % 100) + (b % 100) >= 100 : a % 100 < b % 100;
    const hundreds = op === "plus" ? (a % 1000) + (b % 1000) >= 1000 : a % 1000 < b % 1000;
    return {
      ones,
      tens,
      hundreds,
      count: (ones ? 1 : 0) + (tens ? 1 : 0) + (hundreds ? 1 : 0),
    };
  }

  function transitions(numbers, ops) {
    const ns = numbers.slice(),
      os = ops.slice(),
      crossings = [];
    while (os.length) {
      let i = os.findIndex((o) => o === "mal" || o === "geteilt");
      if (i < 0) i = 0;
      const a = ns[i],
        b = ns[i + 1],
        op = os[i];
      if (op === "plus" || op === "minus") {
        let carry = false;
        for (let factor = 10; factor <= Math.max(a, b) * 10; factor *= 10)
          if (
            op === "plus"
              ? (a % factor) + (b % factor) >= factor
              : a % factor < b % factor
          ) {
            carry = true;
            break;
          }
        crossings.push(carry);
      }
      ns.splice(
        i,
        2,
        op === "plus"
          ? a + b
          : op === "minus"
            ? a - b
            : op === "mal"
              ? a * b
              : a / b,
      );
      os.splice(i, 1);
    }
    return crossings;
  }

  function matchesCarryPlace(numbers, ops, carryPlace) {
    const ns = numbers.slice(),
      os = ops.slice(),
      places = [];
    while (os.length) {
      let i = os.findIndex((o) => o === "mal" || o === "geteilt");
      if (i < 0) i = 0;
      const a = ns[i],
        b = ns[i + 1],
        op = os[i];
      if (op === "plus" || op === "minus") places.push(placeCrossings(a, b, op));
      ns.splice(
        i,
        2,
        op === "plus"
          ? a + b
          : op === "minus"
            ? a - b
            : op === "mal"
              ? a * b
              : a / b,
      );
      os.splice(i, 1);
    }
    if (!places.length) return false;
    if (carryPlace === "ones") return places.every((p) => p.ones);
    if (carryPlace === "tens") return places.every((p) => p.tens);
    if (carryPlace === "hundreds") return places.every((p) => p.hundreds);
    if (carryPlace === "multi") return places.every((p) => p.count >= 2);
    return true;
  }

  function isTrivial(numbers, ops) {
    const ns = numbers.slice(),
      os = ops.slice();
    const isTwo = numbers.length === 2;
    while (os.length) {
      let i = os.findIndex((o) => o === "mal" || o === "geteilt");
      if (i < 0) i = 0;
      const a = ns[i],
        b = ns[i + 1],
        op = os[i];
      if (op === "plus" && (a === 0 || b === 0)) return true;
      if (op === "minus" && (a === 0 || b === 0 || (isTwo && a === b))) return true;
      if (op === "mal" && (a <= 1 || b <= 1)) return true;
      if (op === "geteilt" && (a === 0 || b <= 1 || a === b)) return true;
      ns.splice(
        i,
        2,
        op === "plus"
          ? a + b
          : op === "minus"
            ? a - b
            : op === "mal"
              ? a * b
              : a / b,
      );
      os.splice(i, 1);
    }
    return false;
  }

  function nextMultipleTarget(a, op, step) {
    if (op === "plus") return Math.floor(a / step) * step + step;
    return a % step === 0 ? a - step : Math.floor(a / step) * step;
  }

  function solve(c, numbers, ops) {
    const solved = C.evaluate(numbers, ops, c.intermediateMax);
    if (solved.res > c.max) throw Error("Ergebnisgrenze");
    if (c.resultRule === "max" && solved.res > c.resultValue) throw Error("Ergebnisgrenze");
    if (c.resultRule === "fixed" && solved.res !== c.resultValue) throw Error("Festes Ergebnis passt nicht");
    if (c.resultRule === "range" && (solved.res < c.resultMin || solved.res > c.resultMax))
      throw Error("Ergebnisbereich passt nicht");
    if (c.resultRule === "nextMultiple") {
      const step = c.resultStep || 100;
      const target = nextMultipleTarget(numbers[0], ops[0], step);
      if (target < 0 || target > c.max || solved.res !== target)
        throw Error("Nächster Zehner/Hunderter passt nicht");
    } else if (c.resultStep > 1 && solved.res % c.resultStep !== 0) {
      throw Error("Ergebnis-Schrittweite passt nicht");
    }
    if (c.avoidTrivial && isTrivial(numbers, ops))
      throw Error("Einfache Aufgabe übersprungen");
    const cross = transitions(numbers, ops);
    if (c.carry === "with" && (!cross.length || !cross.every(Boolean)))
      throw Error("Zehnerübergang fehlt");
    if (c.carry === "with" && c.carryPlace && c.carryPlace !== "any" && !matchesCarryPlace(numbers, ops, c.carryPlace))
      throw Error("Gewünschte Übergangsstelle fehlt");
    if (c.carry === "without" && cross.some(Boolean))
      throw Error("Zehnerübergang");
    return solved;
  }

  function candidatesForGap(c, numbers, ops, gap, domains, domainSets) {
    const rhs = solve(c, numbers, ops).res;
    if (gap === "result") return [rhs];
    if (gap.startsWith("o:")) {
      const i = Number(gap.slice(2));
      return Object.keys(symbols).filter((op) => {
        try {
          const test = ops.slice();
          test[i] = op;
          return solve(c, numbers, test).res === rhs;
        } catch (_) {
          return false;
        }
      });
    }
    const i = Number(gap.slice(2));
    const dom = domains[i];
    const domSet = domainSets ? domainSets[i] : new Set(dom);
    if (numbers.length === 2) {
      const other = numbers[1 - i];
      const op = ops[0];
      let candidates;
      if (op === "plus") {
        candidates = [rhs - other];
      } else if (op === "minus") {
        candidates = [i === 0 ? rhs + other : other - rhs];
      } else if (op === "mal") {
        if (other === 0) {
          if (rhs !== 0) return [];
          const hits = [];
          for (const x of dom) {
            const ns = numbers.slice();
            ns[i] = x;
            try {
              if (solve(c, ns, ops).res === rhs) hits.push(x);
            } catch (_) {}
            if (hits.length > 1) break;
          }
          return hits;
        }
        candidates = rhs % other === 0 ? [rhs / other] : [];
      } else {
        if (i === 0) {
          candidates = other !== 0 ? [rhs * other] : [];
        } else if (other === 0) {
          if (rhs !== 0) return [];
          const hits = [];
          for (const x of dom) {
            if (x === 0) continue;
            const ns = numbers.slice();
            ns[i] = x;
            try {
              if (solve(c, ns, ops).res === rhs) hits.push(x);
            } catch (_) {}
            if (hits.length > 1) break;
          }
          return hits;
        } else {
          candidates = rhs !== 0 && other % rhs === 0 ? [other / rhs] : [];
        }
      }
      const result = [];
      for (const x of candidates) {
        if (!Number.isInteger(x) || !domSet.has(x)) continue;
        const ns = numbers.slice();
        ns[i] = x;
        try {
          if (solve(c, ns, ops).res === rhs) result.push(x);
        } catch (_) {}
      }
      return result;
    }

    const result = [];
    if (dom.length <= 250) {
      for (const x of dom) {
        const ns = numbers.slice();
        ns[i] = x;
        try {
          if (solve(c, ns, ops).res === rhs) result.push(x);
        } catch (_) {}
        if (result.length > 1) break;
      }
      return result;
    }
    result.push(numbers[i]);
    const len = dom.length;
    const idx = dom.indexOf(numbers[i]);
    const probeIndices = new Set([0, len - 1, Math.floor(len / 2)]);
    for (const d of [-2, -1, 1, 2]) {
      if (idx + d >= 0 && idx + d < len) probeIndices.add(idx + d);
    }
    const stride = Math.max(1, Math.floor(len / 220));
    for (let k = 0; k < len; k += stride) probeIndices.add(k);
    for (const p of probeIndices) {
      const x = dom[p];
      if (x === numbers[i]) continue;
      const ns = numbers.slice();
      ns[i] = x;
      try {
        if (solve(c, ns, ops).res === rhs) result.push(x);
      } catch (_) {}
      if (result.length > 1) break;
    }
    return result;
  }

  function lowerBound(arr, target) {
    let lo = 0, hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (arr[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function upperBound(arr, target) {
    let lo = 0, hi = arr.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (arr[mid] <= target) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function pickWeighted(arr, loIdx, hiIdx, difficulty, rng) {
    const count = hiIdx - loIdx;
    if (count <= 0) return undefined;
    const r = rng();
    const weighted = difficulty === "easy" ? r * r : difficulty === "hard" ? Math.sqrt(r) : r;
    const offset = Math.min(count - 1, Math.floor(weighted * count));
    return arr[loIdx + offset];
  }

  function sampleTwoOperand(c, domains, domainSets, operatorChoices, difficulty, rng) {
    const allowedOps = operatorChoices[0];
    const op = allowedOps[Math.min(allowedOps.length - 1, Math.floor(rng() * allowedOps.length))];
    const d0 = domains[0], d1 = domains[1];
    const s0 = domainSets[0], s1 = domainSets[1];
    const resLo = c.resultRule === "fixed" ? c.resultValue : c.resultRule === "range" ? c.resultMin : 0;
    const resHi = c.resultRule === "fixed"
      ? c.resultValue
      : c.resultRule === "range"
        ? c.resultMax
        : c.resultRule === "max"
          ? c.resultValue
          : Math.min(c.max, c.intermediateMax);
    if (resLo > resHi) return null;

    if (c.resultRule === "nextMultiple") {
      const step = c.resultStep || 100;
      if (op === "plus") {
        const loIdx = lowerBound(d0, c.avoidTrivial ? 1 : d0[0]);
        const hiIdx = upperBound(d0, Math.min(d0[d0.length - 1], c.max - 1));
        for (let t = 0; t < 40 && loIdx < hiIdx; t++) {
          const a = pickWeighted(d0, loIdx, hiIdx, difficulty, rng);
          const target = nextMultipleTarget(a, "plus", step);
          const b = target - a;
          if (target <= c.max && s1.has(b) && (!c.avoidTrivial || (a !== 0 && b !== 0))) {
            return { numbers: [a, b], ops: [op] };
          }
        }
        return null;
      }
      if (op === "minus") {
        const loIdx = lowerBound(d0, Math.max(d0[0], 1));
        for (let t = 0; t < 40 && loIdx < d0.length; t++) {
          const a = pickWeighted(d0, loIdx, d0.length, difficulty, rng);
          const target = nextMultipleTarget(a, "minus", step);
          const b = a - target;
          if (target >= 0 && s1.has(b) && (!c.avoidTrivial || (b !== 0 && a !== b))) {
            return { numbers: [a, b], ops: [op] };
          }
        }
        return null;
      }
      return null;
    }

    if (c.resultRule === "fixed") {
      const R = c.resultValue;
      if (c.resultStep > 1 && R % c.resultStep !== 0) return null;
      if (op === "plus") {
        const minA = Math.max(d0[0], R - d1[d1.length - 1], c.avoidTrivial ? 1 : 0);
        const maxA = Math.min(d0[d0.length - 1], R - (c.avoidTrivial ? 1 : 0));
        const loIdx = lowerBound(d0, minA), hiIdx = upperBound(d0, maxA);
        for (let t = 0; t < 24 && loIdx < hiIdx; t++) {
          const a = pickWeighted(d0, loIdx, hiIdx, difficulty, rng);
          const b = R - a;
          if (s1.has(b) && (!c.avoidTrivial || b !== 0)) return { numbers: [a, b], ops: [op] };
        }
        return null;
      }
      if (op === "minus") {
        const minA = Math.max(d0[0], R + d1[0], R + (c.avoidTrivial ? 1 : 0));
        const maxA = Math.min(d0[d0.length - 1], R + d1[d1.length - 1]);
        const loIdx = lowerBound(d0, minA), hiIdx = upperBound(d0, maxA);
        for (let t = 0; t < 24 && loIdx < hiIdx; t++) {
          const a = pickWeighted(d0, loIdx, hiIdx, difficulty, rng);
          const b = a - R;
          if (s1.has(b) && (!c.avoidTrivial || (b !== 0 && a !== b))) return { numbers: [a, b], ops: [op] };
        }
        return null;
      }
      if (op === "mal") {
        if (R === 0) {
          if (c.avoidTrivial) return null;
          if (s0.has(0) && d1.length) return { numbers: [0, pickWeighted(d1, 0, d1.length, difficulty, rng)], ops: [op] };
          if (s1.has(0) && d0.length) return { numbers: [pickWeighted(d0, 0, d0.length, difficulty, rng), 0], ops: [op] };
          return null;
        }
        const pairs = [];
        for (const a of d0) {
          if (a === 0 || (c.avoidTrivial && a <= 1)) continue;
          if (R % a !== 0) continue;
          const b = R / a;
          if (s1.has(b) && (!c.avoidTrivial || b > 1)) pairs.push([a, b]);
        }
        if (!pairs.length) return null;
        const pair = pickWeighted(pairs, 0, pairs.length, difficulty, rng);
        return { numbers: pair, ops: [op] };
      }
      const bStart = lowerBound(d1, c.avoidTrivial ? 2 : 1);
      for (let t = 0; t < 24 && bStart < d1.length; t++) {
        const b = pickWeighted(d1, bStart, d1.length, difficulty, rng);
        const a = R * b;
        if (s0.has(a) && (!c.avoidTrivial || (a !== 0 && a !== b))) return { numbers: [a, b], ops: [op] };
      }
      return null;
    }

    if (op === "plus") {
      const aStart = c.avoidTrivial ? lowerBound(d0, 1) : 0;
      const aEnd = upperBound(d0, resHi - (c.avoidTrivial ? 1 : d1[0]));
      if (aStart >= aEnd) return null;
      const a = pickWeighted(d0, aStart, aEnd, difficulty, rng);
      const bMin = Math.max(c.avoidTrivial ? 1 : 0, resLo - a);
      const bMax = resHi - a;
      const bStart = lowerBound(d1, bMin), bEnd = upperBound(d1, bMax);
      if (bStart >= bEnd) return null;
      const b = pickWeighted(d1, bStart, bEnd, difficulty, rng);
      return { numbers: [a, b], ops: [op] };
    }

    if (op === "minus") {
      const minB0 = Math.max(d1[0], c.avoidTrivial ? 1 : 0);
      const aStart = lowerBound(d0, Math.max(resLo + minB0, c.avoidTrivial ? 1 : 0));
      if (aStart >= d0.length) return null;
      const a = pickWeighted(d0, aStart, d0.length, difficulty, rng);
      const bMin = Math.max(minB0, a - resHi);
      const bMax = Math.min(d1[d1.length - 1], a - resLo, c.avoidTrivial ? a - 1 : a);
      const bStart = lowerBound(d1, bMin), bEnd = upperBound(d1, bMax);
      if (bStart >= bEnd) return null;
      const b = pickWeighted(d1, bStart, bEnd, difficulty, rng);
      return { numbers: [a, b], ops: [op] };
    }

    if (op === "mal") {
      const aStart = c.avoidTrivial ? lowerBound(d0, 2) : 0;
      if (aStart >= d0.length) return null;
      const a = pickWeighted(d0, aStart, d0.length, difficulty, rng);
      if (a === 0) {
        if (resLo > 0 || c.avoidTrivial) return null;
        const b = pickWeighted(d1, 0, d1.length, difficulty, rng);
        return { numbers: [0, b], ops: [op] };
      }
      const bMin = Math.max(c.avoidTrivial ? 2 : 0, Math.ceil(resLo / a));
      const bMax = Math.floor(resHi / a);
      const bStart = lowerBound(d1, bMin), bEnd = upperBound(d1, bMax);
      if (bStart >= bEnd) return null;
      const b = pickWeighted(d1, bStart, bEnd, difficulty, rng);
      return { numbers: [a, b], ops: [op] };
    }

    const bStart = lowerBound(d1, c.avoidTrivial ? 2 : 1);
    if (bStart >= d1.length) return null;
    for (let t = 0; t < 20; t++) {
      const b = pickWeighted(d1, bStart, d1.length, difficulty, rng);
      const qMin = Math.max(resLo, Math.ceil(d0[0] / b), c.avoidTrivial ? 2 : 0);
      const qMax = Math.min(resHi, Math.floor(d0[d0.length - 1] / b));
      if (qMin > qMax) continue;
      if (d0.length <= 400) {
        const validAs = [];
        for (const a of d0) {
          if (a % b !== 0) continue;
          const q = a / b;
          if (q < qMin || q > qMax) continue;
          if (c.resultStep > 1 && q % c.resultStep !== 0) continue;
          validAs.push(a);
        }
        if (validAs.length) {
          const a = pickWeighted(validAs, 0, validAs.length, difficulty, rng);
          return { numbers: [a, b], ops: [op] };
        }
      } else {
        const r = rng();
        const weighted = difficulty === "easy" ? r * r : difficulty === "hard" ? Math.sqrt(r) : r;
        let q = qMin + Math.min(qMax - qMin, Math.floor(weighted * (qMax - qMin + 1)));
        if (c.resultStep > 1) {
          q = Math.floor(q / c.resultStep) * c.resultStep;
          if (q < qMin) q += c.resultStep;
        }
        if (q >= qMin && q <= qMax) {
          const a = q * b;
          if (s0.has(a)) return { numbers: [a, b], ops: [op] };
        }
      }
    }
    return null;
  }

  function formatTaskFromPair(numbers, ops, gap, solved, answer) {
    const parts = [];
    numbers.forEach((n, i) => {
      if (i)
        parts.push({
          kind: "operator",
          text: gap === "o:" + (i - 1) ? "□" : symbols[ops[i - 1]],
        });
      parts.push({
        kind: "number",
        text: gap === "n:" + i ? "□" : String(n),
      });
    });
    parts.push(
      { kind: "operator", text: "=" },
      { kind: "number", text: gap === "result" ? "□" : String(solved.res) },
    );
    const expression = parts.map((p) => p.text).join(" "),
      isOperator = gap.startsWith("o:");
    return {
      op: "builder",
      fmt: isOperator ? "operator" : "standard",
      missing: 2,
      a: numbers[0],
      b: numbers[1],
      sym: symbols[ops[0]],
      numbers,
      ops,
      intermediates: solved.intermediates,
      steps: solved.steps,
      rhs: solved.res,
      res: isOperator ? solved.res : answer,
      correctOp: isOperator ? symbols[answer] : undefined,
      gap,
      parts,
      expression,
      solutionLines: [
        expression.replace(
          "□",
          isOperator ? symbols[answer] : String(answer),
        ),
        ...solved.steps.slice(1, -1).map((step) => step + " = " + solved.res),
      ],
      key: "builder|" + expression,
    };
  }

  function generate(c, { rng = Math.random, effectiveDifficulty } = {}) {
    const errors = validate(c);
    if (errors.length) throw Error(errors[0].message);
    if (c.lengthMode === "mixed") {
      const lengths = [];
      for (let length = 2; length <= c.numbers.length; length++)
        if (
          c.resultQuery ||
          c.format === "wahrfalsch" ||
          c.format === "compare" ||
          c.numbers.slice(0, length).some((n) => n.query) ||
          c.operators.slice(0, length - 1).some((o) => o.query)
        )
          lengths.push(length);
      if (!lengths.length)
        throw Error(
          "Bitte eine Lücke in der kürzesten erlaubten Kette markieren.",
        );
      const length =
          lengths[
            Math.min(lengths.length - 1, Math.floor(rng() * lengths.length))
          ],
        short = clone(c);
      short.lengthMode = "fixed";
      short.numbers = short.numbers.slice(0, length);
      short.operators = short.operators.slice(0, length - 1);
      return generate(short, { rng, effectiveDifficulty });
    }
    if (["wahrfalsch", "compare"].includes(c.format)) {
      const base = clone(c);
      base.format = "gap";
      base.resultQuery = true;
      base.numbers.forEach((n) => (n.query = false));
      base.operators.forEach((o) => (o.query = false));
      const left = generate(base, { rng, effectiveDifficulty }),
        leftTxt = C.text(left.numbers, left.ops);
      if (c.format === "compare") {
        const right = generate(base, { rng, effectiveDifficulty }),
          rightTxt = C.text(right.numbers, right.ops),
          correct =
            left.rhs === right.rhs ? "=" : left.rhs > right.rhs ? ">" : "<";
        return {
          ...left,
          fmt: "compare",
          leftTxt,
          rightTxt,
          leftVal: left.rhs,
          rightVal: right.rhs,
          correct,
          expression: leftTxt + " □ " + rightTxt,
          key: "builder-compare|" + leftTxt + "|" + rightTxt,
          solutionLines: [
            leftTxt + " = " + left.rhs,
            rightTxt + " = " + right.rhs,
          ],
        };
      }
      const isTrue = rng() < 0.5,
        shownRes = isTrue
          ? left.rhs
          : left.rhs < c.max
            ? left.rhs + 1
            : Math.max(0, left.rhs - 1);
      return {
        ...left,
        fmt: "wahrfalsch",
        isTrue,
        shownRes,
        expression: leftTxt + " = " + shownRes,
        key: "builder-truefalse|" + leftTxt + "|" + shownRes,
        solutionLines: [leftTxt + " = " + left.rhs],
      };
    }
    const domains = c.numbers.map((n) => domain(n, c));
    if (domains.some((a) => !a.length))
      throw Error(
        "Ein Zahlenkästchen enthält keine erlaubten Werte. Bitte den Bereich, die Schrittweite oder die Reihen ändern.",
      );
    const domainSets = domains.map((d) => new Set(d));
    const rawDifficulty = effectiveDifficulty || c.difficulty;
    const difficulty = ["noCarry", "noBorrow"].includes(rawDifficulty)
      ? "easy"
      : ["carry", "borrow"].includes(rawDifficulty)
        ? "hard"
        : rawDifficulty;
    const pick = (a) => {
      const r = rng(),
        weighted =
          typeof a[0] === "number"
            ? difficulty === "easy"
              ? r * r
              : difficulty === "hard"
                ? Math.sqrt(r)
                : r
            : r;
      return a[Math.min(a.length - 1, Math.floor(weighted * a.length))];
    };
    const gaps = [];
    if (c.resultQuery) gaps.push("result");
    c.numbers.forEach((n, i) => {
      if (n.query) gaps.push("n:" + i);
    });
    c.operators.forEach((o, i) => {
      if (o.query) gaps.push("o:" + i);
    });
    const allOps = [...new Set(c.operators.flatMap((o) => o.allowed))],
      hasHigh = allOps.some((o) => o === "mal" || o === "geteilt"),
      hasLow = allOps.some((o) => o === "plus" || o === "minus");
    const choicesFor = (pattern) =>
      c.operators.map((o, i) =>
        pattern === "free" || !hasHigh || !hasLow
          ? o.allowed
          : o.allowed.filter((op) =>
              (pattern === "terms" ? i % 2 === 0 : i === 0)
                ? ["mal", "geteilt"].includes(op)
                : ["plus", "minus"].includes(op),
            ),
      );
    const possiblePatterns = ["free", "terms", "startHigh"].filter((p) =>
      choicesFor(p).every((a) => a.length),
    );
    const pattern =
        c.pattern === "mixed" ? pick(possiblePatterns) : c.pattern || "free",
      operatorChoices = choicesFor(pattern);
    if (operatorChoices.some((a) => !a.length))
      throw Error(
        "Der Kettenaufbau passt nicht zu den Zeichenkästchen. Bitte „Frei mischen“ wählen oder die Zeichen anpassen.",
      );
    const gap = pick(gaps),
      tablePool = [];
    if (c.table) {
      const limit =
        c.profile === "table9" ? 9 : c.profile === "table" ? 10 : MAX_LIMIT;
      for (const row of c.rows)
        for (
          let f = 1;
          f <= Math.min(limit, Math.floor(c.intermediateMax / row));
          f++
        ) {
          if (c.profile === "tens" && f % 10 !== 0) continue;
          const square = row === f;
          if (c.square === "only" && !square) continue;
          for (const op of c.operators[0].allowed) {
            const ns = op === "mal" ? [row, f] : [row * f, row];
            if (domainSets.every((s, i) => s.has(ns[i])))
              tablePool.push({ numbers: ns, ops: [op], row, square });
            if (
              op === "mal" &&
              row !== f &&
              domainSets[0].has(f) &&
              domainSets[1].has(row)
            )
              tablePool.push({ numbers: [f, row], ops: [op], row, square });
          }
        }
      if (!tablePool.length)
        throw Error(
          "Reihen, Zahlenkästchen, Profil und Grenzen passen nicht zusammen. Bitte Bereiche erweitern oder Grenzen erhöhen.",
        );
      if (c.requireAllRows !== false && c.rows.some((row) => !tablePool.some((p) => p.row === row)))
        throw Error(
          "Nicht jede gewählte Reihe passt zu Zahlenkästchen und Grenzen. Bitte die betroffenen Bereiche erweitern.",
        );
    }
    let lastReason = "";
    const isTwoOpConstructive = !c.table && c.numbers.length === 2;
    for (let attempt = 0; attempt < 1400; attempt++) {
      let numbers, ops, solved, relation;
      try {
        if (c.table) {
          let pool = tablePool;
          if (c.square === "mix") {
            const square = !!(rng() < 0.3);
            const filtered = pool.filter((p) => p.square === square);
            if (filtered.length) pool = filtered;
          }
          if (difficulty === "easy" || difficulty === "hard") {
            pool = pool
              .slice()
              .sort(
                (a, b) =>
                  a.numbers[0] * a.numbers[1] - b.numbers[0] * b.numbers[1],
              );
            const r = rng(),
              index = Math.min(
                pool.length - 1,
                Math.floor(
                  (difficulty === "easy" ? r * r : Math.sqrt(r)) * pool.length,
                ),
              );
            relation = pool[index];
          } else relation = pick(pool);
          numbers = relation.numbers;
          ops = relation.ops;
        } else if (isTwoOpConstructive) {
          const picked = sampleTwoOperand(c, domains, domainSets, operatorChoices, difficulty, rng);
          if (!picked) {
            lastReason = "Keine passende Zahlenkombination im Bereich.";
            continue;
          }
          numbers = picked.numbers;
          ops = picked.ops;
        } else {
          const candidate = C.generate({
            max: c.intermediateMax,
            count: c.numbers.length,
            ops: [...new Set(c.operators.flatMap((o) => o.allowed))],
            rng,
          });
          ops = operatorChoices.map((allowed, i) =>
            allowed.includes(candidate.ops[i])
              ? candidate.ops[i]
              : pick(allowed),
          );
          numbers = c.numbers.map((n, i) =>
            domainSets[i].has(candidate.numbers[i])
              ? candidate.numbers[i]
              : pick(domains[i]),
          );
          if (attempt % 2) numbers = domains.map(pick);
        }
        solved = solve(c, numbers, ops);
        if (
          relation &&
          gap.startsWith("n:") &&
          numbers[Number(gap.slice(2))] === relation.row &&
          solved.res !== relation.row &&
          numbers[1 - Number(gap.slice(2))] !== relation.row
        )
          continue;
        const answers = candidatesForGap(c, numbers, ops, gap, domains, domainSets);
        if (answers.length !== 1) {
          lastReason = "Die markierte Lücke ist nicht eindeutig lösbar.";
          continue;
        }
        return formatTaskFromPair(numbers, ops, gap, solved, answers[0]);
      } catch (e) {
        lastReason = e.message;
      }
    }
    throw Error(
      (lastReason.includes("eindeutig") ? lastReason + " " : "") +
        "Mit diesen Vorgaben wurde keine gültige Aufgabe gefunden. Bitte Zahlenbereiche erweitern, Lückenwahl ändern oder eine höhere Grenze wählen. Deine Vorgaben wurden nicht verändert.",
    );
  }

  function generateAnalogyPack(c, { rng = Math.random, effectiveDifficulty } = {}) {
    const errors = validate(c);
    if (errors.length) throw Error(errors[0].message);
    if (c.numbers.length !== 2 || (c.format || "gap") !== "gap") {
      return [
        generate(c, { rng, effectiveDifficulty }),
        generate(c, { rng, effectiveDifficulty }),
        generate(c, { rng, effectiveDifficulty }),
      ];
    }
    const domains = c.numbers.map((n) => domain(n, c));
    if (domains.some((a) => !a.length))
      throw Error("Ein Zahlenkästchen enthält keine erlaubten Werte.");
    const domainSets = domains.map((d) => new Set(d));
    const gaps = [];
    if (c.resultQuery) gaps.push("result");
    c.numbers.forEach((n, i) => {
      if (n.query) gaps.push("n:" + i);
    });
    c.operators.forEach((o, i) => {
      if (o.query) gaps.push("o:" + i);
    });
    const allowedOps = c.operators[0].allowed;
    const int = (lo, hi) => lo + Math.min(hi - lo, Math.floor(rng() * (hi - lo + 1)));
    const rowChoices = (c.rows || [2, 3, 4, 5, 6, 7, 8, 9]).filter((r) => r >= 2 && r <= 10);

    for (let attempt = 0; attempt < 90; attempt++) {
      const op = allowedOps[Math.min(allowedOps.length - 1, Math.floor(rng() * allowedOps.length))];
      const gap = gaps[Math.min(gaps.length - 1, Math.floor(rng() * gaps.length))];
      let pairs = null;
      if (op === "plus") {
        const a = int(2, 9), b = int(2, 9);
        if (c.max >= 1000) pairs = [[a, b], [a * 10, b * 10], [a * 100, b * 100]];
        else if (c.max >= 100) pairs = [[a, b], [a + 10, b], [a + 20, b]];
        else pairs = [[a, b], [a + 1, b], [a + 2, b]];
      } else if (op === "minus") {
        const b = int(2, 8), a = int(b + 2, 18);
        if (c.max >= 1000) pairs = [[a, b], [a * 10, b * 10], [a * 100, b * 100]];
        else if (c.max >= 100) pairs = [[a, b], [a + 10, b], [a + 20, b]];
        else pairs = [[a, b], [a + 1, b], [a + 2, b]];
      } else if (op === "mal") {
        const a = c.table && rowChoices.length ? rowChoices[int(0, rowChoices.length - 1)] : int(2, 9);
        const b = int(2, 9);
        if (c.max >= 10000) pairs = [[a, b], [a * 10, b], [a * 10, b * 10]];
        else if (c.max >= 1000) pairs = [[a, b], [a * 10, b], [a * 100, b]];
        else if (c.max >= 100) pairs = [[a, b], [a * 10, b], [a, Math.min(9, b + 1)]];
        else pairs = [[a, Math.max(2, b - 1)], [a, b], [a, b + 1]];
      } else {
        const b = c.table && rowChoices.length ? rowChoices[int(0, rowChoices.length - 1)] : int(2, 9);
        const q = int(2, 9), a = b * q;
        if (c.max >= 10000) pairs = [[a, b], [a * 10, b], [a * 100, b]];
        else if (c.max >= 1000) pairs = [[a, b], [a * 10, b], [a * 10, b * 10]];
        else pairs = [[a, b], [a + b, b], [a + 2 * b, b]];
      }
      try {
        const tasks = [];
        for (let idx = 0; idx < 3; idx++) {
          const ns = pairs[idx];
          if (!domainSets[0].has(ns[0]) || !domainSets[1].has(ns[1])) {
            throw Error("Außerhalb Bereich");
          }
          const solved = solve(c, ns, [op]);
          const answers = candidatesForGap(c, ns, [op], gap, domains, domainSets);
          if (answers.length !== 1) throw Error("Mehrdeutig");
          const task = formatTaskFromPair(ns, [op], gap, solved, answers[0]);
          task.packLabel = `Päckchen ${idx + 1}/3`;
          task.solutionLines.push(`Analogie-Päckchen (${idx + 1} von 3)`);
          tasks.push(task);
        }
        return tasks;
      } catch (_) {}
    }

    return [
      generate(c, { rng, effectiveDifficulty }),
      generate(c, { rng, effectiveDifficulty }),
      generate(c, { rng, effectiveDifficulty }),
    ];
  }

  function analyzeWeaknesses(pool) {
    if (!Array.isArray(pool) || !pool.length) return null;
    const opWeights = { plus: 0, minus: 0, mal: 0, geteilt: 0, chain: 0 };
    const rowWeights = new Map();
    const placeWeights = { ones: 0, tens: 0, hundreds: 0, multi: 0, withCarry: 0 };
    let maxVal = 0;
    let validEntries = 0;

    for (const entry of pool) {
      if (!entry || typeof entry !== "object") continue;
      const w = Math.max(1, Number(entry.wrongCount) || 1);
      const nums = Array.isArray(entry.numbers)
        ? entry.numbers.filter((x) => Number.isFinite(x))
        : [entry.a, entry.b, entry.res, entry.rhs].filter((x) => Number.isFinite(x));
      nums.forEach((n) => {
        if (n > maxVal) maxVal = n;
      });
      const ops = Array.isArray(entry.ops) && entry.ops.length
        ? entry.ops
        : entry.op && symbols[entry.op]
          ? [entry.op]
          : entry.sym === "+"
            ? ["plus"]
            : entry.sym === "−" || entry.sym === "-"
              ? ["minus"]
              : entry.sym === "×" || entry.sym === "*"
                ? ["mal"]
                : entry.sym === "÷" || entry.sym === "/"
                  ? ["geteilt"]
                  : entry.op === "double"
                    ? ["mal"]
                    : entry.op === "half"
                      ? ["geteilt"]
                      : null;
      if (!ops || !ops.length) continue;
      validEntries++;
      if (ops.length > 1 || entry.op === "chain") {
        opWeights.chain += w;
      } else {
        const op = ops[0];
        if (opWeights[op] !== undefined) opWeights[op] += w;
        if ((op === "mal" || op === "geteilt") && Number.isFinite(entry.a) && Number.isFinite(entry.b)) {
          for (const candidate of op === "mal" ? [entry.a, entry.b] : [entry.b]) {
            if (Number.isInteger(candidate) && candidate >= 2 && candidate <= 10) {
              rowWeights.set(candidate, (rowWeights.get(candidate) || 0) + w);
            }
          }
        }
        if ((op === "plus" || op === "minus") && Number.isFinite(entry.a) && Number.isFinite(entry.b)) {
          const p = placeCrossings(entry.a, entry.b, op);
          if (p.ones || p.tens || p.hundreds) placeWeights.withCarry += w;
          if (p.ones) placeWeights.ones += w;
          if (p.tens) placeWeights.tens += w;
          if (p.hundreds) placeWeights.hundreds += w;
          if (p.count >= 2) placeWeights.multi += w;
        }
      }
    }

    if (!validEntries) return null;
    const maxTier = maxVal <= 20 ? 20 : maxVal <= 100 ? 100 : maxVal <= 1000 ? 1000 : 10000;
    const mulTotal = opWeights.mal + opWeights.geteilt;
    const addSubTotal = opWeights.plus + opWeights.minus;

    let mode = "mix";
    let config;
    let summary = "";
    let rowTrain = "mixed";
    let mulProfile = maxTier <= 100 ? "table" : "free";
    let difficulty = "standard";

    if (opWeights.chain >= mulTotal && opWeights.chain >= addSubTotal && opWeights.chain > 0) {
      mode = "chain";
      const chainMax = Math.max(100, maxTier);
      config = fromLegacy("chain", { maxWert: String(chainMax), chainLength: "4", chainOps: "plus,minus,mal,geteilt" }, "3");
      config.avoidTrivial = true;
      config.numbers.forEach((n, i) => {
        n.min = 2;
        n.max = i === 0 ? Math.min(100, chainMax) : 25;
        n.allowZero = false;
      });
      summary = `Fokus aus Fehlerpool: Rechenketten (bis ${chainMax})`;
    } else if (mulTotal >= addSubTotal) {
      if (opWeights.mal > opWeights.geteilt * 2) mode = "mal";
      else if (opWeights.geteilt > opWeights.mal * 2) mode = "geteilt";
      else mode = "mixMD";

      const topRows = [...rowWeights.entries()]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, 3)
        .map(([r]) => r)
        .sort((a, b) => a - b);

      if (maxTier <= 100 && topRows.length) {
        rowTrain = JSON.stringify(topRows);
        mulProfile = topRows.includes(10) ? "table" : "table9";
        config = fromLegacy(mode, { maxWert: String(maxTier), rowTrain, mulProfile }, "3");
        config.avoidTrivial = true;
        summary = `Fokus aus Fehlerpool: ${topRows.map((r) => r + "er").join(", ")}-Reihe (${mode === "mal" ? "Mal" : mode === "geteilt" ? "Geteilt" : "Mal & Geteilt"})`;
      } else {
        const effMax = Math.max(100, maxTier);
        mulProfile = "free";
        config = fromLegacy(mode, { maxWert: String(effMax), mulProfile: "free" }, "4");
        config.table = false;
        config.avoidTrivial = true;
        if (mode === "geteilt") {
          config.numbers[0] = makeRangeSlot("n0", 20, Math.min(9000, effMax), { step: 10, allowZero: false });
        } else {
          config.numbers[0] = makeRangeSlot("n0", 11, effMax >= 1000 ? 99 : 20, { allowZero: false });
        }
        config.numbers[1] = makeRangeSlot("n1", 2, 9, { allowZero: false });
        summary = `Fokus aus Fehlerpool: ${mode === "mal" ? "Mal" : mode === "geteilt" ? "Geteilt" : "Mal & Geteilt"} bis ${effMax}`;
      }
    } else {
      if (opWeights.plus > opWeights.minus * 2) mode = "plus";
      else if (opWeights.minus > opWeights.plus * 2) mode = "minus";
      else mode = "mix";

      let carry = "any";
      let carryPlace = "any";
      if (placeWeights.withCarry >= Math.max(1, addSubTotal * 0.35)) {
        carry = "with";
        if (placeWeights.multi >= placeWeights.withCarry * 0.4) carryPlace = "multi";
        else if (placeWeights.hundreds >= placeWeights.ones && placeWeights.hundreds >= placeWeights.tens && maxTier >= 1000) carryPlace = "hundreds";
        else if (placeWeights.tens >= placeWeights.ones && maxTier >= 100) carryPlace = "tens";
        else carryPlace = "ones";
        if (mode === "plus") difficulty = "carry";
        else if (mode === "minus") difficulty = "borrow";
      }

      config = fromLegacy(mode, { maxWert: String(maxTier), difficulty }, maxTier >= 1000 ? "4" : "3");
      config.carry = carry;
      if (carryPlace !== "any") config.carryPlace = carryPlace;
      config.avoidTrivial = true;
      const hi0 = maxTier === 20 ? 19 : maxTier === 100 ? 99 : maxTier === 1000 ? 899 : 8999;
      const lo0 = maxTier === 20 ? 1 : maxTier === 100 ? 10 : 100;
      const hi1 = maxTier === 20 ? 9 : maxTier === 100 ? 50 : maxTier === 1000 ? 499 : 4999;
      const lo1 = maxTier >= 1000 ? 10 : 1;
      config.numbers[0] = makeRangeSlot("n0", lo0, hi0, { allowZero: false });
      config.numbers[1] = makeRangeSlot("n1", lo1, hi1, { allowZero: false });
      const modeName = mode === "plus" ? "Plus" : mode === "minus" ? "Minus" : "Plus & Minus";
      const carryNote = carry === "with" ? " mit Übergang" : "";
      summary = `Fokus aus Fehlerpool: ${modeName} bis ${maxTier}${carryNote}`;
    }

    return {
      summary,
      mode,
      maxWert: String(config.max),
      rowTrain,
      mulProfile,
      difficulty,
      taskFormat: "positions",
      config,
    };
  }

  function label(c) {
    const ops = [...new Set(c.operators.flatMap((o) => o.allowed))];
    return ops.length === 1
      ? {
          plus: "Nur Plus",
          minus: "Nur Minus",
          mal: "Nur Mal",
          geteilt: "Nur Geteilt",
        }[ops[0]]
      : ops.every((o) => ["plus", "minus"].includes(o))
        ? "Plus & Minus"
        : ops.every((o) => ["mal", "geteilt"].includes(o))
          ? "Mal & Geteilt"
          : "Gemischt";
  }

  function makeRangeSlot(id, min, max, opts = {}) {
    return {
      id,
      kind: "range",
      min,
      max,
      allowZero: opts.allowZero !== undefined ? opts.allowZero : min === 0,
      ...(opts.allowOne !== undefined ? { allowOne: opts.allowOne } : {}),
      ...(opts.step && opts.step > 1 ? { step: opts.step } : {}),
      ...(opts.parity && opts.parity !== "any" ? { parity: opts.parity } : {}),
      query: !!opts.query,
    };
  }

  const TEMPLATES = [
    // --- Klasse 3 (12 Vorlagen) ---
    {
      id: "k3-hze-plusminus",
      grade: "3",
      family: "sum",
      mode: "mix",
      title: "HZE Plus & Minus",
      subtitle: "100–900 (10er) ± 10–500 (10er) bis 1000",
      max: 1000,
      avoidTrivial: true,
      numbers: [
        { min: 100, max: 900, step: 10, allowZero: false },
        { min: 10, max: 500, step: 10, allowZero: false },
      ],
      operators: [["plus", "minus"]],
    },
    {
      id: "k3-uebertrag-1000",
      grade: "3",
      family: "sum",
      mode: "mix",
      title: "Mit Übergang bis 1000",
      subtitle: "100–899 ± 10–499, immer mit Übergang",
      max: 1000,
      carry: "with",
      avoidTrivial: true,
      numbers: [
        { min: 100, max: 899, allowZero: false },
        { min: 10, max: 499, allowZero: false },
      ],
      operators: [["plus", "minus"]],
    },
    {
      id: "k3-naechster-hunderter",
      grade: "3",
      family: "sum",
      mode: "plus",
      title: "Bis zum nächsten Hunderter",
      subtitle: "z. B. 347 + □ = 400 (bis 1000)",
      max: 1000,
      avoidTrivial: true,
      resultQuery: false,
      resultRule: "nextMultiple",
      resultStep: 100,
      numbers: [
        { min: 101, max: 899, allowZero: false },
        { min: 1, max: 99, allowZero: false, query: true },
      ],
      operators: [["plus"]],
    },
    {
      id: "k3-ergaenzen-1000",
      grade: "3",
      family: "sum",
      mode: "plus",
      title: "Ergänzen bis 1000",
      subtitle: "10–990 (10er) + □ = 1000",
      max: 1000,
      avoidTrivial: true,
      resultQuery: false,
      resultRule: "fixed",
      resultValue: 1000,
      numbers: [
        { min: 10, max: 990, step: 10, allowZero: false },
        { min: 10, max: 990, step: 10, allowZero: false, query: true },
      ],
      operators: [["plus"]],
    },
    {
      id: "k3-analogie-plusminus",
      grade: "3",
      family: "sum",
      mode: "mix",
      title: "Analogie-Päckchen ±",
      subtitle: "3er-Päckchen: z. B. 4+8 → 40+80 → 400+800",
      max: 1000,
      analogyPack: true,
      avoidTrivial: true,
      numbers: [
        { min: 1, max: 900, allowZero: false },
        { min: 1, max: 500, allowZero: false },
      ],
      operators: [["plus", "minus"]],
    },
    {
      id: "k3-drei-zahlen-1000",
      grade: "3",
      family: "sum",
      mode: "mix",
      title: "3 Zahlen bis 1000",
      subtitle: "Drei Zehnerzahlen mit +/− bis 1000",
      max: 1000,
      operandCount: "3",
      avoidTrivial: true,
      numbers: [
        { min: 100, max: 800, step: 10, allowZero: false },
        { min: 10, max: 300, step: 10, allowZero: false },
        { min: 10, max: 300, step: 10, allowZero: false },
      ],
      operators: [["plus", "minus"], ["plus", "minus"]],
    },
    {
      id: "k3-zehner-mal",
      grade: "3",
      family: "product",
      mode: "mal",
      title: "Zehner-Einmaleins ×",
      subtitle: "10–90 (10er) × 2–9 bis 1000",
      max: 1000,
      table: false,
      avoidTrivial: true,
      numbers: [
        { min: 10, max: 90, step: 10, allowZero: false },
        { min: 2, max: 9, allowZero: false },
      ],
      operators: [["mal"]],
    },
    {
      id: "k3-zehner-div",
      grade: "3",
      family: "product",
      mode: "geteilt",
      title: "Zehner-Division ÷",
      subtitle: "20–900 (10er) ÷ 2–9 ohne Rest",
      max: 1000,
      table: false,
      avoidTrivial: true,
      numbers: [
        { min: 20, max: 900, step: 10, allowZero: false },
        { min: 2, max: 9, allowZero: false },
      ],
      operators: [["geteilt"]],
    },
    {
      id: "k3-halbschriftlich-mal",
      grade: "3",
      family: "product",
      mode: "mal",
      title: "Halbschriftlich Mal",
      subtitle: "11–99 × 2–9 bis 1000",
      max: 1000,
      table: false,
      avoidTrivial: true,
      numbers: [
        { min: 11, max: 99, allowZero: false },
        { min: 2, max: 9, allowZero: false },
      ],
      operators: [["mal"]],
    },
    {
      id: "k3-einmaleins-luecke",
      grade: "3",
      family: "product",
      mode: "mixMD",
      title: "1×1 Lücken-Mix",
      subtitle: "Reihen 2–9, Zahl oder Ergebnis fehlt",
      max: 100,
      table: true,
      rows: [2, 3, 4, 5, 6, 7, 8, 9],
      rowTrain: "[2,3,4,5,6,7,8,9]",
      mulProfile: "table",
      resultQuery: true,
      avoidTrivial: true,
      numbers: [
        { min: 1, max: 10, allowZero: false, query: true },
        { min: 1, max: 10, allowZero: false, query: true },
      ],
      operators: [["mal", "geteilt"]],
    },
    {
      id: "k3-punkt-vor-strich",
      grade: "3",
      family: "chain",
      mode: "chain",
      title: "Punkt vor Strich",
      subtitle: "4 Zahlen: ×/÷ zuerst, dann +/−",
      max: 100,
      chainLength: "4",
      chainOps: "plus,minus,mal,geteilt",
      pattern: "terms",
      avoidTrivial: true,
      numbers: [
        { min: 2, max: 20, allowZero: false },
        { min: 2, max: 15, allowZero: false },
        { min: 2, max: 20, allowZero: false },
        { min: 2, max: 15, allowZero: false },
      ],
      operators: [
        ["mal", "geteilt"],
        ["plus", "minus"],
        ["mal", "geteilt"],
      ],
    },
    {
      id: "k3-quadrat-12",
      grade: "3",
      family: "square",
      mode: "squareMal",
      title: "Quadratzahlen bis 12×12",
      subtitle: "Quadratzahlen 1×1 bis 12×12",
      max: 144,
      table: true,
      square: "only",
      rows: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
      rowTrain: "squares",
      mulProfile: "free",
      numbers: [
        { min: 1, max: 144, allowZero: false },
        { min: 1, max: 144, allowZero: false },
      ],
      operators: [["mal"]],
    },

    // --- Klasse 4 (12 Vorlagen) ---
    {
      id: "k4-zehntausend-hunderter",
      grade: "4",
      family: "sum",
      mode: "mix",
      title: "Hunderter bis 10.000",
      subtitle: "100–9000 (100er) ± 100–5000 (100er)",
      max: 10000,
      avoidTrivial: true,
      numbers: [
        { min: 100, max: 9000, step: 100, allowZero: false },
        { min: 100, max: 5000, step: 100, allowZero: false },
      ],
      operators: [["plus", "minus"]],
    },
    {
      id: "k4-tausend-uebertrag",
      grade: "4",
      family: "sum",
      mode: "mix",
      title: "Bis 10.000 mit Übergang",
      subtitle: "100–8999 ± 100–4999 mit Übergang",
      max: 10000,
      carry: "with",
      avoidTrivial: true,
      numbers: [
        { min: 100, max: 8999, allowZero: false },
        { min: 100, max: 4999, allowZero: false },
      ],
      operators: [["plus", "minus"]],
    },
    {
      id: "k4-naechster-tausender",
      grade: "4",
      family: "sum",
      mode: "plus",
      title: "Bis zum nächsten Tausender",
      subtitle: "z. B. 2350 + □ = 3000 (10er bis 10.000)",
      max: 10000,
      avoidTrivial: true,
      resultQuery: false,
      resultRule: "nextMultiple",
      resultStep: 1000,
      numbers: [
        { min: 1010, max: 8990, step: 10, allowZero: false },
        { min: 10, max: 990, step: 10, allowZero: false, query: true },
      ],
      operators: [["plus"]],
    },
    {
      id: "k4-ergaenzen-10000",
      grade: "4",
      family: "sum",
      mode: "plus",
      title: "Ergänzen bis 10.000",
      subtitle: "100–9900 (100er) + □ = 10.000",
      max: 10000,
      avoidTrivial: true,
      resultQuery: false,
      resultRule: "fixed",
      resultValue: 10000,
      numbers: [
        { min: 100, max: 9900, step: 100, allowZero: false },
        { min: 100, max: 9900, step: 100, allowZero: false, query: true },
      ],
      operators: [["plus"]],
    },
    {
      id: "k4-grosses-1x1",
      grade: "4",
      family: "product",
      mode: "mal",
      title: "Großes 1×1 (11–20)",
      subtitle: "11–20 × 2–9 bis 200",
      max: 200,
      table: false,
      avoidTrivial: true,
      numbers: [
        { min: 11, max: 20, allowZero: false },
        { min: 2, max: 9, allowZero: false },
      ],
      operators: [["mal"]],
    },
    {
      id: "k4-zehner-mal-zehner",
      grade: "4",
      family: "product",
      mode: "mal",
      title: "Zehner × Zehner",
      subtitle: "10–90 (10er) × 10–90 (10er) bis 10.000",
      max: 10000,
      table: false,
      avoidTrivial: true,
      numbers: [
        { min: 10, max: 90, step: 10, allowZero: false },
        { min: 10, max: 90, step: 10, allowZero: false },
      ],
      operators: [["mal"]],
    },
    {
      id: "k4-analogie-maldiv",
      grade: "4",
      family: "product",
      mode: "mixMD",
      title: "Analogie-Päckchen ×/÷",
      subtitle: "3er-Päckchen: z. B. 6×7 → 60×7 → 60×70",
      max: 10000,
      table: false,
      analogyPack: true,
      avoidTrivial: true,
      numbers: [
        { min: 2, max: 9000, allowZero: false },
        { min: 2, max: 90, allowZero: false },
      ],
      operators: [["mal", "geteilt"]],
    },
    {
      id: "k4-dreistellig-mal",
      grade: "4",
      family: "product",
      mode: "mal",
      title: "Dreistellig × Einer",
      subtitle: "100–999 × 2–9 bis 10.000",
      max: 10000,
      table: false,
      avoidTrivial: true,
      numbers: [
        { min: 100, max: 999, allowZero: false },
        { min: 2, max: 9, allowZero: false },
      ],
      operators: [["mal"]],
    },
    {
      id: "k4-grosse-division",
      grade: "4",
      family: "product",
      mode: "geteilt",
      title: "Große Division bis 10.000",
      subtitle: "100–9000 (10er) ÷ 2–9 ohne Rest",
      max: 10000,
      table: false,
      avoidTrivial: true,
      numbers: [
        { min: 100, max: 9000, step: 10, allowZero: false },
        { min: 2, max: 9, allowZero: false },
      ],
      operators: [["geteilt"]],
    },
    {
      id: "k4-kette-profi",
      grade: "4",
      family: "chain",
      mode: "chain",
      title: "Rechenkette Profi (5)",
      subtitle: "5 Zahlen mit + − × ÷ bis 1000",
      max: 1000,
      chainLength: "5",
      chainOps: "plus,minus,mal,geteilt",
      pattern: "mixed",
      avoidTrivial: true,
      numbers: [
        { min: 2, max: 100, allowZero: false },
        { min: 2, max: 25, allowZero: false },
        { min: 2, max: 25, allowZero: false },
        { min: 2, max: 25, allowZero: false },
        { min: 2, max: 25, allowZero: false },
      ],
      operators: [
        ["plus", "minus", "mal", "geteilt"],
        ["plus", "minus", "mal", "geteilt"],
        ["plus", "minus", "mal", "geteilt"],
        ["plus", "minus", "mal", "geteilt"],
      ],
    },
    {
      id: "k4-kette-luecke",
      grade: "4",
      family: "chain",
      mode: "chain",
      title: "Ketten-Lücken-Mix",
      subtitle: "3 Zahlen bis 500, Lücken gemischt",
      max: 500,
      chainLength: "3",
      chainOps: "plus,minus,mal,geteilt",
      pattern: "free",
      resultQuery: true,
      avoidTrivial: true,
      numbers: [
        { min: 2, max: 50, allowZero: false, query: true },
        { min: 2, max: 50, allowZero: false, query: true },
        { min: 2, max: 50, allowZero: false, query: true },
      ],
      operators: [
        ["plus", "minus", "mal", "geteilt"],
        ["plus", "minus", "mal", "geteilt"],
      ],
    },
    {
      id: "k4-quadrat-20",
      grade: "4",
      family: "square",
      mode: "squareMal",
      title: "Quadratzahlen bis 20×20",
      subtitle: "Quadratzahlen von 1×1 bis 20×20",
      max: 400,
      table: true,
      square: "only",
      rows: Array.from({ length: 20 }, (_, i) => i + 1),
      rowTrain: "squares",
      mulProfile: "free",
      numbers: [
        { min: 1, max: 400, allowZero: false },
        { min: 1, max: 400, allowZero: false },
      ],
      operators: [["mal"]],
    },

    // --- Klasse 1 (3 Vorlagen) ---
    {
      id: "k1-verliebte-10",
      grade: "1",
      family: "sum",
      mode: "plus",
      title: "Verliebte Zahlen (10)",
      subtitle: "0–10 + □ = 10",
      max: 10,
      resultQuery: false,
      resultRule: "fixed",
      resultValue: 10,
      numbers: [
        { min: 0, max: 10, allowZero: true },
        { min: 0, max: 10, allowZero: true, query: true },
      ],
      operators: [["plus"]],
    },
    {
      id: "k1-bis20-ohne",
      grade: "1",
      family: "sum",
      mode: "mix",
      title: "Bis 20 ohne Übergang",
      subtitle: "0–20 ± 1–9 ohne Zehnerübergang",
      max: 20,
      carry: "without",
      numbers: [
        { min: 0, max: 20, allowZero: true },
        { min: 1, max: 9, allowZero: false },
      ],
      operators: [["plus", "minus"]],
    },
    {
      id: "k1-bis20-mit",
      grade: "1",
      family: "sum",
      mode: "mix",
      title: "Bis 20 mit Übergang",
      subtitle: "1–19 ± 2–9 mit Zehnerübergang",
      max: 20,
      carry: "with",
      numbers: [
        { min: 1, max: 19, allowZero: false },
        { min: 2, max: 9, allowZero: false },
      ],
      operators: [["plus", "minus"]],
    },

    // --- Klasse 2 (4 Vorlagen) ---
    {
      id: "k2-zehner-einer",
      grade: "2",
      family: "sum",
      mode: "mix",
      title: "Zehner & Einer bis 100",
      subtitle: "10–99 ± 1–9 bis 100",
      max: 100,
      avoidTrivial: true,
      numbers: [
        { min: 10, max: 99, allowZero: false },
        { min: 1, max: 9, allowZero: false },
      ],
      operators: [["plus", "minus"]],
    },
    {
      id: "k2-ergaenzen-100",
      grade: "2",
      family: "sum",
      mode: "plus",
      title: "Ergänzen bis 100",
      subtitle: "1–99 + □ = 100",
      max: 100,
      resultQuery: false,
      resultRule: "fixed",
      resultValue: 100,
      numbers: [
        { min: 1, max: 99, allowZero: false },
        { min: 1, max: 99, allowZero: false, query: true },
      ],
      operators: [["plus"]],
    },
    {
      id: "k2-kernaufgaben",
      grade: "2",
      family: "product",
      mode: "mal",
      title: "Kernaufgaben (2er, 5er, 10er)",
      subtitle: "Malreihen 2, 5 und 10",
      max: 100,
      table: true,
      rows: [2, 5, 10],
      rowTrain: "[2,5,10]",
      mulProfile: "table",
      numbers: [
        { min: 1, max: 10, allowZero: false },
        { min: 1, max: 10, allowZero: false },
      ],
      operators: [["mal"]],
    },
    {
      id: "k2-1x1-mix",
      grade: "2",
      family: "product",
      mode: "mixMD",
      title: "Kleines 1×1 Mix",
      subtitle: "Mal und Geteilt (1–9)",
      max: 81,
      table: true,
      rows: [1, 2, 3, 4, 5, 6, 7, 8, 9],
      rowTrain: "mixed",
      mulProfile: "table9",
      avoidTrivial: true,
      numbers: [
        { min: 1, max: 9, allowZero: false },
        { min: 1, max: 9, allowZero: false },
      ],
      operators: [["mal", "geteilt"]],
    },
  ];

  function buildTemplate(id) {
    const tpl = TEMPLATES.find((t) => t.id === id);
    if (!tpl) throw Error("Unbekannte Vorlage: " + id);
    const maxWert = String(tpl.max);
    const rowTrain = tpl.rowTrain || "mixed";
    const mulProfile = tpl.mulProfile || "free";
    const difficulty =
      tpl.carry === "without" && tpl.mode === "plus"
        ? "noCarry"
        : tpl.carry === "without" && tpl.mode === "minus"
          ? "noBorrow"
          : tpl.carry === "with" && (tpl.mode === "plus" || tpl.mode === "minus")
            ? tpl.mode === "plus"
              ? "carry"
              : "borrow"
            : "standard";
    const numbers = tpl.numbers.map((spec, i) => makeRangeSlot("n" + i, spec.min, spec.max, spec));
    const operators = tpl.operators.map((allowed, i) => ({
      id: "o" + i,
      allowed: allowed.slice(),
      query: false,
    }));
    const hasCustomQuery = numbers.some((n) => n.query) || tpl.resultRule;
    const taskFormat = hasCustomQuery ? "positions" : "standard";
    const legacy = {
      maxWert,
      rowTrain,
      mulProfile,
      difficulty,
      taskFormat,
      taskCount: "1",
      ...(tpl.operandCount ? { operandCount: tpl.operandCount } : {}),
      ...(tpl.chainLength ? { chainLength: tpl.chainLength } : {}),
      ...(tpl.chainOps ? { chainOps: tpl.chainOps } : {}),
      ...(tpl.pattern ? { chainPattern: tpl.pattern } : {}),
    };
    const config = {
      schema: 1,
      family: tpl.mode,
      grade: String(tpl.grade),
      numbers,
      operators,
      lengthMode: "fixed",
      pattern: tpl.pattern || "free",
      resultQuery: tpl.resultQuery !== undefined ? tpl.resultQuery : true,
      ...(tpl.resultRule ? { resultRule: tpl.resultRule } : {}),
      ...(tpl.resultValue !== undefined ? { resultValue: tpl.resultValue } : {}),
      ...(tpl.resultMin !== undefined ? { resultMin: tpl.resultMin } : {}),
      ...(tpl.resultMax !== undefined ? { resultMax: tpl.resultMax } : {}),
      ...(tpl.resultStep ? { resultStep: tpl.resultStep } : {}),
      ...(tpl.carryPlace ? { carryPlace: tpl.carryPlace } : {}),
      ...(tpl.avoidTrivial ? { avoidTrivial: true } : {}),
      ...(tpl.analogyPack ? { analogyPack: true } : {}),
      format: "gap",
      difficulty: "standard",
      max: tpl.max,
      intermediateMax: tpl.max,
      carry: tpl.carry || "any",
      rows: tpl.rows ? tpl.rows.slice() : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      requireAllRows: !!(tpl.rows && tpl.rows.length < 10 && tpl.square !== "only"),
      profile: mulProfile,
      table: tpl.table !== undefined ? tpl.table : ["mal", "geteilt", "mixMD", "squareMal", "squareDiv"].includes(tpl.mode),
      square: tpl.square || "normal",
      taskCount: 1,
      legacy,
    };
    return {
      template: tpl,
      mode: tpl.mode,
      maxWert,
      rowTrain,
      mulProfile,
      difficulty,
      taskFormat,
      config,
    };
  }

  const api = {
    clone,
    numberSlot,
    describeSlot,
    fromLegacy,
    validate,
    domain,
    solve,
    generate,
    generateAnalogyPack,
    analyzeWeaknesses,
    label,
    symbols,
    MAX_LIMIT,
    VALID_STEPS,
    VALID_RESULT_STEPS,
    VALID_NEXT_STEPS,
    VALID_CARRY_PLACES,
    TEMPLATES,
    buildTemplate,
  };
  root.MatheBuilder = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
