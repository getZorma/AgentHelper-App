/**
 * Markdown-Darstellung für Chat-Nachrichten.
 *
 * Parser: `marked` (nur der Lexer – reines JavaScript, gepflegt, GFM inkl. Tabellen/Aufgabenlisten).
 * Darstellung: eigene React-Native-Komponenten (kein HTML, keine WebView, keine nativen Zusatzmodule).
 */
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import * as WebBrowser from 'expo-web-browser';
import { Lexer, type Token, type Tokens } from 'marked';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View, type TextStyle } from 'react-native';

import { useTheme, type Theme } from '@/theme';

import { chatStrings as s } from './strings';

export type MarkdownTone = 'user' | 'assistant';

type Palette = {
  text: string;
  muted: string;
  link: string;
  codeBg: string;
  codeText: string;
  border: string;
  quote: string;
};

function palette(theme: Theme, tone: MarkdownTone): Palette {
  const c = theme.colors;
  if (tone === 'user') {
    return {
      text: c.onBubbleUser,
      muted: 'rgba(255,255,255,0.78)',
      link: c.onBubbleUser,
      codeBg: 'rgba(0,0,0,0.22)',
      codeText: c.onBubbleUser,
      border: 'rgba(255,255,255,0.35)',
      quote: 'rgba(255,255,255,0.55)',
    };
  }
  return {
    text: c.onBubbleAssistant,
    muted: c.textMuted,
    link: c.primaryText,
    codeBg: c.surfaceMuted,
    codeText: c.text,
    border: c.border,
    quote: c.borderStrong,
  };
}

/** Schemata, die ein Link in einer Antwort öffnen darf – alles andere (intent:, sms:, fremde App-Deeplinks …) bleibt Text. */
const SAFE_LINK = /^(https?:\/\/|mailto:|tel:)/i;

/** Öffnet Links: Webseiten im In-App-Browser, mailto:/tel: über das System, andere Schemata gar nicht. */
export async function openLink(href: string) {
  if (!SAFE_LINK.test(href.trim())) return;
  try {
    if (/^https?:\/\//i.test(href)) {
      if (Platform.OS === 'web') {
        window.open(href, '_blank', 'noopener');
        return;
      }
      await WebBrowser.openBrowserAsync(href);
    } else {
      await Linking.openURL(href);
    }
  } catch {
    // Link nicht zu öffnen – still ignorieren, die Nachricht bleibt lesbar.
  }
}

type Ctx = { p: Palette; theme: Theme; base: TextStyle };

// ---------------------------------------------------------------- Inline

function renderInline(tokens: Token[] | undefined, ctx: Ctx, keyPrefix = 'i'): ReactNode[] {
  if (!tokens) return [];
  return tokens.map((t, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (t.type) {
      case 'strong':
        return (
          <Text key={key} style={styles.strong}>
            {renderInline((t as Tokens.Strong).tokens, ctx, key)}
          </Text>
        );
      case 'em':
        return (
          <Text key={key} style={styles.em}>
            {renderInline((t as Tokens.Em).tokens, ctx, key)}
          </Text>
        );
      case 'del':
        return (
          <Text key={key} style={styles.del}>
            {renderInline((t as Tokens.Del).tokens, ctx, key)}
          </Text>
        );
      case 'codespan':
        return (
          <Text
            key={key}
            style={[ctx.theme.font.mono, { fontSize: 14.5, color: ctx.p.codeText, backgroundColor: ctx.p.codeBg }]}
          >
            {` ${(t as Tokens.Codespan).text} `}
          </Text>
        );
      case 'br':
        return '\n';
      case 'link': {
        const link = t as Tokens.Link;
        return (
          <Text
            key={key}
            accessibilityRole="link"
            style={[styles.link, { color: ctx.p.link }]}
            onPress={() => openLink(link.href)}
          >
            {renderInline(link.tokens, ctx, key)}
          </Text>
        );
      }
      case 'image': {
        const img = t as Tokens.Image;
        return (
          <Text
            key={key}
            accessibilityRole="link"
            style={[styles.link, { color: ctx.p.link }]}
            onPress={() => openLink(img.href)}
          >
            {img.text || img.href}
          </Text>
        );
      }
      case 'text': {
        const tt = t as Tokens.Text;
        if (tt.tokens && tt.tokens.length) {
          return <Fragment key={key}>{renderInline(tt.tokens, ctx, key)}</Fragment>;
        }
        return tt.text;
      }
      case 'escape':
      case 'html':
        return (t as Tokens.Escape).text;
      default:
        return 'text' in t && typeof t.text === 'string' ? t.text : t.raw;
    }
  });
}

// ---------------------------------------------------------------- Blöcke

function CodeBlock({ code, lang, ctx }: { code: string; lang?: string; ctx: Ctx }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);

  const copy = async () => {
    await Clipboard.setStringAsync(code);
    if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setCopied(true);
  };

  return (
    <View style={[styles.codeBlock, { backgroundColor: ctx.p.codeBg, borderRadius: ctx.theme.radius.sm }]}>
      <View style={styles.codeHeader}>
        <Text style={[ctx.theme.font.caption, { color: ctx.p.muted }]} numberOfLines={1}>
          {lang || 'Code'}
        </Text>
        <Pressable
          onPress={copy}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={s.copyCode}
          style={({ pressed }) => [styles.copyButton, pressed && { opacity: 0.6 }]}
        >
          <Text style={[ctx.theme.font.caption, { color: ctx.p.link, fontWeight: '600' }]}>
            {copied ? s.codeCopied : s.copyCode}
          </Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.codeScroll}>
        <Text selectable style={[ctx.theme.font.mono, { color: ctx.p.codeText }]}>
          {code}
        </Text>
      </ScrollView>
    </View>
  );
}

const headingSizes: Record<number, TextStyle> = {
  1: { fontSize: 21, lineHeight: 28, fontWeight: '700' },
  2: { fontSize: 19, lineHeight: 26, fontWeight: '700' },
  3: { fontSize: 17, lineHeight: 24, fontWeight: '700' },
};

function renderBlocks(tokens: Token[], ctx: Ctx, keyPrefix = 'b'): ReactNode[] {
  const out: ReactNode[] = [];
  tokens.forEach((t, i) => {
    const key = `${keyPrefix}-${i}`;
    switch (t.type) {
      case 'space':
      case 'def':
        return;
      case 'paragraph':
      case 'text': {
        const tt = t as Tokens.Paragraph | Tokens.Text;
        out.push(
          <Text key={key} style={ctx.base}>
            {tt.tokens ? renderInline(tt.tokens, ctx, key) : tt.text}
          </Text>,
        );
        return;
      }
      case 'heading': {
        const h = t as Tokens.Heading;
        out.push(
          <Text
            key={key}
            accessibilityRole="header"
            style={[ctx.base, headingSizes[h.depth] ?? { fontWeight: '700' }, styles.heading]}
          >
            {renderInline(h.tokens, ctx, key)}
          </Text>,
        );
        return;
      }
      case 'code': {
        const c = t as Tokens.Code;
        out.push(<CodeBlock key={key} code={c.text.replace(/\n+$/, '')} lang={c.lang} ctx={ctx} />);
        return;
      }
      case 'blockquote': {
        const q = t as Tokens.Blockquote;
        out.push(
          <View key={key} style={[styles.quote, { borderLeftColor: ctx.p.quote }]}>
            {renderBlocks(q.tokens, { ...ctx, base: { ...ctx.base, color: ctx.p.muted } }, key)}
          </View>,
        );
        return;
      }
      case 'list': {
        const l = t as Tokens.List;
        const start = typeof l.start === 'number' ? l.start : 1;
        out.push(
          <View key={key} style={styles.list}>
            {l.items.map((item, j) => {
              const marker = item.task ? (item.checked ? '☑' : '☐') : l.ordered ? `${start + j}.` : '•';
              return (
                <View key={`${key}-${j}`} style={styles.listItem}>
                  <Text style={[ctx.base, styles.listMarker, l.ordered && styles.listMarkerOrdered]}>{marker}</Text>
                  <View style={styles.listBody}>
                    {renderBlocks(
                      item.tokens.filter((x) => x.type !== 'checkbox'),
                      ctx,
                      `${key}-${j}`,
                    )}
                  </View>
                </View>
              );
            })}
          </View>,
        );
        return;
      }
      case 'hr':
        out.push(<View key={key} style={[styles.hr, { backgroundColor: ctx.p.border }]} />);
        return;
      case 'table': {
        const tb = t as Tokens.Table;
        const cell = (c: Tokens.TableCell, k: string, header: boolean) => (
          <View key={k} style={[styles.cell, { borderColor: ctx.p.border }]}>
            <Text
              style={[
                ctx.base,
                header && styles.strong,
                c.align ? { textAlign: c.align } : null,
              ]}
            >
              {renderInline(c.tokens, ctx, k)}
            </Text>
          </View>
        );
        out.push(
          <ScrollView key={key} horizontal showsHorizontalScrollIndicator={false}>
            <View style={[styles.table, { borderColor: ctx.p.border }]}>
              <View style={[styles.row, { backgroundColor: ctx.p.codeBg }]}>
                {tb.header.map((c, j) => cell(c, `${key}-h${j}`, true))}
              </View>
              {tb.rows.map((r, ri) => (
                <View key={`${key}-r${ri}`} style={styles.row}>
                  {r.map((c, j) => cell(c, `${key}-r${ri}-${j}`, false))}
                </View>
              ))}
            </View>
          </ScrollView>,
        );
        return;
      }
      case 'html':
        out.push(
          <Text key={key} style={ctx.base}>
            {(t as Tokens.HTML).text.replace(/<[^>]+>/g, '').trim()}
          </Text>,
        );
        return;
      default:
        if (t.raw.trim()) {
          out.push(
            <Text key={key} style={ctx.base}>
              {t.raw.trim()}
            </Text>,
          );
        }
    }
  });
  return out;
}

const lexCache = new Map<string, Token[]>();

/** Zerlegt Markdown (GFM, einfache Zeilenumbrüche bleiben erhalten – wie im Messenger). Mit kleinem Cache. */
export function lexMarkdown(text: string): Token[] {
  const hit = lexCache.get(text);
  if (hit) return hit;
  let tokens: Token[];
  try {
    tokens = Lexer.lex(text, { gfm: true, breaks: true });
  } catch {
    tokens = [{ type: 'paragraph', raw: text, text, tokens: [{ type: 'text', raw: text, text }] } as Token];
  }
  if (lexCache.size > 300) lexCache.delete(lexCache.keys().next().value as string);
  lexCache.set(text, tokens);
  return tokens;
}

export function Markdown({ text, tone }: { text: string; tone: MarkdownTone }) {
  const theme = useTheme();
  const tokens = useMemo(() => lexMarkdown(text), [text]);
  const p = palette(theme, tone);
  const ctx: Ctx = { p, theme, base: { ...theme.font.body, color: p.text } };
  return <View style={styles.root}>{renderBlocks(tokens, ctx)}</View>;
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  strong: { fontWeight: '700' },
  em: { fontStyle: 'italic' },
  del: { textDecorationLine: 'line-through' },
  link: { textDecorationLine: 'underline' },
  heading: { marginTop: 4 },
  codeBlock: { overflow: 'hidden' },
  codeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 6,
  },
  copyButton: { paddingVertical: 4, paddingLeft: 12 },
  codeScroll: { paddingHorizontal: 12, paddingTop: 4, paddingBottom: 10 },
  quote: { borderLeftWidth: 3, paddingLeft: 10, gap: 6 },
  list: { gap: 4 },
  listItem: { flexDirection: 'row' },
  listMarker: { width: 18 },
  listMarkerOrdered: { width: 26, fontVariant: ['tabular-nums'] },
  listBody: { flex: 1, gap: 4 },
  hr: { height: StyleSheet.hairlineWidth * 2, marginVertical: 4 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, overflow: 'hidden' },
  row: { flexDirection: 'row' },
  cell: {
    width: 150,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    margin: -StyleSheet.hairlineWidth / 2,
  },
});
