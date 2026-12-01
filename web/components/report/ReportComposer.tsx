'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  AlertTriangle, ArrowLeft, ArrowUp, Building2, Check, ChevronRight, EyeOff, Info, Lightbulb, LocateFixed, MapPin, Sparkles, Undo2,
} from 'lucide-react';
import { useAuth } from '@/components/providers/AuthProvider';
import { useCategories } from '@/components/providers/CategoriesProvider';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { Select } from '@/components/ui/Select';
import { Field, Spinner, StatusBadge } from '@/components/ui/primitives';
import { PlaceSearch } from '@/components/location/PlaceSearch';
import { getPrecisePosition } from '@/components/location/useLocation';
import { ImageUploader, type UploadedImage } from './ImageUploader';
import { setInteraction } from '@/lib/data/client';
import { SEVERITIES, SEVERITY_META, URGENCIES, URGENCY_LABEL } from '@/lib/domain/severity';
import { DUPLICATE_SHOW_THRESHOLD } from '@/lib/domain/duplicates';
import { cn, errorMessage } from '@/lib/format';
import type { IntakeAnalysis } from '@/lib/ai/schemas';
import type { DuplicateCandidate, FieldSource, Severity, Urgency } from '@/lib/types';

const MapPicker = dynamic(() => import('@/components/location/MapPicker'), {
  ssr: false,
  loading: () => <div className="h-[260px] rounded-md bg-base-800 border border-border-default animate-pulse" />,
});

const DRAFT_KEY = 'civicsense:report-draft';
const INDIA_CENTER = { lat: 22.5, lng: 79 };

interface Loc { lat: number; lng: number; source: 'gps' | 'search' | 'manual' | 'map'; accuracyM?: number }
interface Place { displayName: string; city: string | null; state: string | null; locality: string | null; countryCode?: string | null }
interface Intake { analysisId: string | null; available: boolean; error: string | null; analysis: IntakeAnalysis | null; duplicates: DuplicateCandidate[] }
interface RoutePreview {
  route: null | {
    authority: { name: string; shortName: string; website: string | null; helpline: string | null; verified: boolean };
    department: string | null; matchedBy: string; explanation: string;
    channels: { label: string; method: string; direct: boolean }[];
  };
}

export function ReportComposer() {
  const { user } = useAuth();
  const { categories, subcategories, bySlug, loading: catsLoading } = useCategories();
  const router = useRouter();

  const [step, setStep] = useState<'details' | 'review'>('details');
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [loc, setLoc] = useState<Loc | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [address, setAddress] = useState('');
  const [addressTouched, setAddressTouched] = useState(false);
  const [landmark, setLandmark] = useState('');
  const [locating, setLocating] = useState(false);
  const [pickOnMap, setPickOnMap] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [urgency, setUrgency] = useState<Urgency>('routine');
  const [anonymous, setAnonymous] = useState(false);
  const [sources, setSources] = useState<{ category: FieldSource; severity: FieldSource; title: FieldSource }>({ category: 'user', severity: 'user', title: 'user' });

  const [refining, setRefining] = useState(false);
  const [beforeRefine, setBeforeRefine] = useState<string | null>(null);
  const [intake, setIntake] = useState<Intake | null>(null);
  const [intakeLoading, setIntakeLoading] = useState(false);
  const [preview, setPreview] = useState<RoutePreview | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [supportedDupes, setSupportedDupes] = useState<string[]>([]);
  const restored = useRef(false);

  // Restore / persist text draft on this device
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null');
      if (d) {
        setTitle(d.title ?? ''); setDescription(d.description ?? ''); setCategory(d.category ?? '');
        setSeverity(d.severity ?? 'medium'); setLandmark(d.landmark ?? '');
      }
    } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ title, description, category, severity, landmark })); } catch { /* ignore */ }
    }, 500);
    return () => clearTimeout(t);
  }, [title, description, category, severity, landmark]);

  // Reverse geocode the pin
  useEffect(() => {
    if (!loc) return;
    const t = setTimeout(async () => {
      setPlaceError(null);
      try {
        const res = await fetch(`/api/geo/reverse?lat=${loc.lat}&lng=${loc.lng}`);
        const json = await res.json();
        if (!res.ok) throw new Error(json.error);
        if (json.place) {
          setPlace(json.place);
          if (!addressTouched) setAddress(json.place.displayName.split(',').slice(0, 4).join(',').trim());
          if (json.place.countryCode && json.place.countryCode !== 'in') setPlaceError('This location is outside India. CivicSense currently covers India only.');
        }
      } catch (err) {
        setPlaceError((err as Error).message || 'Address lookup failed — type the address yourself.');
      }
    }, 600);
    return () => clearTimeout(t);
  }, [loc, addressTouched]);

  const onMapChange = useCallback((lat: number, lng: number) => setLoc({ lat, lng, source: 'map' }), []);

  async function useGps() {
    setLocating(true);
    try {
      const pos = await getPrecisePosition();
      setLoc({ lat: pos.coords.latitude, lng: pos.coords.longitude, source: 'gps', accuracyM: Math.round(pos.coords.accuracy) });
      if (pos.coords.accuracy > 150) toast('Your location is approximate. Drag the pin to the exact spot.', { icon: 'ℹ️' });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLocating(false);
    }
  }

  const uploading = images.some((i) => i.status === 'processing' || i.status === 'uploading');
  const failedUploads = images.some((i) => i.status === 'error');
  const chosenCategory = bySlug(category);
  const subOptions = useMemo(() => subcategories.filter((s) => s.category_slug === category), [subcategories, category]);

  function validateDetails(): boolean {
    const e: Record<string, string> = {};
    if (!loc) e.location = 'Set the location: use your current location, search, or drop a pin.';
    if (description.trim().length < 20) e.description = 'Describe the issue in at least 20 characters.';
    if (placeError?.includes('outside India')) e.location = placeError;
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  /** "Refine with AI": rewrite the description as a formal complaint; the original stays one click away. */
  async function refine() {
    const original = description;
    setRefining(true);
    try {
      const res = await fetch('/api/ai/refine', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          description: original, title, categorySlug: category || null, address, landmark,
          imagePaths: images.filter((i) => i.path).map((i) => i.path).slice(0, 2),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setBeforeRefine(original);
      setDescription(String(json.text).slice(0, 5000));
      if (json.notCivic) toast('This may not be a public civic issue. Check before submitting.', { icon: 'ℹ️' });
    } catch (err) {
      toast.error(errorMessage(err, 'Could not refine right now. Your text is unchanged.'));
    } finally {
      setRefining(false);
    }
  }

  function undoRefine() {
    if (beforeRefine === null) return;
    setDescription(beforeRefine);
    setBeforeRefine(null);
  }

  async function goToReview() {
    if (!validateDetails()) return;
    if (uploading) {
      toast('Waiting for photos to finish uploading…');
      return;
    }
    setStep('review');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setIntakeLoading(true);
    setIntake(null);
    try {
      const res = await fetch('/api/ai/intake', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title, description, categorySlug: category || null,
          imagePaths: images.filter((i) => i.path).map((i) => i.path).slice(0, 3),
          location: loc ? { latitude: loc.lat, longitude: loc.lng, address, landmark } : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setIntake(json);
      const a: IntakeAnalysis | null = json.analysis;
      // Pre-fill only empty fields; the citizen stays in control of everything they entered.
      if (a) {
        if (!category && a.category_slug) { setCategory(a.category_slug); setSources((s) => ({ ...s, category: 'ai_accepted' })); setSubcategory(a.subcategory_slug ?? ''); }
        if (!title.trim() && a.suggested_title) { setTitle(a.suggested_title); setSources((s) => ({ ...s, title: 'ai_accepted' })); }
      }
    } catch (err) {
      setIntake({ analysisId: null, available: false, error: errorMessage(err, 'AI assistance is unavailable right now.'), analysis: null, duplicates: [] });
    } finally {
      setIntakeLoading(false);
    }
  }

  // Routing preview for the chosen category + location
  useEffect(() => {
    if (step !== 'review' || !loc || !category) return;
    let cancelled = false;
    fetch(`/api/authority/preview?lat=${loc.lat}&lng=${loc.lng}&category=${category}`)
      .then((r) => r.json())
      .then((j) => !cancelled && setPreview(j))
      .catch(() => !cancelled && setPreview(null));
    return () => { cancelled = true; };
  }, [step, loc, category]);

  async function supportExisting(id: string) {
    if (!user) return;
    try {
      await setInteraction('report_supports', id, user.id, true);
      await setInteraction('report_follows', id, user.id, true);
      setSupportedDupes((s) => [...s, id]);
      toast.success('Added your support and followed that report');
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  async function submit() {
    const e: Record<string, string> = {};
    if (title.trim().length < 8) e.title = 'Add a clear title (at least 8 characters).';
    if (!category) e.category = 'Choose a category.';
    if (!loc) e.location = 'Location is required.';
    setErrors(e);
    if (Object.keys(e).length) return;
    if (failedUploads) {
      toast.error('Remove or retry the photos that failed to upload.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(), description: description.trim(), categorySlug: category,
          subcategorySlug: subcategory || null, severity, urgency, sources, isAnonymous: anonymous,
          location: { latitude: loc!.lat, longitude: loc!.lng, source: loc!.source, accuracyM: loc!.accuracyM, address: address.trim(), landmark: landmark.trim() },
          images: images.filter((i) => i.status === 'done' && i.path).map((i) => ({
            path: i.path, mimeType: i.mimeType, sizeBytes: i.sizeBytes, width: i.width, height: i.height, blurDataUrl: i.blurDataUrl,
          })),
          analysisId: intake?.analysisId ?? null,
          acknowledgedDuplicateIds: (intake?.duplicates ?? []).filter((d) => (d.score ?? 0) >= DUPLICATE_SHOW_THRESHOLD).map((d) => d.id),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not submit your report.');
      localStorage.removeItem(DRAFT_KEY);
      toast.success(json.moderationState === 'visible' ? `Report ${json.publicCode} is live` : `Report ${json.publicCode} submitted — waiting for moderator review`);
      router.push(`/issues/${json.id}?new=1`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not submit your report.'));
      setSubmitting(false);
    }
  }

  if (!user) return null;
  const a = intake?.analysis ?? null;
  const visibleDupes = (intake?.duplicates ?? []).filter((d) => (d.score ?? 0) >= DUPLICATE_SHOW_THRESHOLD);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-text-muted" aria-label="Progress">
        <span className={cn('px-2 py-0.5 rounded', step === 'details' ? 'bg-civic-400/10 text-text-primary font-medium ring-1 ring-civic-400/30' : 'text-text-secondary')}>1 · Details</span>
        <ChevronRight className="w-3 h-3" aria-hidden />
        <span className={cn('px-2 py-0.5 rounded', step === 'review' ? 'bg-civic-400/10 text-text-primary font-medium ring-1 ring-civic-400/30' : '')}>2 · Review & submit</span>
      </div>

      {step === 'details' && (
        <>
          <Section title="Photos" hint="Clear photos help the authority act faster. Optional, but strongly recommended.">
            <ImageUploader userId={user.id} images={images} onChange={setImages} />
          </Section>

          <Section title="Location" hint="Where exactly is the problem? Drag the pin to the precise spot.">
            <div className="flex flex-wrap gap-2 mb-3">
              <button type="button" className="btn-outline-sm" onClick={useGps} disabled={locating}>
                {locating ? <Spinner /> : <LocateFixed className="w-3.5 h-3.5" />} Use current location
              </button>
              {!loc && (
                <button type="button" className="btn-ghost-sm" onClick={() => setPickOnMap(true)}><MapPin className="w-3.5 h-3.5" /> Pick on map</button>
              )}
            </div>
            <PlaceSearch near={loc ? { lat: loc.lat, lng: loc.lng } : null} onPick={(p) => setLoc({ lat: p.latitude, lng: p.longitude, source: 'search' })} />
            {(loc || pickOnMap) && (
              <div className="mt-3">
                <MapPicker lat={loc?.lat ?? INDIA_CENTER.lat} lng={loc?.lng ?? INDIA_CENTER.lng} onChange={onMapChange} />
                <p className="text-[11px] text-text-muted mt-1.5">
                  {loc ? <>Pin at {loc.lat.toFixed(5)}, {loc.lng.toFixed(5)}{loc.accuracyM ? ` · GPS accuracy ±${loc.accuracyM} m` : ''}. Tap the map or drag the pin to adjust.</> : 'Tap the map to drop a pin.'}
                </p>
              </div>
            )}
            {errors.location && <p className="text-xs text-red-600 dark:text-red-400 mt-2" role="alert">{errors.location}</p>}
            {placeError && !errors.location && <p className="text-xs text-amber-700 dark:text-amber-300 mt-2">{placeError}</p>}
            {loc && (
              <div className="grid sm:grid-cols-2 gap-3 mt-3">
                <Field label="Address" htmlFor="address" hint={place ? `${[place.locality, place.city, place.state].filter(Boolean).join(', ')}` : undefined}>
                  <input id="address" className="input" value={address} maxLength={400} onChange={(e) => { setAddress(e.target.value); setAddressTouched(true); }} placeholder="Street / area" />
                </Field>
                <Field label="Nearest landmark" htmlFor="landmark" hint="Shop, school, bus stop… helps crews find it">
                  <input id="landmark" className="input" value={landmark} maxLength={200} onChange={(e) => setLandmark(e.target.value)} placeholder="e.g. opposite City Hospital gate" />
                </Field>
              </div>
            )}
          </Section>

          <Section title="What’s the problem?">
            <div className="space-y-4">
              <Field label="Description" htmlFor="desc" error={errors.description} hint={`${description.trim().length}/5000 · what you saw, since when, who is affected`}>
                <div className="relative">
                  <textarea id="desc" className="textarea pb-12" rows={5} maxLength={5000} value={description} aria-busy={refining}
                    onChange={(e) => { setDescription(e.target.value); setBeforeRefine(null); }}
                    placeholder="Write it any way you like, in English or Hinglish. e.g. bada gaddha hai road pe, 2 hafte se, bikes gir rahi hain raat ko" />
                  <div className="absolute left-2 right-2 bottom-2 flex items-center gap-2">
                    <button type="button" onClick={refine} disabled={refining || description.trim().length < 10}
                      title={description.trim().length < 10 ? 'Write a few words first' : 'Rewrite as a formal complaint'}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-[13px] font-medium bg-civic-400/10 text-civic-400 hover:bg-civic-400/15 disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
                      {refining ? <Spinner /> : <Sparkles className="w-4 h-4" aria-hidden />}
                      {refining ? 'Refining…' : 'Refine with AI'}
                    </button>
                    {beforeRefine !== null && !refining && (
                      <button type="button" onClick={undoRefine} className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-[13px] font-medium text-text-secondary hover:bg-base-750 hover:text-text-primary">
                        <Undo2 className="w-4 h-4" aria-hidden /> Undo
                      </button>
                    )}
                    {beforeRefine !== null && !refining && (
                      <span className="ml-auto text-[11px] text-text-muted hidden sm:inline">Rewritten by AI · check it still says what you meant</span>
                    )}
                  </div>
                </div>
              </Field>
              <Field group label="Category" error={errors.category} hint="Not sure? Leave it — the assistant will suggest one in the next step.">
                {catsLoading ? <div className="h-20 bg-base-800 rounded animate-pulse" /> : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5" role="radiogroup" aria-label="Category">
                    {categories.map((c) => (
                      <button key={c.slug} type="button" role="radio" aria-checked={category === c.slug}
                        onClick={() => { setCategory(c.slug); setSubcategory(''); setSources((s) => ({ ...s, category: 'user' })); }}
                        className={cn('flex items-center gap-2 px-2.5 py-2 rounded border text-left text-xs', category === c.slug ? 'border-civic-400/60 bg-civic-400/10 text-text-primary' : 'border-border-default bg-base-800 text-text-secondary hover:border-border-strong')}>
                        <CategoryIcon icon={c.icon} color={c.color} /> <span className="truncate">{c.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </Field>
              <SeverityPicker value={severity} onChange={(s) => { setSeverity(s); setSources((x) => ({ ...x, severity: 'user' })); }} />
            </div>
          </Section>

          <div className="flex justify-end">
            <button type="button" className="btn-primary" onClick={goToReview} disabled={uploading}>
              {uploading ? <><Spinner /> Uploading photos…</> : <>Review report <ChevronRight className="w-4 h-4" /></>}
            </button>
          </div>
        </>
      )}

      {step === 'review' && (
        <>
          <button type="button" className="btn-ghost-sm" onClick={() => setStep('details')}><ArrowLeft className="w-3.5 h-3.5" /> Back to details</button>

          {/* AI assistance */}
          <section className="card overflow-hidden" aria-live="polite">
            <div className="px-4 py-2.5 border-b border-border-subtle flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="w-4 h-4 text-civic-400" aria-hidden /> Report assistant
              <span className="ml-auto text-[10px] font-normal text-text-muted">Suggestions only · you decide</span>
            </div>
            <div className="p-4 space-y-3 text-sm">
              {intakeLoading ? (
                <div className="flex items-center gap-2 text-text-muted"><Spinner /> Checking your report, photos and nearby reports…</div>
              ) : !intake ? null : !intake.available || !a ? (
                <p className="text-text-muted flex items-start gap-2"><Info className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden />{intake.error ?? 'No suggestions available.'}</p>
              ) : (
                <>
                  {!a.is_civic_issue && (
                    <p className="flex items-start gap-2 text-amber-700 dark:text-amber-300"><AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" aria-hidden />This may not be a public civic issue. Reports about private disputes are usually not actionable by civic bodies.</p>
                  )}
                  <Suggestion label="Category" current={chosenCategory?.name ?? '—'} suggested={bySlug(a.category_slug)?.name} confidence={a.category_confidence}
                    applied={a.category_slug === category}
                    onApply={() => { if (a.category_slug) { setCategory(a.category_slug); setSubcategory(a.subcategory_slug ?? ''); setSources((s) => ({ ...s, category: 'ai_accepted' })); } }} />
                  <Suggestion label="Severity" current={SEVERITY_META[severity].label} suggested={SEVERITY_META[a.severity].label} note={a.severity_rationale}
                    applied={a.severity === severity}
                    onApply={() => { setSeverity(a.severity); setUrgency(a.urgency); setSources((s) => ({ ...s, severity: 'ai_accepted' })); }} />
                  {a.suggested_title && (
                    <Suggestion label="Title" current={title || '—'} suggested={a.suggested_title} applied={a.suggested_title === title}
                      onApply={() => { setTitle(a.suggested_title); setSources((s) => ({ ...s, title: 'ai_accepted' })); }} />
                  )}
                  {a.image_findings.length > 0 && (
                    <div className="text-xs text-text-secondary">
                      <div className="font-semibold text-text-muted uppercase tracking-wide text-[10px] mb-1">Seen in your photos</div>
                      <ul className="list-disc pl-4 space-y-0.5">
                        {a.image_findings.flatMap((f) => f.observations.map((o, i) => <li key={`${f.image_index}-${i}`}>{o}</li>))}
                      </ul>
                      {a.image_findings.some((f) => f.matches_description === false) && <p className="text-amber-700 dark:text-amber-300 mt-1">A photo may not match the description — double-check before submitting.</p>}
                    </div>
                  )}
                  {a.missing_information.length > 0 && (
                    <div className="rounded border border-sky-500/25 bg-sky-500/5 p-3 text-xs text-sky-700 dark:text-sky-200 space-y-1">
                      {a.missing_information.map((m, i) => <p key={i} className="flex gap-2"><Lightbulb className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" aria-hidden />{m}</p>)}
                    </div>
                  )}
                  {a.moderation.verdict !== 'ok' && a.moderation.confidence >= 0.8 && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">This report may be held for moderator review before it appears publicly ({a.moderation.verdict}).</p>
                  )}
                </>
              )}
            </div>
          </section>

          {visibleDupes.length > 0 && (
            <section className="bg-amber-500/5 border border-amber-500/30 rounded-md p-4">
              <h2 className="text-sm font-semibold text-amber-700 dark:text-amber-200">This may already be reported nearby</h2>
              <p className="text-xs text-text-muted mt-0.5">Supporting an existing report adds weight to it. You can still submit yours if it is a different problem.</p>
              <ul className="mt-3 space-y-2">
                {visibleDupes.map((d) => (
                  <li key={d.id} className="flex items-start gap-3 card p-2.5">
                    <div className="flex-1 min-w-0">
                      <Link href={`/issues/${d.id}`} target="_blank" className="text-sm font-medium hover:text-civic-300 line-clamp-1">{d.title}</Link>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-text-muted mt-1">
                        <StatusBadge status={d.status} /> <span>{d.distance_m} m away</span> <span>· {Math.round((d.score ?? 0) * 100)}% match</span> <span>· {d.support_count} supporters</span>
                      </div>
                      {d.ai_rationale && <p className="text-[11px] text-text-muted mt-1 italic">{d.ai_rationale}</p>}
                    </div>
                    <button type="button" className="btn-outline-sm flex-shrink-0" disabled={supportedDupes.includes(d.id)} onClick={() => supportExisting(d.id)}>
                      {supportedDupes.includes(d.id) ? <><Check className="w-3.5 h-3.5" /> Supported</> : <><ArrowUp className="w-3.5 h-3.5" /> Support</>}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Section title="Final details">
            <div className="space-y-4">
              <Field label="Title" htmlFor="title" error={errors.title} hint={sources.title === 'ai_accepted' ? 'Suggested by the assistant — edit freely' : undefined}>
                <input id="title" className="input" value={title} maxLength={140} onChange={(e) => { setTitle(e.target.value); setSources((s) => ({ ...s, title: s.title === 'user' ? 'user' : 'ai_edited' })); }} placeholder="Short summary, e.g. Deep pothole outside Andheri station east exit" />
              </Field>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label="Category" htmlFor="final-category" error={errors.category}>
                  <Select id="final-category" value={category} placeholder="Choose a category"
                    onChange={(v) => { setCategory(v); setSubcategory(''); setSources((s) => ({ ...s, category: s.category === 'user' ? 'user' : 'ai_edited' })); }}
                    options={categories.map((c) => ({ value: c.slug, label: c.name, icon: <CategoryIcon icon={c.icon} color={c.color} /> }))} />
                </Field>
                <Field label="Type (optional)" htmlFor="final-subcategory">
                  <Select id="final-subcategory" value={subcategory} onChange={setSubcategory} disabled={subOptions.length === 0}
                    placeholder={subOptions.length === 0 ? 'No types for this category' : 'Choose a type'}
                    options={[{ value: '', label: 'Not specified' }, ...subOptions.map((s) => ({ value: s.slug, label: s.name }))]} />
                </Field>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <SeverityPicker value={severity} onChange={(s) => { setSeverity(s); setSources((x) => ({ ...x, severity: x.severity === 'user' ? 'user' : 'ai_edited' })); }} compact />
                <Field label="Urgency" htmlFor="final-urgency">
                  <Select<Urgency> id="final-urgency" value={urgency} onChange={setUrgency}
                    options={URGENCIES.map((u) => ({ value: u, label: URGENCY_LABEL[u] }))} />
                </Field>
              </div>
              <label className="flex items-start gap-3 text-sm cursor-pointer">
                <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="mt-1 accent-civic-400" />
                <span>
                  <span className="flex items-center gap-1.5 font-medium"><EyeOff className="w-3.5 h-3.5" aria-hidden /> Post anonymously</span>
                  <span className="block text-xs text-text-muted">Your name is hidden from the public. You still receive updates; moderators can see who reported it.</span>
                </span>
              </label>
            </div>
          </Section>

          <section className="card p-4">
            <h2 className="text-sm font-semibold flex items-center gap-2"><Building2 className="w-4 h-4 text-text-muted" aria-hidden /> Where this goes</h2>
            {!category ? <p className="text-xs text-text-muted mt-1">Choose a category to see the responsible authority.</p>
              : !preview ? <p className="text-xs text-text-muted mt-1 flex items-center gap-2"><Spinner /> Finding the responsible authority…</p>
                : !preview.route ? <p className="text-xs text-text-muted mt-1">No civic body is registered for this location yet. Your report will still be public on CivicSense.</p>
                  : (
                    <div className="mt-2 text-sm space-y-1.5">
                      <p><span className="font-semibold">{preview.route.authority.name}</span>{preview.route.department ? <span className="text-text-muted"> · {preview.route.department}</span> : null}</p>
                      <p className="text-xs text-text-muted">{preview.route.explanation}</p>
                      <p className="text-xs text-text-secondary">
                        {preview.route.channels.some((c) => c.direct)
                          ? 'CivicSense will submit this directly through the authority’s integration.'
                          : 'This authority has no direct integration. After submitting, CivicSense gives you a ready-to-file complaint and the official channel — then you add the reference number they issue.'}
                      </p>
                    </div>
                  )}
          </section>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
            <p className="text-[11px] text-text-muted sm:max-w-sm">By submitting you confirm this is a genuine civic issue and the photos are yours to share. Reports are public.</p>
            <button type="button" className="btn-primary" onClick={submit} disabled={submitting || uploading}>
              {submitting ? <><Spinner /> Submitting…</> : 'Submit report'}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {hint && <p className="text-xs text-text-muted mt-0.5 mb-3">{hint}</p>}
      {!hint && <div className="h-3" />}
      {children}
    </section>
  );
}

function SeverityPicker({ value, onChange, compact }: { value: Severity; onChange: (s: Severity) => void; compact?: boolean }) {
  return (
    <Field group label="Severity" hint={compact ? undefined : SEVERITY_META[value].hint}>
      <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Severity">
        {SEVERITIES.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={value === s} onClick={() => onChange(s)} title={SEVERITY_META[s].hint}
            className={cn('flex items-center justify-center gap-1.5 py-1.5 rounded border text-xs', value === s ? 'border-civic-400/60 bg-civic-400/10 text-text-primary' : 'border-border-default bg-base-850 text-text-secondary hover:border-border-strong')}>
            <span className={cn('w-1.5 h-1.5 rounded-full', SEVERITY_META[s].dot)} aria-hidden /> {SEVERITY_META[s].label}
          </button>
        ))}
      </div>
    </Field>
  );
}

function Suggestion({ label, current, suggested, confidence, note, applied, onApply }: {
  label: string; current: string; suggested?: string | null; confidence?: number; note?: string; applied: boolean; onApply: () => void;
}) {
  if (!suggested) return null;
  return (
    <div className="flex items-start gap-3">
      <div className="w-16 flex-shrink-0 text-[10px] uppercase tracking-wide text-text-muted pt-0.5">{label}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm"><span className="text-civic-300">{suggested}</span>{confidence != null && <span className="text-[10px] text-text-muted font-mono ml-1.5">{Math.round(confidence * 100)}%</span>}</p>
        {note && <p className="text-xs text-text-muted">{note}</p>}
        {!applied && <p className="text-[11px] text-text-muted">Yours: {current}</p>}
      </div>
      {applied ? <span className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1 flex-shrink-0"><Check className="w-3 h-3" /> Applied</span>
        : <button type="button" onClick={onApply} className="btn-outline-sm flex-shrink-0">Use</button>}
    </div>
  );
}
