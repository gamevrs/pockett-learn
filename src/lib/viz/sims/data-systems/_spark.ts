/** Small text helpers shared by the Spark simulators (spark-join, data-skew, stream-windows). */

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "a", "a and b", "a, b and c". */
export const listed = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

/** At most one decimal, without a trailing ".0": 12, 7.5. */
export const short = (n: number) => String(Math.round(n * 10) / 10);
