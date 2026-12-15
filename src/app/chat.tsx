import { FlashList, type FlashListRef, type ListRenderItemInfo } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react';
import {
  ActivityIndicator,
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
import { Composer } from '@/features/chat/components/Composer';
import { EmptyState } from '@/features/chat/components/EmptyState';
import { MessageActions } from '@/features/chat/components/MessageActions';
import { MessageBubble } from '@/features/chat/components/MessageBubble';
import { DateSeparator, ListHeader, NoticeRow, PendingBubble } from '@/features/chat/components/RowViews';
import { TypingIndicator } from '@/features/chat/components/TypingIndicator';
import type { Message } from '@/api/types';
import { AiNotice, useAiNoticeNeeded } from '@/features/chat/components/AiNotice';
import { buildRows, type Row } from '@/features/chat/rows';
import { useChatStore } from '@/features/chat/store';
import { chatStrings as s } from '@/features/chat/strings';
import { ChatToast } from '@/features/chat/toast';
import { useChatSync, useSendText } from '@/features/chat/useChat';
import { useMe } from '@/state/me';
import { useApi } from '@/state/session';
import { useTheme } from '@/theme';

/** Breite der Chat-Spalte auf Tablet und im Web. */
const CHAT_MAX_WIDTH = 820;

export default function ChatScreen() {
  const api = useApi();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, font } = useTheme();
  const { me, refresh } = useMe();

  const messages = useChatStore((st) => st.messages);
  const pending = useChatStore((st) => st.pending);
  const notices = useChatStore((st) => st.notices);
  const hasMore = useChatStore((st) => st.hasMore);
  const awaiting = useChatStore((st) => st.awaitingReplyAfter);

  const sync = useChatSync(api);
  const { send, resend } = useSendText(api);

  const listRef = useRef<FlashListRef<Row>>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const [agentSheet, setAgentSheet] = useState(false);
  const [showJump, setShowJump] = useState(false);
  const [actionsFor, setActionsFor] = useState<Message | null>(null);
  const aiNotice = useAiNoticeNeeded();

  useEffect(() => {
    if (!me) void refresh();
  }, [me, refresh]);

  const typing = pending.some((p) => p.status === 'sending') || awaiting !== null;
  const currentAgentName = me?.currentAgent?.name ?? null;

  const rows = useMemo(
    () => buildRows({ messages, pending, notices, typing, typingAgentName: currentAgentName }),
    [messages, pending, notices, typing, currentAgentName],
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

  const hasAgent = !!me?.currentAgent;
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
          topInset={0}
          onPickAgent={() => setAgentSheet(true)}
          onSettings={() => router.push('/settings')}
        />
      }
    >
      <View style={styles.listWrap}>
        {body}
        <ChatToast />
        {showJump && !empty ? (
          <View style={styles.jump}>
            <IconButton
              icon="arrow-down"
              variant="tinted"
              size="sm"
              accessibilityLabel="Zum Ende springen"
              onPress={scrollToEnd}
            />
          </View>
        ) : null}
      </View>
      <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
        <Composer onSend={onSend} disabled={!!me && !hasAgent} bottomInset={insets.bottom} inputRef={inputRef} />
      </KeyboardStickyView>
      <AgentSheet visible={agentSheet} onClose={() => setAgentSheet(false)} />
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
