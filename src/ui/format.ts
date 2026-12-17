/** Formats a score delta with an explicit sign, e.g. "+2.1" or "−0.4". */
export function signed(value: number): string {
  return `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(1)}`
}
