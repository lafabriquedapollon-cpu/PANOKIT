/** Shared option resolution for the original quote engine and MET-11.
 * Callers must validate the selection and the approved server tariff first.
 */
export function selectQuoteOptions<T extends Readonly<{id:string;netMinor:number}>>(ids: readonly string[], rates: readonly T[]): readonly T[] | null {
  const selected: T[] = [];
  for (const id of ids) {
    const rate = rates.find(x => x.id === id);
    if (!rate) return null;
    selected.push(rate);
  }
  return Object.freeze(selected);
}
