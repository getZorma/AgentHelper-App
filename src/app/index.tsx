import { Redirect } from 'expo-router';
import { View } from 'react-native';

import { useSession } from '@/state/session';
import { useTheme } from '@/theme';

/** Weiche: angemeldet → Chat, sonst → Login. Solange die Sitzung geladen wird, bleibt das Startbild stehen. */
export default function Index() {
  const status = useSession((s) => s.status);
  const { colors } = useTheme();

  if (status === 'signedIn') return <Redirect href="/chat" />;
  if (status === 'signedOut') return <Redirect href="/login" />;
  return <View style={{ flex: 1, backgroundColor: colors.background }} />;
}
