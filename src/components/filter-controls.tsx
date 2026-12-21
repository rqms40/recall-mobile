import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { Search, X, Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import { Glass, Tap, Txt, s, usePalette, inputColors } from './glass';
import { colors, radius } from './tokens';

export function SearchField({
  value,
  set,
  label = 'Search memories',
}: {
  value: string;
  set: (value: string) => void;
  label?: string;
}) {
  const p = usePalette();
  return (
    <Glass
      r={radius.control}
      style={[s.row, { paddingHorizontal: 14, minHeight: 50, boxShadow: 'none' }]}
    >
      <Search color={p.muted} size={19} />
      <TextInput
        style={[s.field, s.grow, { color: p.ink, minHeight: 48 }]}
        value={value}
        onChangeText={set}
        placeholder={label}
        importantForAutofill="no"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        accessibilityLabel={label}
        returnKeyType="search"
        placeholderTextColor={p.muted}
        {...inputColors(p)}
        cursorColor={p.accent}
        maxLength={1500}
      />
      {!!value && (
        <Tap
          onPress={() => set('')}
          accessibilityLabel="Clear search"
          style={[s.center, { minWidth: 48, minHeight: 48, marginRight: -9 }]}
        >
          <X size={20} color={p.ink} />
        </Tap>
      )}
    </Glass>
  );
}
export function Option({
  label,
  active = false,
  press,
  hint,
}: {
  label: string;
  active?: boolean;
  press: () => void;
  hint?: string;
}) {
  const p = usePalette();
  return (
    <Tap
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={press}
      style={[
        s.row,
        s.center,
        {
          minHeight: 48,
          minWidth: 48,
          maxWidth: '100%',
          borderRadius: radius.control,
          borderWidth: 1,
          borderColor: active ? colors.royal : p.edge,
          backgroundColor: active ? colors.royal : p.panel,
          paddingHorizontal: 13,
          paddingVertical: 8,
          gap: 5,
        },
      ]}
    >
      {active && <Check color="white" size={15} strokeWidth={2.6} />}
      <Txt size={14} weight={700} style={{ flexShrink: 1 }} color={active ? 'white' : p.ink}>
        {label}
      </Txt>
    </Tap>
  );
}
export function Options<T extends string>({
  values,
  selected,
  change,
  label = (v) => v,
}: {
  values: readonly T[];
  selected?: T | T[];
  change: (value: T) => void;
  label?: (value: T) => string;
}) {
  return (
    <View style={[s.row, { flexWrap: 'wrap', gap: 7 }]}>
      {values.map((v) => (
        <Option
          key={v}
          label={label(v)}
          active={Array.isArray(selected) ? selected.includes(v) : selected === v}
          press={() => change(v)}
        />
      ))}
    </View>
  );
}

export function FilterGroup({
  name,
  options,
  selection = [],
  set,
}: {
  name: string;
  options: string[];
  selection?: string[];
  set: (selection: string[]) => void;
}) {
  const p = usePalette();
  const [more, show] = useState(false);
  const [word, search] = useState('');
  const unique = [...new Set([...selection, ...options])];
  const filtered = more
    ? unique.filter((v) => v.toLowerCase().includes(word.trim().toLowerCase()))
    : unique.slice(0, Math.max(6, selection.length));
  const Arrow = more ? ChevronUp : ChevronDown;
  return (
    <View style={{ gap: 8 }}>
      <View style={s.spread}>
        <Txt accessibilityRole="header" weight={700} size={16}>
          {name}
        </Txt>
        {unique.length > 6 && (
          <Tap
            style={[s.row, { minHeight: 48, gap: 4 }]}
            onPress={() => show(!more)}
            accessibilityState={{ expanded: more }}
          >
            <Txt size={14} weight={600} color={p.accent}>
              {more ? 'Show less' : 'All ' + unique.length}
            </Txt>
            <Arrow color={p.accent} size={16} />
          </Tap>
        )}
      </View>
      {more && <SearchField value={word} set={search} label={'Find ' + name.toLowerCase()} />}
      {filtered.length ? (
        <Options
          values={filtered}
          selected={selection}
          change={(key) => set(toggle(selection, key))}
        />
      ) : (
        <Txt size={14} color={p.muted}>
          {unique.length
            ? 'No matches.'
            : name === 'Tags'
              ? 'Add #tags to a note to see them here.'
              : 'No ' + name.toLowerCase() + ' found in your notes yet.'}
        </Txt>
      )}
    </View>
  );
}
export function toggle<T>(all: T[] | undefined, value: T) {
  return all?.includes(value) ? all.filter((v) => v !== value) : [...(all ?? []), value];
}
