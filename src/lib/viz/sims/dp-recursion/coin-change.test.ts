import type { VizFrame } from "../../types.ts";
import type { VizTestKit } from "../../testkit.ts";

/**
 * Coin change: for every amount the table's final value equals a brute force over every handful of coins (fewest coins
 * and number of multisets), the coins named add up to the amount, only the cell marked as written changes between
 * frames, and every practice answer is recomputed here.
 */

/** Every multiset of coins with total `amount`: the fewest coins (Infinity if none) and how many multisets there are. */
function brute(coins: number[], amount: number): { fewest: number; ways: number } {
  let fewest = Infinity;
  let ways = 0;
  const go = (k: number, left: number, used: number) => {
    if (k === coins.length) {
      if (left === 0) {
        ways++;
        fewest = Math.min(fewest, used);
      }
      return;
    }
    for (let n = 0; n * coins[k] <= left; n++) go(k + 1, left - n * coins[k], used + n);
  };
  go(0, amount, 0);
  return { fewest, ways };
}

const changedIdx = (a: unknown[], b: unknown[]) => b.map((v, i) => (v !== a[i] ? i : -1)).filter((i) => i >= 0);

export default function test(t: VizTestKit) {
  const texts = [t.sim.input.default, ...t.sim.input.presets.map((p) => p.text), ...t.seeds(150).map((s) => t.sim.input.random(t.rng(s)))];
  for (const text of texts) {
    const state = t.init(text) as { coins: number[]; amount: number };
    const { coins, amount } = state;
    // fewest coins
    const min = t.run(state, "solve", { mode: "min" });
    const want = brute(coins, amount).fewest;
    if (want === Infinity) t.equal(min.result, "can't be made", `${text} can't be made`);
    else {
      const m = /^(\d+) coins: (.+)$/.exec(min.result ?? "");
      t.check(m !== null, `result line for ${text}: ${min.result}`);
      if (m) {
        t.equal(Number(m[1]), want, `fewest coins for ${text}`);
        const used = m[2] === "none" ? [] : m[2].split(" ").map(Number);
        t.check(used.length === want && used.every((c) => coins.includes(c)) && used.reduce((s, c) => s + c, 0) === amount, `coins ${m[2]} make ${amount} from ${coins}`);
      }
    }
    const fillsMin = min.frames.filter((f) => f.line !== 6 && f.line !== 7 && f.line !== undefined);
    const lastFill = fillsMin[fillsMin.length - 1].array!;
    t.equal(lastFill, Array.from({ length: amount + 1 }, (_, a) => (brute(coins, a).fewest === Infinity ? "∞" : brute(coins, a).fewest)), `final fewest-coins table for ${text}`);
    let prev = min.frames[0].array!;
    for (const f of min.frames) {
      const ch = changedIdx(prev, f.array!);
      t.check(ch.length === 0 || (ch.length === 1 && f.roles?.swap?.includes(ch[0]) && f.line === 5), `only the written cell changes (${text})`);
      prev = f.array!;
    }
    // number of ways
    const ways = t.run(state, "solve", { mode: "ways" });
    const nw = brute(coins, amount).ways;
    t.equal(ways.result, `${nw} way${nw === 1 ? "" : "s"}`, `ways for ${text}`);
    const lastWays = ways.frames[ways.frames.length - 1].array!;
    t.equal(lastWays, Array.from({ length: amount + 1 }, (_, a) => brute(coins, a).ways), `final ways table for ${text}`);
    prev = ways.frames[0].array!;
    for (const f of ways.frames) {
      const ch = changedIdx(prev, f.array!);
      t.check(ch.length === 0 || (ch.length === 1 && f.roles?.swap?.[0] === ch[0] && f.line === 4), `only the written cell changes in ways mode (${text})`);
      prev = f.array!;
    }
  }
  t.equal(t.run(t.init("1, 3, 4 | 6"), "solve", { mode: "min" }).result, "2 coins: 3 3", "greedy fails, DP finds 3 + 3");
  t.equal(t.run(t.init("2, 3, 5, 6 | 10"), "solve", { mode: "ways" }).result, "5 ways", "ways classic");
  t.equal(t.run(t.init("4, 6 | 9"), "solve", { mode: "min" }).result, "can't be made", "odd amount from even coins");
  t.equal(t.run(t.init("1, 2 | 0"), "solve", { mode: "min" }).result, "0 coins: none", "amount 0");
  t.equal(t.run(t.init("1, 2 | 0"), "solve", { mode: "ways" }).result, "1 way", "amount 0 has one way");

  for (const d of [1, 2, 3] as const) {
    for (const q of t.questions("fewest", d, 40)) {
      const { coins, amount } = q.data as { coins: number[]; amount: number };
      t.equal(q.answer, brute(coins, amount).fewest, `fewest question ${coins} | ${amount}`);
    }
    for (const q of t.questions("ways", d, 40)) {
      const { coins, amount } = q.data as { coins: number[]; amount: number };
      t.equal(q.answer, brute(coins, amount).ways, `ways question ${coins} | ${amount}`);
      t.check((q.answer as number) > 0, "a ways question has at least one way");
    }
    for (const q of t.questions("next-cell", d, 40)) {
      const { coins, a } = q.data as { coins: number[]; a: number };
      t.equal(q.answer, brute(coins, a).fewest, `next-cell question ${coins} at ${a}`);
      const arr = (q.frame as VizFrame).array!;
      t.check(arr[a] === "?" && arr.slice(0, a).every((v, k) => v === (brute(coins, k).fewest === Infinity ? "∞" : brute(coins, k).fewest)), `next-cell frame shows the final cells before ${a}`);
    }
  }
}
