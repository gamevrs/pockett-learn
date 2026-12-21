import { defineSim, type Parsed, type Rng, type VizFrame, type VizInput, type VizQuestion } from "../../types.ts";

/**
 * Coin change on a 1-D table, in two modes.
 *  - Fewest coins: best[a] = 1 + min over coins c <= a of best[a - c], with best[0] = 0. Amounts in increasing order,
 *    so every smaller amount is final when it is read. last[a] remembers the coin used, to rebuild the answer.
 *  - Number of ways: ways[0] = 1; for each coin, for a = c to amount, ways[a] += ways[a - c]. Coins in the outer loop
 *    count each multiset once (1+3 and 3+1 are the same way); swapping the loops would count orders.
 * Coins are tried in increasing order, so the "fewest coins" answer prefers the smallest coin on a tie.
 */

type State = { coins: number[]; amount: number };
type Mode = "min" | "ways";

const MAX_COINS = 4;
const MAX_COIN = 15;
const MAX_AMOUNT = 15;
const INF = "∞";

const CODE = {
  min: [
    "best[0] = 0; best[a] = infinity for a > 0",
    "for a = 1 to amount:",
    "  for each coin c with c <= a:",
    "    if best[a - c] + 1 < best[a]:",
    "      best[a] = best[a - c] + 1; last[a] = c",
    "rebuild: a = amount",
    "  while a > 0: use coin last[a]; a = a - last[a]",
  ],
  ways: [
    "ways[0] = 1 (the empty handful); others 0",
    "for each coin c:",
    "  for a = c to amount:",
    "    ways[a] = ways[a] + ways[a - c]",
    "ways[amount] counts sets of coins, not orders",
  ],
};

const fail = <V>(error: string): Parsed<V> => ({ ok: false, error });
const formatInput = (coins: number[], amount: number) => `${coins.join(", ")} | ${amount}`;

/** "coins | amount" — no input helper covers a list plus a target, so this one is written here. */
function coinInput(o: { default: string; presets: { label: string; text: string }[] }): VizInput<State> {
  return {
    kind: "numbers",
    label: "Coins | amount",
    help: `1 to ${MAX_COINS} different coin values from 1 to ${MAX_COIN}, a bar, then the amount (0 to ${MAX_AMOUNT}), e.g. 1, 3, 4 | 6.`,
    placeholder: o.default,
    default: o.default,
    presets: o.presets,
    random(rng: Rng) {
      const k = rng.int(2, MAX_COINS);
      const coins = rng.distinct(k, 1, 9).sort((x, y) => x - y);
      return formatInput(coins, rng.int(5, MAX_AMOUNT));
    },
    parse(text: string) {
      const bar = text.split("|");
      if (bar.length !== 2) return fail("Write the coins, a bar |, then the amount: 1, 3, 4 | 6.");
      const tokens = bar[0].split(/[\s,;]+/).filter(Boolean);
      if (!tokens.length) return fail("Add at least one coin before the bar.");
      if (tokens.length > MAX_COINS) return fail(`Use at most ${MAX_COINS} coins (you have ${tokens.length}).`);
      const coins: number[] = [];
      for (const tk of tokens) {
        if (!/^\d+$/.test(tk)) return fail(`“${tk}” is not a whole number.`);
        const c = Number(tk);
        if (c < 1 || c > MAX_COIN) return fail(`Keep coin values between 1 and ${MAX_COIN} (${tk} is not).`);
        if (coins.includes(c)) return fail(`Each coin value may appear once: ${tk} is there twice.`);
        coins.push(c);
      }
      const amountText = bar[1].trim();
      if (!/^\d+$/.test(amountText)) return fail(`The amount “${amountText}” must be a whole number.`);
      const amount = Number(amountText);
      if (amount > MAX_AMOUNT) return fail(`Keep the amount between 0 and ${MAX_AMOUNT}.`);
      return { ok: true, value: { coins: coins.sort((x, y) => x - y), amount } };
    },
  };
}

/** Fewest coins for every amount (Infinity when it can't be made) and the coin used last. No frames. */
export function minCoins(coins: number[], amount: number): { best: number[]; last: number[] } {
  const best = [0, ...new Array<number>(amount).fill(Infinity)];
  const last = new Array<number>(amount + 1).fill(0);
  for (let a = 1; a <= amount; a++) {
    for (const c of coins) {
      if (c <= a && best[a - c] + 1 < best[a]) {
        best[a] = best[a - c] + 1;
        last[a] = c;
      }
    }
  }
  return { best, last };
}

/** The number of multisets of coins that add up to each amount. No frames. */
export function countWays(coins: number[], amount: number): number[] {
  const ways = [1, ...new Array<number>(amount).fill(0)];
  for (const c of coins) for (let a = c; a <= amount; a++) ways[a] += ways[a - c];
  return ways;
}

const rebuild = (last: number[], amount: number) => {
  const used: number[] = [];
  for (let a = amount; a > 0; a -= last[a]) used.push(last[a]);
  return used;
};

const show = (v: number) => (v === Infinity ? INF : v);
const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

function minFrames(coins: number[], amount: number): { frames: VizFrame[]; best: number; used: number[] } {
  const best: number[] = [0, ...new Array<number>(amount).fill(Infinity)];
  const last = new Array<number>(amount + 1).fill(0);
  const frames: VizFrame[] = [];
  const arr = () => best.map(show);
  frames.push({ array: arr(), roles: { sorted: [0] }, line: 1, vars: { coins: coins.join(" "), amount }, note: `best[a] is the fewest coins that make a. Amount 0 needs none; the rest start at ${INF} (not made yet).` });
  for (let a = 1; a <= amount; a++) {
    const fits = coins.filter((c) => c <= a);
    const settled = range(0, a - 1);
    if (!fits.length) {
      frames.push({ array: arr(), roles: { pivot: [a], sorted: settled }, pointers: { a }, line: 3, vars: { a, c: "–", best: INF }, note: `Every coin is bigger than ${a}, so ${a} can't be made: it stays ${INF}.` });
      continue;
    }
    for (const c of fits) {
      const from = best[a - c];
      const vars = { a, c, best: show(best[a]) };
      if (from === Infinity) {
        frames.push({ array: arr(), roles: { compare: [a - c], pivot: [a], sorted: settled }, pointers: { a }, line: 4, vars, note: `Coin ${c} leaves ${a - c}, which can't be made, so coin ${c} can't finish ${a}.` });
      } else if (from + 1 < best[a]) {
        const was = best[a];
        best[a] = from + 1;
        last[a] = c;
        frames.push({
          array: arr(),
          roles: { swap: [a], compare: [a - c], sorted: settled },
          pointers: { a },
          line: 5,
          vars: { a, c, best: best[a] },
          note: `Coin ${c} + the best for ${a - c} (${from}) = ${from + 1} coin${from + 1 === 1 ? "" : "s"}, better than ${show(was)}: best[${a}] = ${from + 1}.`,
        });
      } else {
        frames.push({ array: arr(), roles: { compare: [a - c], pivot: [a], sorted: settled }, pointers: { a }, line: 4, vars, note: `Coin ${c} + the best for ${a - c} (${from}) = ${from + 1}, not better than ${best[a]}: keep ${best[a]}.` });
      }
    }
  }
  const answer = best[amount];
  if (answer === Infinity) {
    frames.push({ array: arr(), roles: { removed: [amount], sorted: range(0, amount - 1) }, line: 6, vars: { amount, best: INF }, note: `best[${amount}] is still ${INF}: no handful of these coins adds up to ${amount}.` });
    return { frames, best: answer, used: [] };
  }
  const used: number[] = [];
  const visited: number[] = [];
  frames.push({ array: arr(), roles: { found: [amount], sorted: range(0, amount - 1) }, pointers: { a: amount }, line: 6, vars: { amount, coins: answer, used: "–" }, note: amount === 0 ? "Amount 0 needs no coins at all." : `best[${amount}] = ${answer}. Follow last[a] back to see which coins.` });
  for (let a = amount; a > 0; a -= last[a]) {
    used.push(last[a]);
    visited.push(a);
    frames.push({
      array: arr(),
      roles: { found: [a - last[a]], swap: visited.slice(), sorted: range(0, amount) },
      pointers: { a: a - last[a] },
      line: 7,
      vars: { amount, coins: answer, used: used.join(" ") },
      note: `best[${a}] was reached with coin ${last[a]}, so use it and go to ${a} − ${last[a]} = ${a - last[a]}.`,
    });
  }
  if (amount > 0) frames.push({ array: arr(), roles: { found: [amount], sorted: range(0, amount) }, vars: { amount, coins: answer, used: used.join(" ") }, note: `${amount} = ${used.join(" + ")}: ${answer} coin${answer === 1 ? "" : "s"}, the fewest possible.` });
  return { frames, best: answer, used };
}

function waysFrames(coins: number[], amount: number): { frames: VizFrame[]; ways: number } {
  const ways = [1, ...new Array<number>(amount).fill(0)];
  const frames: VizFrame[] = [];
  frames.push({ array: ways.slice(), roles: { sorted: [0] }, line: 1, vars: { coins: coins.join(" "), amount }, note: "ways[a] counts the handfuls of coins that make a. Amount 0 has exactly one: no coins at all." });
  const allowed: number[] = [];
  for (const c of coins) {
    allowed.push(c);
    if (c > amount) {
      frames.push({ array: ways.slice(), line: 2, vars: { coin: c, allowed: allowed.join(" ") }, note: `Coin ${c} is bigger than ${amount}, so it adds no new ways.` });
      continue;
    }
    frames.push({ array: ways.slice(), line: 2, vars: { coin: c, allowed: allowed.join(" ") }, note: `Now allow coin ${c} too. Each new way to make a ends with at least one ${c}, on top of a way to make a − ${c}.` });
    for (let a = c; a <= amount; a++) {
      const add = ways[a - c];
      const was = ways[a];
      ways[a] += add;
      frames.push({
        array: ways.slice(),
        roles: { swap: [a], compare: [a - c] },
        pointers: { a },
        line: 4,
        vars: { coin: c, a, "ways[a]": ways[a] },
        note: add ? `Add a ${c} to each of the ${add} way${add === 1 ? "" : "s"} to make ${a - c}: ${was} + ${add} = ${ways[a]} ways to make ${a}.` : `${a - c} can't be made yet, so coin ${c} adds nothing to ${a}: still ${was}.`,
      });
    }
  }
  const n = ways[amount];
  frames.push({
    array: ways.slice(),
    roles: { found: [amount] },
    line: 5,
    vars: { coins: coins.join(" "), amount, ways: n },
    note: `${n} way${n === 1 ? "" : "s"} to make ${amount}. Coins were added one kind at a time, so each handful is counted once, whatever its order.`,
  });
  return { frames, ways: n };
}

/** Largest coin first, as many times as it fits (the shop-till strategy), or null when it gets stuck. */
const greedy = (coins: number[], amount: number) => {
  let left = amount;
  let n = 0;
  for (const c of [...coins].sort((x, y) => y - x)) {
    n += Math.floor(left / c);
    left %= c;
  }
  return left === 0 ? n : null;
};

const view = (s: State): VizFrame => ({
  array: [0, ...new Array<string>(s.amount).fill("")],
  note: `Coins ${s.coins.join(", ")}, amount ${s.amount}: one cell per amount from 0 to ${s.amount}. Pick a mode and press Solve.`,
});

/** Coin sets where taking the biggest coin first is not always best, for harder questions. */
const TRICKY = [
  [1, 3, 4],
  [1, 5, 6],
  [1, 4, 5],
  [1, 6, 7],
  [2, 5, 7],
  [1, 3, 5, 6],
];

export default defineSim<State, State>({
  slug: "coin-change",
  title: "Coin change",
  category: "dp-recursion",
  summary: "Fewest coins or number of ways to make an amount, filled one cell per amount.",
  intro:
    "Each cell is an amount, from 0 up to the target. In **fewest coins** mode a cell is 1 + the best cell one coin to its left, over every coin; then the coins used are followed back from the target. In **number of ways** mode the coins are added one kind at a time, and each cell gains the count one coin to its left.\n\nThe outlined cell is the one being read, the filled one was just written, and green cells are final. ∞ means the amount can't be made (yet).",
  kind: "algorithm",
  keywords: ["coin change", "making change", "unbounded knapsack", "dynamic programming", "greedy fails", "count ways"],
  complexity: [
    { label: "Time", value: "O(amount · coins)", note: "Each amount tries each coin once (both modes)." },
    { label: "Space", value: "O(amount)", note: "One cell per amount." },
    { label: "Greedy", value: "Not always right", note: "With coins 1, 3, 4 and amount 6, largest-first gives 4+1+1; the best is 3+3." },
  ],
  input: coinInput({
    default: "1, 3, 4 | 6",
    presets: [
      { label: "Greedy fails", text: "1, 3, 4 | 6" },
      { label: "Shop coins", text: "1, 2, 5, 10 | 13" },
      { label: "Ways classic", text: "2, 3, 5, 6 | 10" },
      { label: "Can't be made", text: "4, 6 | 9" },
      { label: "Amount 0", text: "1, 2 | 0" },
      { label: "One coin", text: "3 | 12" },
    ],
  }),
  init: (s) => ({ coins: s.coins.slice(), amount: s.amount }),
  view,
  snapshot: (s) => formatInput(s.coins, s.amount),
  ops: [
    {
      id: "solve",
      label: "Solve",
      params: [
        {
          id: "mode",
          label: "Count",
          kind: "choice",
          options: [
            { value: "min", label: "Fewest coins" },
            { value: "ways", label: "Number of ways" },
          ],
          default: "min",
        },
      ],
      code: (p) => String(p.mode),
      run(s, p) {
        if ((p.mode as Mode) === "ways") {
          const { frames, ways } = waysFrames(s.coins, s.amount);
          return { frames, state: s, result: `${ways} way${ways === 1 ? "" : "s"}` };
        }
        const { frames, best, used } = minFrames(s.coins, s.amount);
        return { frames, state: s, result: best === Infinity ? "can't be made" : `${best} coins: ${used.join(" ") || "none"}` };
      },
    },
  ],
  code: CODE,
  practice: [
    {
      id: "fewest",
      label: "Fewest coins",
      generate(rng, difficulty): VizQuestion {
        for (let tries = 0; ; tries++) {
          const fallback = tries >= 40;
          const coins = fallback ? [1, 3, 4] : difficulty === 3 || (difficulty === 2 && rng.chance(0.5)) ? rng.pick(TRICKY) : [1, ...rng.distinct(2, 2, 7)].sort((x, y) => x - y);
          const amount = fallback ? 6 : difficulty === 1 ? rng.int(4, 8) : difficulty === 2 ? rng.int(6, 12) : rng.int(8, 15);
          const { best, last } = minCoins(coins, amount);
          const g = greedy(coins, amount);
          // the hardest level wants a case where largest-first is wrong
          if (!fallback && ((difficulty === 3 && g === best[amount]) || best[amount] === Infinity)) continue;
          const used = rebuild(last, amount);
          return {
            kind: "number",
            prompt: `Coins **${coins.join(", ")}** (as many of each as you like). What is the fewest coins that add up to **${amount}**?`,
            answer: best[amount],
            explanation: `best[a] = 1 + the smallest best[a − c] over the coins. best[${amount}] = ${best[amount]}: ${used.join(" + ")}.${g !== null && g !== best[amount] ? ` Taking the biggest coin first would use ${g}.` : ""}`,
            data: { coins, amount },
          };
        }
      },
    },
    {
      id: "ways",
      label: "Number of ways",
      generate(rng, difficulty): VizQuestion {
        const coins = difficulty === 1 ? [1, rng.int(2, 3)] : difficulty === 2 ? [1, ...rng.distinct(2, 2, 6)].sort((x, y) => x - y) : rng.distinct(3, 2, 7).sort((x, y) => x - y);
        let amount = difficulty === 1 ? rng.int(4, 7) : difficulty === 2 ? rng.int(5, 9) : rng.int(8, 12);
        while (countWays(coins, amount)[amount] === 0) amount++;
        const ways = countWays(coins, amount);
        return {
          kind: "number",
          prompt: `Coins **${coins.join(", ")}**, as many of each as you like. In how many ways can you make **${amount}**? Order doesn't matter: 1+2 and 2+1 are the same way.`,
          answer: ways[amount],
          explanation: `Add the coins one kind at a time: ways[a] += ways[a − c]. Doing coins in the outer loop counts each handful once. ways[${amount}] = ${ways[amount]}.`,
          data: { coins, amount },
        };
      },
    },
    {
      id: "next-cell",
      label: "Next cell",
      generate(rng, difficulty): VizQuestion {
        const coins = difficulty === 1 ? [1, rng.int(2, 4)].sort((x, y) => x - y) : difficulty === 2 ? [1, ...rng.distinct(2, 2, 6)].sort((x, y) => x - y) : rng.pick(TRICKY);
        const { best } = minCoins(coins, MAX_AMOUNT);
        const lo = Math.max(...coins) - (difficulty === 1 ? 1 : 0);
        const choices = range(Math.max(2, lo), difficulty === 1 ? 8 : 12).filter((a) => best[a] !== Infinity);
        const a = rng.pick(choices);
        const array = [...best.slice(0, a).map(show), "?", ...new Array<string>(MAX_AMOUNT - a).fill("")].slice(0, a + 1 + (difficulty === 1 ? 0 : 2));
        const terms = coins.filter((c) => c <= a).map((c) => `${show(best[a - c])} + 1`);
        return {
          kind: "number",
          prompt: `Coins **${coins.join(", ")}**, fewest-coins mode. The cells up to ${a - 1} are final. What goes in cell ${a}?`,
          answer: best[a],
          explanation: `Try each coin c ≤ ${a}: best[${a} − c] + 1, that is ${terms.join(", ")}. The smallest is ${best[a]}.`,
          frame: { array, roles: { pivot: [a], sorted: range(0, a - 1) }, pointers: { a }, note: `Cell ${a} is next.` },
          data: { coins, a },
        };
      },
    },
  ],
});
