/** Minimaler Ersatz für `react-native` in Node-Tests (Integrationsprojekt): Plattform „web“ → Uploads als Blob. */
/// <reference types="jest" />
export const Platform = { OS: 'web' as const, select: <T>(o: { web?: T; default?: T }) => o.web ?? o.default };
