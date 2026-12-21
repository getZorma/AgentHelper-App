/** Ersatz für expo-localization in den Integrationstests (Node): Gerät auf Deutsch. */
export const getLocales = () => [{ languageTag: 'de-DE', languageCode: 'de', regionCode: 'DE' }];
export const useLocales = getLocales;
