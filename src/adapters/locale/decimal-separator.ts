// The locale's decimal separator for number entry (007 research A-9). The core parser accepts "."
// and this separator, so "7,5" works on a comma locale and "7.5" works everywhere.

/** "." or the locale's decimal separator; "." when the locale is unknown or Intl is missing. */
export function decimalSeparator(locale: string): string {
  try {
    const part = new Intl.NumberFormat(locale).formatToParts(1.1).find((p) => p.type === 'decimal');
    return part?.value ?? '.';
  } catch {
    return '.';
  }
}
