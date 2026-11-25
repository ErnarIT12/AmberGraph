/**
 * Some embedded browsers ship Kazakh locale data without month and weekday names, and then
 * format dates as "M11 25, Wed". These tables cover that case for `kk` only.
 */
const KK_WEEKDAYS = ['жексенбі', 'дүйсенбі', 'сейсенбі', 'сәрсенбі', 'бейсенбі', 'жұма', 'сенбі'];
const KK_MONTHS = [
  'қаңтар',
  'ақпан',
  'наурыз',
  'сәуір',
  'мамыр',
  'маусым',
  'шілде',
  'тамыз',
  'қыркүйек',
  'қазан',
  'қараша',
  'желтоқсан',
];
const KK_MONTHS_SHORT = [
  'қаң.',
  'ақп.',
  'нау.',
  'сәу.',
  'мам.',
  'мау.',
  'шіл.',
  'там.',
  'қыр.',
  'қаз.',
  'қар.',
  'жел.',
];

function lacksNames(locale: string, date: Date): boolean {
  return /\d/.test(new Intl.DateTimeFormat(locale, { month: 'long' }).format(date));
}

function capitalise(text: string, locale: string): string {
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/** Localised long date for the Today header, e.g. "Wednesday, November 25". */
export function formatToday(date: Date, locale: string): string {
  if (locale === 'kk' && lacksNames(locale, date)) {
    return capitalise(
      `${date.getDate()} ${KK_MONTHS[date.getMonth()]}, ${KK_WEEKDAYS[date.getDay()]}`,
      locale,
    );
  }
  const text = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
  return capitalise(text, locale);
}

/** Short localised date, e.g. "Nov 25". */
export function formatShortDate(date: Date, locale: string): string {
  if (locale === 'kk' && lacksNames(locale, date)) {
    return `${date.getDate()} ${KK_MONTHS_SHORT[date.getMonth()]}`;
  }
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date);
}
