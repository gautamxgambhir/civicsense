import { Sparkles, Undo2 } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SEVERITIES, SEVERITY_META } from '@/lib/domain/severity';
import type { Severity } from '@/lib/types';
import { useCategories } from '~/components/providers/useCategories';
import { useTheme } from '~/components/providers/ThemeProvider';
import { Button } from '~/components/ui/Button';
import { CategoryTile } from '~/components/ui/CategoryIcon';
import { TextField } from '~/components/ui/Field';
import { Skeleton } from '~/components/ui/States';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { refineDescription } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { radius, severityTone, space } from '~/lib/theme';
import type { Composer } from './useComposer';

/** Step 3: what is wrong, in the citizen's own words. AI can tidy it up, and it stays undoable. */
export function DetailsStep({ c, errors }: { c: Composer; errors: Record<string, string> }) {
  const toast = useToast();
  const { categories, loading } = useCategories();
  const [refining, setRefining] = useState(false);
  const [before, setBefore] = useState<string | null>(null);

  async function refine() {
    const original = c.description;
    setRefining(true);
    try {
      const res = await refineDescription({
        description: original, title: c.title, categorySlug: c.category || null, address: c.address, landmark: c.landmark,
        imagePaths: c.photos.filter((p) => p.status === 'done' && p.path).map((p) => p.path!).slice(0, 2),
      });
      setBefore(original);
      c.setDescription(String(res.text).slice(0, 5000));
      if (res.notCivic) toast('This may not be a public civic issue. Check before submitting.');
    } catch (err) {
      toast(friendlyError(err, 'Could not refine right now. Your text is unchanged.'), 'error');
    } finally {
      setRefining(false);
    }
  }

  return (
    <View style={{ gap: space.xl }}>
      <View style={{ gap: 6 }}>
        <Text variant="title" accessibilityRole="header">What is the problem?</Text>
        <Text variant="body" tone="secondary">Say what you saw, since when, and who it affects. Any language style is fine.</Text>
      </View>

      <View style={{ gap: space.sm }}>
        <TextField
          label="Description"
          multiline
          value={c.description}
          onChangeText={(t) => { c.setDescription(t); setBefore(null); }}
          maxLength={5000}
          counter
          error={errors.description}
          placeholder="e.g. bada gaddha hai road pe, 2 hafte se, bikes gir rahi hain raat ko"
        />
        <View style={styles.row}>
          <Button
            label={refining ? 'Refining' : 'Refine with AI'}
            icon={Sparkles}
            variant="tonal"
            size="sm"
            loading={refining}
            disabled={c.description.trim().length < 10}
            onPress={refine}
            accessibilityHint="Rewrites your description as a formal complaint. You can undo it."
          />
          {before !== null && !refining ? (
            <Button label="Undo" icon={Undo2} variant="ghost" size="sm" onPress={() => { c.setDescription(before); setBefore(null); }} />
          ) : null}
        </View>
        {before !== null && !refining ? <Text variant="small" tone="muted">Rewritten by AI. Check it still says what you meant.</Text> : null}
      </View>

      <View style={{ gap: space.sm }}>
        <Text variant="smallStrong">Category</Text>
        <Text variant="small" tone="muted">Not sure? Leave it. The assistant suggests one on the next step.</Text>
        {loading ? (
          <View style={styles.grid}>{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} width="48%" height={52} round={radius.control} />)}</View>
        ) : (
          <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Category">
            {categories.map((cat) => (
              <Choice key={cat.slug} selected={c.category === cat.slug} onPress={() => c.chooseCategory(cat.slug)} label={cat.name}>
                <CategoryTile icon={cat.icon} color={cat.color} size={30} />
              </Choice>
            ))}
          </View>
        )}
        {errors.category ? <Text variant="small" tone="danger">{errors.category}</Text> : null}
      </View>

      <SeverityPicker value={c.severity} onChange={(s) => c.chooseSeverity(s)} />
    </View>
  );
}

export function SeverityPicker({ value, onChange }: { value: Severity; onChange: (s: Severity) => void }) {
  const { colors, scheme } = useTheme();
  return (
    <View style={{ gap: space.sm }}>
      <Text variant="smallStrong">How serious is it?</Text>
      <View style={styles.severity} accessibilityRole="radiogroup" accessibilityLabel="Severity">
        {SEVERITIES.map((s) => {
          const on = value === s;
          const t = severityTone(s, scheme);
          return (
            <Pressable
              key={s}
              onPress={() => onChange(s)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${SEVERITY_META[s].label}: ${SEVERITY_META[s].hint}`}
              style={({ pressed }) => [
                styles.sev,
                { borderColor: on ? colors.accent : colors.border, backgroundColor: on ? colors.accentTint : pressed ? colors.pressed : colors.surface },
              ]}
            >
              <View style={[styles.dot, { backgroundColor: t.dot }]} />
              <Text variant="smallStrong" color={on ? colors.accentText : colors.text}>{SEVERITY_META[s].label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="small" tone="muted">{SEVERITY_META[value].hint}</Text>
    </View>
  );
}

function Choice({ selected, onPress, label, children }: { selected: boolean; onPress: () => void; label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.choice,
        { borderColor: selected ? colors.accent : colors.border, backgroundColor: selected ? colors.accentTint : pressed ? colors.pressed : colors.surface },
      ]}
    >
      {children}
      <Text variant="small" numberOfLines={2} style={{ flex: 1, fontWeight: selected ? '600' : '500' }} color={selected ? colors.accentText : colors.text}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.sm },
  choice: { width: '48.6%', flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.sm, paddingVertical: 6, borderRadius: radius.control, borderWidth: 1 },
  severity: { flexDirection: 'row', gap: space.sm },
  sev: { flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.control, borderWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
