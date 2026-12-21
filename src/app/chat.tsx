import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import {
  ActivityIndicator,
  AppState,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type ScrollViewProps,
  type TextInputInstance,
} from 'react-native';
import { KeyboardChatScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, IconButton, Screen } from '@/components/ui';
import { AgentSheet } from '@/features/chat/components/AgentSheet';
import { ChatHeader } from '@/features/chat/components/ChatHeader';
import { ServerSheet } from '@/features/chat/components/ServerSheet';
import { Composer } from '@/features/chat/components/Composer';
import { DemoBanner } from '@/features/chat/components/DemoBanner';
import { EmptyState } from '@/features/chat/components/EmptyState';
import { MessageActions } from '@/features/chat/components/MessageActions';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { DateSeparator, ListHeader, NoticeRow, PendingBubble } from '@/features/chat/components/RowViews';
import { TypingIndicator } from '@/features/chat/components/TypingIndicator';
import type { Message } from '@/api/types';
import { AiNotice, useAiNoticeNeeded } from '@/features/chat/components/AiNotice';
import { buildRows, type Row } from '@/features/chat/rows';
import { useActiveChat, useChatStore } from '@/features/chat/store';
import { useChatStrings } from '@/features/chat/strings';
import { ChatToast } from '@/features/chat/toast';
import { adoptUnseenChats, hasUnread, markSeen } from '@/features/chat/unread';
import { useChatSync, useSendText } from '@/features/chat/useChat';
import { useMe } from '@/state/me';
import { usePreferences } from '@/state/preferences';
import { appIsActive, checkOtherServers, forgetServerUnread, OTHER_SERVERS_REFRESH_MS } from '@/features/chat/servers';
import { useApi, useChatScope, useIsDemo, useSession } from '@/state/session';
import { useTheme } from '@/theme';

/** Breite der Chat-Spalte auf Tablet und im Web. */
const CHAT_MAX_WIDTH = 820;
/** So oft wird das Profil nachgeladen (Vorschau und „ungelesen“ der anderen Chats). */
const ME_REFRESH_MS = 60_000;

/**
 * Jeder Agent hat seinen eigenen Chat. Welcher offen ist, steht im Chat-Store (`active`); beim Start der des zuletzt
 * gewählten Agenten (`me.currentAgent`). Bis das Profil da ist, wartet der Bildschirm – ohne Profil (Fehler) fragt er
 * den Server ohne Agenten (dann gilt dort der aktuelle).
 */
export default function ChatScreen() {
  // Jeder Server hat seinen eigenen Bildschirmzustand: beim Wechsel alles neu aufbauen (Effekte, Polling, Sheets)
  const accountId = useSession((st) => st.activeId);
  return <AccountChat key={accountId ?? 'none'} />;
}

/** Chats des aktiven Servers. */
function AccountChat() {
  const { me, refresh, error: meError } = useMe();
  const active = useChatStore((st) => st.active);
  const scope = useChatScope() ?? '';

  useEffect(() => {
    if (!me) void refresh();
  }, [me, refresh]);

  // Offenen Chat festlegen bzw. korrigieren, wenn der Agent nicht mehr zur Auswahl steht
  useEffect(() => {
    const { setActive } = useChatStore.getState();
    if (!me) {
      if (active === null && meError) setActive('');
      return;
    }
    adoptUnseenChats(me, scope);
    const fallback = me.currentAgent?.slug ?? '';
    if (active === null || (active === '' && fallback !== '')) setActive(fallback);
    else if (active !== '' && !me.agents.some((a) => a.slug === active)) setActive(fallback);
  }, [me, meError, active, scope]);

  // Profil gelegentlich nachladen: neue Nachrichten in anderen Chats (Erinnerungen), geänderte Agenten
  useEffect(() => {
    const timer = setInterval(() => {
      if (AppState.currentState === 'active' || AppState.currentState == null) void refresh();
    }, ME_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  // Andere Server sparsam auf neue Antworten prüfen (Punkt am Server-Knopf) – nur, wenn es welche gibt
  const multipleServers = useSession((st) => st.accounts.length > 1);
  useEffect(() => {
    forgetServerUnread(useSession.getState().activeId);
    if (!multipleServers) return;
    void checkOtherServers({ force: true });
    const timer = setInterval(() => {
      if (appIsActive()) void checkOtherServers();
    }, OTHER_SERVERS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [multipleServers]);

  if (active === null) return <ChatShell />;
  // Eigener Bildschirmzustand je Chat (Scrollposition, Ladeanzeigen): beim Wechsel neu aufbauen
  return <AgentChat key={active} chat={active} />;
}

/** Rahmen ohne Verlauf, solange noch nicht feststeht, welcher Chat offen ist. */
function ChatShell() {
  const router = useRouter();
  const { colors } = useTheme();
  const { me } = useMe();
  const [serverSheet, setServerSheet] = useState(false);
  return (
    <Screen
      padded={false}
      edges={['top', 'left', 'right']}
      maxWidth={CHAT_MAX_WIDTH}
      header={
        <ChatHeader
          me={me}
          agent={null}
          topInset={0}
          onPickAgent={() => {}}
          onPickServer={() => setServerSheet(true)}
          onSettings={() => router.push('/settings')}
        />
      }
    >
      <View style={styles.center}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
      {/* Auch während des Ladens erreichbar: Antwortet ein Server nicht, kann man zu einem anderen wechseln */}
      <ServerSheet visible={serverSheet} onClose={() => setServerSheet(false)} />
    </Screen>
  );
}

function AgentChat({ chat }: { chat: string }) {
  const api = useApi();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, font } = useTheme();
  const { me, refresh } = useMe();

  const messages = useActiveChat((c) => c.messages);
  const pending = useActiveChat((c) => c.pending);
  const notices = useActiveChat((c) => c.notices);
  const hasMore = useActiveChat((c) => c.hasMore);
  const awaiting = useActiveChat((c) => c.awaitingReplyAfter);

  const sync = useChatSync(api, chat);
  const { send, resend } = useSendText(api, chat);
  const lastSeen = usePreferences((p) => p.lastSeen);

  const listRef = useRef<FlashListRef<Row>>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const [agentSheet, setAgentSheet] = useState(false);
  const [serverSheet, setServerSheet] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [actionsFor, setActionsFor] = useState<Message | null>(null);
  const aiNotice = useAiNoticeNeeded();
  const demo = useIsDemo();

  const agent = me?.agents.find((a) => a.slug === chat) ?? (chat === me?.currentAgent?.slug ? me.currentAgent : null);
  const scope = useChatScope() ?? '';
  const otherUnread = !!me && hasUnread(me, scope, lastSeen, chat);

  // Was hier zu sehen ist, gilt als gelesen
  const lastMessageId = messages.at(-1)?.id;
  useEffect(() => {
    if (me) markSeen(scope, chat, lastMessageId);
  }, [me, scope, chat, lastMessageId]);

  const typing = pending.some((p) => p.status === 'sending') || awaiting !== null;
  const currentAgentName = agent?.name ?? null;

  const s = useChatStrings();
  // `s` als Abhängigkeit: Datumszeilen folgen einem Sprachwechsel.
  const rows = useMemo(
    () => buildRows({ messages, pending, notices, typing, typingAgentName: currentAgentName }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, pending, notices, typing, currentAgentName, s],
  );

  // Steht der Verlauf am Ende, bleibt er dort – auch wenn die letzte Antwort nach dem ersten Messen noch wächst
  // (Tabellen, Markdown, Quellen). Sonst bliebe ihr Ende unter dem Eingabefeld.
  // FlashLists eigenes Nachscrollen (autoscrollToBottomThreshold) endet einige Punkte zu früh, daher selbst.
  const atEndRef = useRef(true);
  const autoScrollUntil = useRef(0);
  const stickToEnd = useCallback((animated: boolean) => {
    atEndRef.current = true;
    autoScrollUntil.current = Date.now() + 800;
    listRef.current?.scrollToEnd({ animated });
  }, []);

  const scrollToEnd = useCallback(() => {
    requestAnimationFrame(() => stickToEnd(true));
  }, [stickToEnd]);

  // Beim ersten Anzeigen ans Ende springen (lange letzte Antworten werden erst nach dem Messen ganz sichtbar).
  const onListLoad = useCallback(() => {
    listRef.current?.scrollToEnd({ animated: false });
    setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 50);
  }, []);

  const onSend = useCallback(
    (text: string) => {
      send(text);
      scrollToEnd();
    },
    [send, scrollToEnd],
  );

  const onResend = useCallback(
    (clientId: string) => {
      resend(clientId);
      scrollToEnd();
    },
    [resend, scrollToEnd],
  );

  const onDiscard = useCallback((clientId: string) => useChatStore.getState().removePending(clientId), []);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Row>) => {
      switch (item.type) {
        case 'date':
          return <DateSeparator label={item.label} />;
        case 'notice':
          return <NoticeRow text={item.text} />;
        case 'typing':
          return <TypingIndicator agentName={item.agentName} />;
        case 'pending':
          return (
            <PendingBubble item={item.item} continued={item.continued} onResend={onResend} onDiscard={onDiscard} />
          );
        case 'message':
          return (
            <MessageBubble message={item.message} agentLabel={item.agentLabel} continued={item.continued} onActions={setActionsFor} />
          );
      }
    },
    [onResend, onDiscard],
  );

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const fromBottom = contentSize.height - contentOffset.y - layoutMeasurement.height;
    // während des eigenen Nachscrollens nicht als „vom Ende weggescrollt“ werten
    if (fromBottom < 48) atEndRef.current = true;
    else if (Date.now() > autoScrollUntil.current) atEndRef.current = false;
    setShowJump(fromBottom > Math.max(400, layoutMeasurement.height * 0.75));
  }, []);

  const onContentSizeChange = useCallback(() => {
    if (atEndRef.current) stickToEnd(false);
  }, [stickToEnd]);

  const hasAgent = !!agent;
  const empty = sync.initial === 'idle' && rows.length === 0;

  let body: React.ReactNode;
  if (sync.initial === 'loading' && messages.length === 0) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={colors.textMuted} />
      </View>
    );
  } else if (sync.initial === 'error' && messages.length === 0) {
    body = (
      <View style={styles.center}>
        <Text style={[font.body, { color: colors.textMuted, textAlign: 'center' }]}>{s.loadFailed}</Text>
        <Button title={s.retry} variant="secondary" icon="retry" onPress={sync.loadInitial} />
      </View>
    );
  } else if (empty) {
    body = <EmptyState agentName={currentAgentName} hasAgent={hasAgent || !me} onSuggestion={onSend} />;
  } else {
    body = (
      <FlashList
        ref={listRef}
        testID="chat-list"
        data={rows}
        renderItem={renderItem}
        keyExtractor={(r) => r.key}
        getItemType={(r) => (r.type === 'message' ? `message-${r.message.role}` : r.type)}
        maintainVisibleContentPosition={{ startRenderingFromBottom: true }}
        onLoad={onListLoad}
        onStartReached={sync.loadOlder}
        onStartReachedThreshold={0.5}
        ListHeaderComponent={<ListHeader
            state={sync.older}
            hasMore={hasMore}
            showBeginning={messages.length > 12}
            onRetry={sync.loadOlder}
          />}
        ListFooterComponent={<View style={styles.footer} />}
        renderScrollComponent={ChatScrollView}
        onScroll={onScroll}
        onContentSizeChange={onContentSizeChange}
        scrollEventThrottle={100}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        drawDistance={600}
      />
    );
  }

  return (
    <Screen
      padded={false}
      edges={['top', 'left', 'right']}
      maxWidth={CHAT_MAX_WIDTH}
      header={
        <ChatHeader
          me={me}
          agent={agent}
          unreadElsewhere={otherUnread}
          topInset={0}
          onPickAgent={() => {
            setAgentSheet(true);
            void refresh();
          }}
          onPickServer={() => setServerSheet(true)}
          onSettings={() => router.push('/settings')}
        />
      }
    >
      {demo ? <DemoBanner onPress={() => router.push('/settings')} /> : null}
      <View style={styles.listWrap}>
        {body}
        <ChatToast />
        {showJump && !empty ? (
          <View style={styles.jump}>
            <IconButton
              icon="arrow-down"
              variant="tinted"
              size="sm"
              accessibilityLabel={s.scrollToEnd}
              onPress={scrollToEnd}
            />
          </View>
        ) : null}
      </View>
      <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
        <Composer onSend={onSend} disabled={!!me && !hasAgent} bottomInset={insets.bottom} inputRef={inputRef} />
      </KeyboardStickyView>
      <AgentSheet visible={agentSheet} chat={chat} onClose={() => setAgentSheet(false)} />
      <ServerSheet visible={serverSheet} onClose={() => setServerSheet(false)} />
      <MessageActions key={actionsFor?.id ?? 'none'} message={actionsFor} onClose={() => setActionsFor(null)} />
      <AiNotice visible={aiNotice.needed} onAccept={aiNotice.accept} />
    </Screen>
  );
}

/** ScrollView der Liste: schiebt den Verlauf mit der Tastatur hoch (react-native-keyboard-controller). */
function ChatScrollView({ ref, ...props }: ScrollViewProps & { ref?: Ref<ScrollViewInstance> }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardChatScrollView
      ref={ref}
      automaticallyAdjustContentInsets={false}
      contentInsetAdjustmentBehavior="never"
      offset={insets.bottom}
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  listWrap: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  footer: { height: 8 },
  jump: { position: 'absolute', right: 12, bottom: 12 },
});
