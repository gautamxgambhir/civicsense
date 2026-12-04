import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowBigUp, Building2, Check, ChevronDown, EyeOff, Info, Lightbulb, Sparkles, TriangleAlert } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, View } from 'react-native';
import { SEVERITY_META, URGENCIES, URGENCY_LABEL } from '@/lib/domain/severity';
import type { IntakeAnalysis } from '@/lib/ai/schemas';
import { useAuth } from '~/components/providers/AuthProvider';
import { useCategories } from '~/components/providers/useCategories';
import { useTheme } from '~/components/providers/ThemeProvider';
import { StatusBadge } from '~/components/ui/Badges';
import { Button } from '~/components/ui/Button';
import { CategoryTile } from '~/components/ui/CategoryIcon';
import { TextField } from '~/components/ui/Field';
import { Pill } from '~/components/ui/Pill';
import { Sheet, SheetOption } from '~/components/ui/Sheet';
import { Card, Notice, Section } from '~/components/ui/Surface';
import { Text } from '~/components/ui/Text';
import { useToast } from '~/components/ui/Toast';
import { previewRouting, runIntake, setInteraction } from '~/lib/data';
import { friendlyError } from '~/lib/errors';
import { radius, space } from '~/lib/theme';
import { SeverityPicker } from './DetailsStep';
import type { Composer } from './useComposer';

const SHOW_DUPLICATE = 0.55;

/** Step 4: the assistant's suggestions (the citizen decides), possible duplicates, final details, who it goes to. */
export function ReviewStep({ c, errors }: { c: Composer; errors: Record<string, string> }) {
  const { colors } = useTheme();
  const { user } = useAuth();
  const toast = useToast();
  const { categories, subcategories, bySlug } = useCategories();
  const [loading, setLoading] = useState(!c.intake);
  const [supported, setSupported] = useState<string[]>([]);
  const [picker, setPicker] = useState<'category' | 'type' | null>(null);

  // Run the assistant once per visit to this step (re-run if the person went back and changed things).
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    runIntake({
      title: c.title, description: c.description, categorySlug: c.category || null,
      imagePaths: c.photos.filter((p) => p.status === 'done' && p.path).map((p) => p.path!).slice(0, 3),
      location: c.location ? { latitude: c.location.latitude, longitude: c.location.longitude, address: c.address, landmark: c.landmark } : null,
    })
      .then((res) => {
        if (cancelled) return;
        c.setIntake(res);
        const a = res.analysis;
        // Pre-fill only what is empty; everything the citizen entered stays theirs.
        if (a) {
          if (!c.category && a.category_slug && bySlug(a.category_slug)) { c.chooseCategory(a.category_slug, 'ai_accepted'); if (a.subcategory_slug) c.setSubcategory(a.subcategory_slug); }
          if (!c.title.trim() && a.suggested_title) c.acceptTitle(a.suggested_title);
        }
      })
      .catch((err) => {
        if (!cancelled) c.setIntake({ analysisId: null, available: false, error: friendlyError(err, 'AI assistance is unavailable right now.'), analysis: null, duplicates: [] });
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const route = useQuery({
    queryKey: ['route-preview', c.location?.latitude, c.location?.longitude, c.category],
    queryFn: () => previewRouting(c.location!.latitude, c.location!.longitude, c.category),
    enabled: Boolean(c.location && c.category),
    staleTime: 10 * 60_000,
  });

  async function supportExisting(id: string) {
    if (!user) return;
    try {
      await setInteraction('report_supports', id, user.id, true);
      await setInteraction('report_follows', id, user.id, true);
      setSupported((s) => [...s, id]);
      toast('Added your support and followed that report', 'success');
    } catch (err) {
      toast(friendlyError(err), 'error');
    }
  }

  const a: IntakeAnalysis | null = c.intake?.analysis ?? null;
  const dupes = (c.intake?.duplicates ?? []).filter((d) => (d.score ?? 0) >= SHOW_DUPLICATE);
  const chosen = bySlug(c.category);
  const types = subcategories.filter((s) => s.category_slug === c.category);

  return (
    <View style={{ gap: space.lg }}>
      <View style={{ gap: 6 }}>
        <Text variant="title" accessibilityRole="header">Review and submit</Text>
        <Text variant="body" tone="secondary">Check the details. The assistant only suggests; you decide.</Text>
      </View>

      <Card>
        <View style={styles.head}>
          <Sparkles size={18} color={colors.accent} strokeWidth={2} />
          <Text variant="heading" style={{ flex: 1 }}>Report assistant</Text>
          <Text variant="caption" tone="muted">Suggestions only</Text>
        </View>
        <View style={{ marginTop: space.md, gap: space.md }} accessibilityLiveRegion="polite">
          {loading ? (
            <View style={styles.head}>
              <ActivityIndicator color={colors.accent} />
              <Text variant="small" tone="muted" style={{ flex: 1 }}>Checking your report, photos and nearby reports</Text>
            </View>
          ) : !a ? (
            <View style={styles.head}>
              <Info size={16} color={colors.textMuted} />
              <Text variant="small" tone="muted" style={{ flex: 1 }}>{c.intake?.error ?? 'No suggestions available. You can still submit.'}</Text>
            </View>
          ) : (
            <>
              {!a.is_civic_issue ? (
                <Notice tone="warning" icon={TriangleAlert}>This may not be a public civic issue. Reports about private disputes are usually not actionable by civic bodies.</Notice>
              ) : null}
              <Suggestion label="Category" suggested={bySlug(a.category_slug)?.name} current={chosen?.name ?? 'None'} confidence={a.category_confidence}
                applied={a.category_slug === c.category}
                onApply={() => { if (a.category_slug) { c.chooseCategory(a.category_slug, 'ai_accepted'); if (a.subcategory_slug) c.setSubcategory(a.subcategory_slug); } }} />
              <Suggestion label="Severity" suggested={SEVERITY_META[a.severity].label} current={SEVERITY_META[c.severity].label} note={a.severity_rationale}
                applied={a.severity === c.severity} onApply={() => { c.chooseSeverity(a.severity, 'ai_accepted'); c.setUrgency(a.urgency); }} />
              {a.suggested_title ? (
                <Suggestion label="Title" suggested={a.suggested_title} current={c.title || 'None'} applied={a.suggested_title === c.title} onApply={() => c.acceptTitle(a.suggested_title)} />
              ) : null}
              {a.image_findings.length > 0 ? (
                <View style={{ gap: 4 }}>
                  <Text variant="caption" tone="muted">Seen in your photos</Text>
                  {a.image_findings.flatMap((f) => f.observations.map((o, i) => <Text key={`${f.image_index}-${i}`} variant="small" tone="secondary">{o}</Text>))}
                  {a.image_findings.some((f) => f.matches_description === false) ? <Text variant="small" tone="warning">A photo may not match the description. Check it before submitting.</Text> : null}
                </View>
              ) : null}
              {a.missing_information.length > 0 ? (
                <Notice tone="info" icon={Lightbulb}>
                  <View style={{ gap: 4 }}>{a.missing_information.map((m, i) => <Text key={i} variant="small" tone="secondary">{m}</Text>)}</View>
                </Notice>
              ) : null}
              {a.moderation.verdict !== 'ok' && a.moderation.confidence >= 0.8 ? (
                <Text variant="small" tone="warning">This report may be held for a moderator before it appears publicly.</Text>
              ) : null}
            </>
          )}
        </View>
      </Card>

      {dupes.length > 0 ? (
        <Card style={{ backgroundColor: colors.warningTint, borderColor: colors.warningBorder }}>
          <Text variant="heading" color={colors.warning}>This may already be reported nearby</Text>
          <Text variant="small" tone="secondary" style={{ marginTop: 4 }}>Supporting an existing report adds weight to it. You can still submit yours if it is a different problem.</Text>
          <View style={{ gap: space.sm, marginTop: space.md }}>
            {dupes.map((d) => (
              <View key={d.id} style={[styles.dupe, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Pressable onPress={() => router.push(`/issue/${d.id}`)} accessibilityRole="link" style={{ flex: 1, gap: 4 }}>
                  <Text variant="smallStrong" numberOfLines={2}>{d.title}</Text>
                  <View style={styles.head}>
                    <StatusBadge status={d.status} />
                    <Text variant="caption" tone="muted">{d.distance_m} m away · {Math.round((d.score ?? 0) * 100)}% match</Text>
                  </View>
                </Pressable>
                <Button label={supported.includes(d.id) ? 'Supported' : 'Support'} icon={supported.includes(d.id) ? Check : ArrowBigUp} size="sm" variant="secondary"
                  disabled={supported.includes(d.id)} onPress={() => supportExisting(d.id)} />
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Section title="Final details">
        <View style={{ gap: space.lg }}>
          <TextField label="Title" value={c.title} onChangeText={c.setTitle} maxLength={140} error={errors.title}
            hint={c.sources.title === 'ai_accepted' ? 'Suggested by the assistant. Edit it as you like.' : 'A short summary people can scan'}
            placeholder="e.g. Deep pothole outside Andheri station east exit" />
          <SelectField label="Category" value={chosen?.name} placeholder="Choose a category" error={errors.category} onPress={() => setPicker('category')}
            leading={chosen ? <CategoryTile icon={chosen.icon} color={chosen.color} size={28} /> : undefined} />
          {types.length > 0 ? (
            <SelectField label="Type (optional)" value={types.find((t) => t.slug === c.subcategory)?.name} placeholder="Not specified" onPress={() => setPicker('type')} />
          ) : null}
          <SeverityPicker value={c.severity} onChange={(s) => c.chooseSeverity(s)} />
          <View style={{ gap: space.sm }}>
            <Text variant="smallStrong">Urgency</Text>
            <View style={styles.wrap}>
              {URGENCIES.map((u) => <Pill key={u} label={URGENCY_LABEL[u]} selected={c.urgency === u} onPress={() => c.setUrgency(u)} variant="sort" />)}
            </View>
          </View>
          <Pressable onPress={() => c.setAnonymous(!c.anonymous)} accessibilityRole="switch" accessibilityState={{ checked: c.anonymous }} style={styles.anon}>
            <EyeOff size={18} color={colors.textSecondary} strokeWidth={2} style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Post anonymously</Text>
              <Text variant="small" tone="muted">Your name is hidden from the public. You still get updates; moderators can see who reported it.</Text>
            </View>
            <Switch value={c.anonymous} onValueChange={c.setAnonymous} trackColor={{ true: colors.accent, false: colors.mutedStrong }} thumbColor={colors.surface} accessibilityLabel="Post anonymously" />
          </Pressable>
        </View>
      </Section>

      <Card>
        <View style={styles.head}>
          <Building2 size={18} color={colors.textMuted} strokeWidth={2} />
          <Text variant="heading">Where this goes</Text>
        </View>
        <View style={{ marginTop: space.sm, gap: 4 }}>
          {!c.category ? <Text variant="small" tone="muted">Choose a category to see the responsible authority.</Text>
            : route.isLoading ? <Text variant="small" tone="muted">Finding the responsible authority</Text>
              : !route.data?.route ? <Text variant="small" tone="muted">No civic body is registered for this place yet. Your report will still be public on CivicSense.</Text>
                : (
                  <>
                    <Text variant="bodyStrong">{route.data.route.authority.name}{route.data.route.department ? `, ${route.data.route.department}` : ''}</Text>
                    <Text variant="small" tone="muted">{route.data.route.explanation}</Text>
                    <Text variant="small" tone="secondary">
                      {route.data.route.channels.some((ch) => ch.direct)
                        ? 'CivicSense will submit this directly through the authority’s integration.'
                        : 'This authority has no direct integration. After you submit, CivicSense gives you a ready-to-file complaint and the official channel, then you add the reference number they issue.'}
                    </Text>
                  </>
                )}
        </View>
      </Card>

      <Text variant="small" tone="muted">By submitting you confirm this is a genuine civic issue and the photos are yours to share. Reports are public.</Text>

      <Sheet visible={picker === 'category'} onClose={() => setPicker(null)} title="Category">
        {categories.map((cat) => (
          <SheetOption key={cat.slug} label={cat.name} description={cat.description} selected={c.category === cat.slug}
            onPress={() => { c.chooseCategory(cat.slug); setPicker(null); }} />
        ))}
      </Sheet>
      <Sheet visible={picker === 'type'} onClose={() => setPicker(null)} title="Type">
        <SheetOption label="Not specified" selected={!c.subcategory} onPress={() => { c.setSubcategory(''); setPicker(null); }} />
        {types.map((t) => <SheetOption key={t.slug} label={t.name} selected={c.subcategory === t.slug} onPress={() => { c.setSubcategory(t.slug); setPicker(null); }} />)}
      </Sheet>
    </View>
  );
}

function Suggestion({ label, suggested, current, confidence, note, applied, onApply }: {
  label: string; suggested?: string | null; current: string; confidence?: number; note?: string; applied: boolean; onApply: () => void;
}) {
  const { colors } = useTheme();
  if (!suggested) return null;
  return (
    <View style={styles.suggestion}>
      <Text variant="caption" tone="muted" style={{ width: 64, paddingTop: 2 }}>{label}</Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="smallStrong" tone="accent">
          {suggested}{confidence != null ? <Text variant="caption" tone="muted">{`  ${Math.round(confidence * 100)}%`}</Text> : null}
        </Text>
        {note ? <Text variant="small" tone="muted">{note}</Text> : null}
        {!applied ? <Text variant="caption" tone="muted">Yours: {current}</Text> : null}
      </View>
      {applied ? (
        <View style={styles.applied}>
          <Check size={14} color={colors.success} strokeWidth={2.4} />
          <Text variant="caption" tone="success">Applied</Text>
        </View>
      ) : (
        <Button label="Use" size="sm" variant="secondary" onPress={onApply} accessibilityLabel={`Use suggested ${label.toLowerCase()}: ${suggested}`} />
      )}
    </View>
  );
}

/** A field that opens a list of choices in a sheet (no native dropdowns). */
function SelectField({ label, value, placeholder, error, onPress, leading }: { label: string; value?: string; placeholder: string; error?: string; onPress: () => void; leading?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="smallStrong">{label}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? placeholder}. Change`}
        style={({ pressed }) => [styles.select, { borderColor: error ? colors.danger : colors.border, backgroundColor: pressed ? colors.pressed : colors.surface }]}
      >
        {leading}
        <Text variant="body" tone={value ? 'primary' : 'disabled'} style={{ flex: 1 }} numberOfLines={1}>{value ?? placeholder}</Text>
        <ChevronDown size={18} color={colors.textMuted} strokeWidth={2} />
      </Pressable>
      {error ? <Text variant="small" tone="danger">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  suggestion: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  applied: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2 },
  dupe: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  anon: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  select: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.control, borderWidth: 1 },
});
