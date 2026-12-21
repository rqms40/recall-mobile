import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Glass, Tap, Txt, s, usePalette } from '../src/components/glass';
import { Sheet } from '../src/components/memories';
import { help, privacy } from '../src/content/guide';
import notices from '../src/content/notices.json';

function Notice({ entry }: { entry: (typeof notices)[number] }) {
  const [open, toggle] = useState(false);
  const p = usePalette();
  const Icon = open ? ChevronUp : ChevronDown;
  return (
    <Glass>
      <Tap
        style={[s.row, { padding: 16 }]}
        onPress={() => toggle(!open)}
        accessibilityState={{ expanded: open }}
        accessibilityLabel={entry.name}
        accessibilityHint={entry.detail}
      >
        <View style={[s.grow, { gap: 4 }]}>
          <Txt weight={700}>{entry.name}</Txt>
          <Txt size={14} color={p.muted}>
            {entry.detail}
          </Txt>
        </View>
        <Icon color={p.accent} size={20} />
      </Tap>
      {open && (
        <View style={[s.stack, { paddingHorizontal: 16, paddingBottom: 16 }]}>
          {entry.sections.map((part, i) => (
            <Txt selectable key={i} size={14} style={{ lineHeight: 22 }}>
              {part}
            </Txt>
          ))}
        </View>
      )}
    </Glass>
  );
}

export default function Guide() {
  const p = usePalette();
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  const article = topic === 'privacy' ? privacy : topic === 'licenses' ? undefined : help;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  return (
    <Sheet title={article?.title ?? 'Open-source licenses'} close={close}>
      <Txt color={p.muted} size={15} style={{ lineHeight: 23 }}>
        {article?.intro ?? 'Tap a name to read the license. All notices are saved in the app.'}
      </Txt>
      {article
        ? article.sections.map(([title, description]) => (
            <View style={{ gap: 6, paddingTop: 6 }} key={title}>
              <Txt weight={700} size={17} accessibilityRole="header">
                {title}
              </Txt>
              <Txt selectable style={{ lineHeight: 25 }}>
                {description}
              </Txt>
            </View>
          ))
        : notices.map((entry) => <Notice key={entry.name} entry={entry} />)}
    </Sheet>
  );
}
