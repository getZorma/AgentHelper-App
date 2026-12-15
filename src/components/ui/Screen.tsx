import { type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';

import { contentMaxWidth, useTheme } from '@/theme';

export type ScreenProps = {
  children: ReactNode;
  /** Inhalt scrollbar machen; fokussierte Eingabefelder bleiben über der Tastatur sichtbar. */
  scroll?: boolean;
  /** Seitlicher Standardabstand (16 pt). Standard: an. */
  padded?: boolean;
  /** Ränder, an denen der sichere Bereich (Notch, Home-Indikator) eingehalten wird. Standard: alle. */
  edges?: readonly Edge[];
  /** Feste Kopfzeile über dem Inhalt (scrollt nicht mit), z. B. `<Header />`. */
  header?: ReactNode;
  /** Feste Fußzeile unter dem Inhalt (scrollt nicht mit). */
  footer?: ReactNode;
  /**
   * Maximale Inhaltsbreite auf Tablet und im Web; der Inhalt wird mittig gesetzt.
   * `false` = volle Breite. Standard: 560.
   */
  maxWidth?: number | false;
  /** Hintergrundfarbe überschreiben. Standard: `colors.background`. */
  backgroundColor?: string;
  style?: StyleProp<ViewStyle>;
  /** Stil des inneren Inhaltscontainers. */
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
};

const ALL_EDGES: readonly Edge[] = ['top', 'right', 'bottom', 'left'];

/**
 * Rahmen jeder Seite: Hintergrund, sicherer Bereich, Inhaltsbreite. Für Seiten mit eigener Tastaturlogik
 * (Chat) `scroll` weglassen und `edges` ohne `bottom` setzen.
 */
export function Screen({
  children,
  scroll = false,
  padded = true,
  edges = ALL_EDGES,
  header,
  footer,
  maxWidth = contentMaxWidth,
  backgroundColor,
  style,
  contentStyle,
  testID,
}: ScreenProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  const safe = {
    paddingTop: edges.includes('top') ? insets.top : 0,
    paddingRight: edges.includes('right') ? insets.right : 0,
    paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
    paddingLeft: edges.includes('left') ? insets.left : 0,
  };

  const column: ViewStyle = {
    width: '100%',
    maxWidth: maxWidth === false ? undefined : maxWidth,
    alignSelf: 'center',
    paddingHorizontal: padded ? spacing.lg : 0,
  };

  return (
    <View testID={testID} style={[{ flex: 1, backgroundColor: backgroundColor ?? colors.background }, safe, style]}>
      {header ? <View style={[column, { paddingHorizontal: 0 }]}>{header}</View> : null}

      {scroll ? (
        <KeyboardAwareScrollView
          style={{ flex: 1 }}
          contentContainerStyle={[column, { flexGrow: 1 }, contentStyle]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          bottomOffset={spacing.xl}
          showsVerticalScrollIndicator={false}
        >
          {children}
        </KeyboardAwareScrollView>
      ) : (
        <View style={[column, { flex: 1 }, contentStyle]}>{children}</View>
      )}

      {footer ? <View style={column}>{footer}</View> : null}
    </View>
  );
}
