import { memo, useMemo } from 'react';
import { Platform, Text, View } from 'react-native';
import { formatChat, plainText } from '../ai/format-chat';
import { s, Txt, usePalette } from './glass';
import { radius, type } from './tokens';

const mono = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
export const FormattedReply = memo(function FormattedReply({
  text,
  busy = false,
}: {
  text: string;
  busy?: boolean;
}) {
  const p = usePalette();
  const blocks = useMemo(() => formatChat(text), [text]);
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={plainText(text)}
      accessibilityLiveRegion={busy ? 'none' : 'polite'}
      style={{ gap: 11 }}
    >
      {blocks.map((block, i) =>
        block.kind === 'code' ? (
          <View
            key={i}
            style={{ gap: 4, padding: 12, backgroundColor: p.tint, borderRadius: radius.control }}
          >
            {!!block.language && (
              <Txt color={p.muted} size={12}>
                {block.language}
              </Txt>
            )}
            <Txt
              selectable
              size={14}
              style={{ fontFamily: mono, lineHeight: 22, letterSpacing: 0 }}
            >
              {block.content}
            </Txt>
          </View>
        ) : (
          <View key={i} style={[s.row, { gap: 8, alignItems: 'flex-start' }]}>
            {block.kind === 'item' && (
              <Txt weight={700} color={p.accent} style={{ lineHeight: 26 }}>
                {block.prefix}
              </Txt>
            )}
            <Txt size={17} weight={500} style={[s.grow, { lineHeight: 26 }]}>
              {block.runs.map((run, j) => (
                <Text
                  key={j}
                  style={
                    run.kind === 'bold'
                      ? { fontFamily: type[700] }
                      : run.kind === 'italic'
                        ? { fontStyle: 'italic' }
                        : run.kind === 'code'
                          ? { fontFamily: mono, fontSize: 15, backgroundColor: p.tint }
                          : undefined
                  }
                >
                  {run.text}
                </Text>
              ))}
            </Txt>
          </View>
        ),
      )}
    </View>
  );
});
