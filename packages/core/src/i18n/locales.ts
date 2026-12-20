// Message tables per locale, the Messages of a locale and the gendered locales (contracts/strings.md
// § Tables; FR-037). 003 ships en and es; production stays English until 008 (research A-5).
import { EN_MESSAGES } from './en.ts';
import { ES_RESULTS } from './es-results.ts';
import type { AppLocale, Messages, MessageTable } from './messages.ts';
import { createMessages, MESSAGE_KEYS } from './messages.ts';

/**
 * 007 A-23: the Settings labels with Spanish text in the native values-es/strings.xml (colours, sizes,
 * modes, native titles and summaries). Strings new in 007 stay English until 008.
 */
export const ES_SETTINGS: Partial<MessageTable> = {
  'settings.group.display': 'Pantalla',
  'settings.group.detection': 'Detección de Rostros',
  'settings.group.prediction': 'Predicción',
  'settings.group.premium': 'Estado Premium',
  'settings.group.privacy': 'Privacidad',
  'settings.boxLineWidth.title': 'Ancho de Línea del Rectángulo',
  'settings.boxLineWidth.summary': 'Ancho de la línea que rodea la cara',
  'settings.boxColor.title': 'Color del Rectángulo',
  'settings.boxColor.summary': 'Color del rectángulo que rodea la cara',
  'settings.fontColor.title': 'Color de la Fuente',
  'settings.fontColor.summary': 'Color de la fuente utilizado para el análisis de inteligencia artificial',
  'settings.fontSize.title': 'Tamaño de la Fuente',
  'settings.fontSize.summary': 'Tamaño de la fuente utilizada para el análisis de inteligencia artificial',
  'settings.performanceMode.title': 'Modo de Rendimiento',
  'settings.performanceMode.summary': 'Ya sea rápido y preciso o lento y extremadamente preciso',
  'settings.performanceMode.fast': 'Rápido y Preciso',
  'settings.performanceMode.accurate': 'Lento y Muy Preciso',
  'settings.analysisTime.title': 'Tiempo de Análisis',
  'settings.analysisTime.summary': 'Número de segundos dedicados a analizar el video en vivo. Números más grandes proporcionan resultados más estables, mientras que números más pequeños ofrecen resultados con actualizaciones más frecuentes.',
  'settings.inAppReview.title': 'Revisión en la Aplicación',
  'settings.inAppReview.summary': 'Permitir que esta aplicación solicite una revisión si aún no lo has hecho',
  'settings.licenses.title': 'Licencias de Código Abierto',
  'settings.licenses.summary': 'Todos los elementos gratuitos que hicieron posible esta aplicación.',
  'settings.color.red': 'Rojo',
  'settings.color.green': 'Verde',
  'settings.color.blue': 'Azul',
  'settings.color.yellow': 'Amarillo',
  'settings.color.black': 'Negro',
  'settings.color.white': 'Blanco',
  'settings.color.darkGray': 'Gris Oscuro',
  'settings.color.lightGray': 'Gris Claro',
  'settings.color.cyan': 'Cian',
  'settings.color.magenta': 'Magenta',
  'settings.color.transparent': 'Transparente',
  'settings.fontSize.veryLarge': 'Muy Grande',
  'settings.fontSize.large': 'Grande',
  'settings.fontSize.medium': 'Medio',
  'settings.fontSize.small': 'Pequeño',
  'settings.fontSize.verySmall': 'Muy Pequeño',
};

/** Spanish: the imported result.* and classifier.* strings and 007's native Settings labels; the rest falls back to English. */
export const ES_MESSAGES: Partial<MessageTable> = { ...ES_RESULTS, ...ES_SETTINGS };

export const MESSAGE_TABLES: Readonly<Record<AppLocale, Partial<MessageTable>>> = { en: EN_MESSAGES, es: ES_MESSAGES };

/** The Messages of a locale, with English for keys the locale lacks. */
export function messagesFor(locale: AppLocale): Messages {
  return createMessages(MESSAGE_TABLES[locale], EN_MESSAGES);
}

/**
 * True when some feminine result string differs from its masculine pair in the table, with English
 * filling the gaps (FR-037: computed from the strings, not a hard-coded list).
 */
export function isGenderedTable(table: Partial<MessageTable>, fallback: Partial<MessageTable> = EN_MESSAGES): boolean {
  const messages = createMessages(table, fallback);
  return MESSAGE_KEYS.some((key) => {
    if (!key.startsWith('result.') || !key.endsWith('_masculine')) return false;
    const feminine = key.replace(/_masculine$/, '_feminine') as typeof key;
    return messages(feminine) !== messages(key);
  });
}

/** Whether GenderModel2 runs for wording and the feminine form can be chosen in this locale (FR-026, FR-037). */
export function isGenderedLocale(locale: AppLocale): boolean {
  return isGenderedTable(MESSAGE_TABLES[locale]);
}
