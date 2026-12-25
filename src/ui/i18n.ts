/**
 * Traduction façon gettext : le texte français est la clé.
 * Pour ajouter une langue, fournir un dictionnaire { texte français: traduction }.
 */
let dictionary: Record<string, string> = {};

export function setDictionary(d: Record<string, string>): void {
  dictionary = d;
}

/** Espaces insécables avant la ponctuation double et autour des guillemets français. */
export const nbsp = (text: string): string =>
  text.replace(/ ([:;?!»%÷])/g, '\u00a0$1').replace(/« /g, '«\u00a0');

/** La première phrase d'une explication ; le reste attend dans un volet. */
export const firstSentence = (text: string): string => /^.+?[.!?](?=\s|$)/s.exec(text)?.[0] ?? text;

export function t(text: string, params?: Record<string, string | number>): string {
  const template = nbsp(dictionary[text] ?? text);
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in params ? String(params[key]) : whole,
  );
}

/** Pluriel français : 0 et 1 au singulier. */
export function plural(n: number, one: string, many: string): string {
  return t(Math.abs(n) < 2 ? one : many, { n });
}

const locale = 'fr-FR';

export function num(n: number, digits = 0): string {
  return n.toLocaleString(locale, { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

export function pct(ratio: number, digits = 1): string {
  return ratio.toLocaleString(locale, {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Montant interne (centièmes de grosse blinde) en texte. */
export function bb(amount: number): string {
  return `${num(amount / 100, 2)}\u00a0bb`;
}

export function date(ms: number, timeZone?: string): string {
  return new Date(ms).toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  });
}
