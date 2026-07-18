// 文字bigramベースの Dice 係数。日本語（分かち書きなし）でも機能する。
// 重複名刺検出のスコアリングに使用。

function normalize(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(/[\s　]+/g, "");
}

function bigrams(s: string): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const gram = s.slice(i, i + 2);
    map.set(gram, (map.get(gram) ?? 0) + 1);
  }
  return map;
}

/** 0.0（無関係）〜 1.0（一致）。どちらかが空なら 0。 */
export function diceSimilarity(a: string | null | undefined, b: string | null | undefined): number {
  if (!a || !b) return 0;
  const na = normalize(a);
  const nb = normalize(b);
  if (na.length === 0 || nb.length === 0) return 0;
  if (na === nb) return 1;
  if (na.length < 2 || nb.length < 2) return na === nb ? 1 : 0;

  const ga = bigrams(na);
  const gb = bigrams(nb);
  let overlap = 0;
  for (const [gram, count] of ga) {
    const other = gb.get(gram);
    if (other) overlap += Math.min(count, other);
  }
  return (2 * overlap) / (na.length - 1 + nb.length - 1);
}
