import { Check } from 'lucide-react-native';
import { View } from 'react-native';
import { categories, toggleCategory, type Category } from '../domain/memory';
import { s, Tap, Txt, usePalette } from './glass';
import { radius } from './tokens';

export function CategoryChips({
  selected,
  onChange,
}: {
  selected: Category[];
  onChange: (selection: Category[]) => void;
}) {
  const p = usePalette();
  return (
    <View style={[s.row, { flexWrap: 'wrap', gap: 6 }]}>
      {categories.map((category) => {
        const checked = selected.includes(category);
        const only = checked && selected.length === 1;
        return (
          <Tap
            key={category}
            accessibilityRole="checkbox"
            accessibilityLabel={category}
            accessibilityState={{ checked, disabled: only }}
            accessibilityHint={
              only ? 'Choose another category before removing this one.' : undefined
            }
            disabled={only}
            onPress={() => onChange(toggleCategory(selected, category))}
            style={[
              s.row,
              s.center,
              {
                paddingHorizontal: 11,
                minHeight: 48,
                gap: 4,
                borderRadius: radius.control,
                backgroundColor: checked ? p.tint : p.panel,
                borderWidth: 1,
                borderColor: checked ? p.accent : p.edge,
              },
            ]}
          >
            {checked && <Check size={15} color={p.accent} />}
            <Txt size={14} weight={checked ? 700 : 600} color={checked ? p.accent : p.ink}>
              {category}
            </Txt>
          </Tap>
        );
      })}
    </View>
  );
}
