import { Stack } from 'expo-router';

// Platzhalter – wird von der App-Basis (Navigation, Provider, Auth-Gate) ersetzt.
export default function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}
