/**
 * Weiteren Server hinzufügen bzw. ein abgemeldetes Konto neu anmelden – angemeldet, als Modal
 * (`presentation: 'modal'` im Root-Layout). Danach ist das Konto aktiv und es geht zurück in den Chat.
 *
 * Einziger Parameter: `accountId` – „Neu anmelden“ für ein vorhandenes, abgemeldetes Konto:
 * `router.push({ pathname: '/add-server', params: { accountId: account.id } })`. Adresse und Benutzername kommen aus
 * dem Konto; andere Parameter (z. B. aus einem Link `agenthelper://add-server?baseUrl=…`) werden ignoriert, damit
 * niemand dem Formular eine fremde Adresse unterschieben kann.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';

import { LoginForm } from '@/features/account/LoginForm';

export default function AddServerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ accountId?: string }>();

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/chat');
  }

  return (
    <LoginForm
      mode="add"
      reauthId={typeof params.accountId === 'string' ? params.accountId : undefined}
      onCancel={close}
      // Aus den Einstellungen geöffnet: auch die schließen – man landet im Chat des neuen Servers.
      onDone={() => router.dismissTo('/chat')}
    />
  );
}
