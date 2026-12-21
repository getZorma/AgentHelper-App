/**
 * Server wechseln mit Rückfrage: Beim Wechsel werden Chat-Speicher und Audiodateien geleert, also gehen noch nicht
 * gesendete (wartende oder fehlgeschlagene) Nachrichten verloren. Gibt es welche, fragt `useServerSwitch` vorher nach.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { Platform } from 'react-native';

import { ConfirmDialog } from '@/components/ui';
import { useStrings } from '@/i18n';
import { useSession } from '@/state/session';

import { useChatStore } from './store';
import { showToast } from './toast';

/** iOS zeigt ein Modal erst, wenn das vorige ganz geschlossen ist (Fade-Animation, ca. 300 ms). */
const MODAL_CLOSE_MS = 400;

/** Gibt es in irgendeinem Chat Nachrichten, die noch nicht gesendet sind? */
export function hasUnsentMessages(): boolean {
  return Object.values(useChatStore.getState().chats).some((chat) => chat.pending.length > 0);
}

/** Konten, zu denen man ohne Passwort wechseln kann – zuletzt genutzte zuerst. */
export function switchableAccounts<T extends { id: string; token: string | null; expired?: boolean; lastUsedAt: string }>(
  accounts: readonly T[],
  activeId: string | null,
): T[] {
  return accounts
    .filter((a) => a.id !== activeId && !!a.token && !a.expired)
    .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt));
}

/**
 * `request(id)` wechselt sofort oder fragt nach, wenn Nachrichten verloren gingen; `dialog` muss irgendwo im Baum
 * stehen. `afterModalClose`: Der Aufruf kommt aus einem Modal, das gerade schließt – die Rückfrage erscheint erst danach.
 */
export function useServerSwitch(): {
  request(accountId: string, o?: { afterModalClose?: boolean }): void;
  busy: boolean;
  dialog: ReactElement;
} {
  const str = useStrings();
  const s = str.servers;
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function run(accountId: string) {
    setBusy(true);
    try {
      await useSession.getState().switchAccount(accountId);
    } catch {
      showToast(s.switchFailed);
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  function request(accountId: string, o: { afterModalClose?: boolean } = {}) {
    if (!hasUnsentMessages()) {
      void run(accountId);
      return;
    }
    if (o.afterModalClose && Platform.OS === 'ios') {
      timer.current = setTimeout(() => setPending(accountId), MODAL_CLOSE_MS);
    } else {
      setPending(accountId);
    }
  }

  const dialog = (
    <ConfirmDialog
      testID="switch-unsent-dialog"
      visible={pending !== null}
      title={s.unsentTitle}
      message={s.unsentMessage}
      confirmLabel={s.unsentConfirm}
      cancelLabel={str.common.cancel}
      destructive
      busy={busy}
      onConfirm={() => pending && void run(pending)}
      onCancel={() => setPending(null)}
    />
  );

  return { request, busy, dialog };
}
