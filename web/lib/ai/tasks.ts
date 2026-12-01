import 'server-only';
import { generateJson, type AIResult, type GeminiPart } from './gemini';
import {
  DuplicateRerankSchema, IntakeSchema, ModerationSchema, RefineSchema, ResolutionCheckSchema,
  type DuplicateRerank, type IntakeAnalysis, type Moderation, type Refine, type ResolutionCheck,
} from './schemas';
import type { Category, Subcategory } from '@/lib/types';

const GROUNDING_RULES = `Rules you must follow:
- Use ONLY facts present in the citizen's text or clearly visible in the photos. Never invent names, numbers, dates, causes or measurements.
- If a field cannot be determined from the input, return null (or an empty array).
- Do not include any personal data about people in your output.
- Output a single JSON object matching the requested shape. No markdown.`;

export interface IntakeInput {
  title: string;
  description: string;
  userCategory: string | null;
  categories: Category[];
  subcategories: Subcategory[];
  place: { address?: string | null; landmark?: string | null; locality?: string | null; city?: string | null; state?: string | null };
  images: { mimeType: string; base64: string }[];
}

/** Classification + structuring + quality hints + moderation + image analysis in one grounded call. */
export async function analyzeIntake(input: IntakeInput): Promise<AIResult<IntakeAnalysis>> {
  const categoryList = input.categories.map((c) => `${c.slug}: ${c.name} — ${c.description}`).join('\n');
  const subList = input.subcategories.map((s) => `${s.slug} (in ${s.category_slug}): ${s.name}`).join('\n');
  const prompt = `A citizen in India is reporting a civic issue on CivicSense.

Allowed categories (category_slug must be one of these slugs, or null):
${categoryList}

Allowed subcategories (subcategory_slug must be one of these or null, and must belong to the chosen category):
${subList}

Citizen input:
- Title: ${JSON.stringify(input.title || '')}
- Description: ${JSON.stringify(input.description || '')}
- Category chosen by citizen: ${JSON.stringify(input.userCategory)}
- Address: ${JSON.stringify(input.place.address ?? '')}; Landmark: ${JSON.stringify(input.place.landmark ?? '')}; Locality: ${JSON.stringify(input.place.locality ?? '')}; City: ${JSON.stringify(input.place.city ?? '')}; State: ${JSON.stringify(input.place.state ?? '')}
- Number of photos attached: ${input.images.length} (photos are attached in order, index starts at 0)

Return JSON with this shape:
{
  "is_civic_issue": boolean,                       // false if this is not a public civic/infrastructure problem
  "category_slug": string | null,
  "subcategory_slug": string | null,
  "category_confidence": number 0-1,
  "severity": "low" | "medium" | "high" | "critical",   // critical = immediate danger to life
  "urgency": "routine" | "soon" | "urgent" | "emergency",
  "severity_rationale": string,                    // one sentence grounded in the input
  "suggested_title": string,                       // <= 100 chars, factual, no exaggeration, in English
  "structured": {
    "what_happened": string | null,
    "where": string | null,                        // only from the given address/landmark/text
    "affected_infrastructure": string | null,
    "public_impact": string | null,
    "hazards": string[]
  },
  "image_findings": [ { "image_index": number, "observations": string[], "matches_description": boolean | null } ],
  "missing_information": string[],                 // short suggestions that would help the authority act, e.g. "Add the nearest landmark". Max 3. Empty if nothing important is missing.
  "moderation": { "verdict": "ok" | "spam" | "abusive" | "irrelevant" | "suspicious", "confidence": number 0-1, "reason": string }
}

${GROUNDING_RULES}`;

  const parts: GeminiPart[] = [
    ...input.images.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.base64 } })),
    { text: prompt },
  ];
  const result = await generateJson(IntakeSchema, parts, {
    system: 'You are a careful civic-infrastructure triage assistant for Indian municipalities. You classify and structure citizen reports without adding facts.',
  });
  if (!result.ok) return result;

  // Defensive post-validation against the live category model
  const slugs = new Set(input.categories.map((c) => c.slug));
  const data = { ...result.data };
  if (data.category_slug && !slugs.has(data.category_slug)) data.category_slug = null;
  const sub = input.subcategories.find((s) => s.slug === data.subcategory_slug);
  if (!sub || sub.category_slug !== data.category_slug) data.subcategory_slug = null;
  data.image_findings = data.image_findings.filter((f) => f.image_index < input.images.length);
  if (input.images.length === 0) data.image_findings = [];
  return { ...result, data };
}

/**
 * Rewrites the citizen's own words as a clear, formal complaint in English.
 * Same facts only: nothing is added that is not in the text, the given place, or clearly visible in the photos.
 */
export async function refineDescription(input: {
  description: string;
  title: string;
  categoryName: string | null;
  place: { address?: string | null; landmark?: string | null };
  images: { mimeType: string; base64: string }[];
}): Promise<AIResult<Refine>> {
  const prompt = `A citizen in India wrote this description of a civic problem, possibly in informal English, Hinglish or another mix of languages:
${JSON.stringify(input.description.slice(0, 3000))}

Context the citizen also gave: title ${JSON.stringify(input.title || '')}; category ${JSON.stringify(input.categoryName ?? '')}; address ${JSON.stringify(input.place.address ?? '')}; nearest landmark ${JSON.stringify(input.place.landmark ?? '')}.
${input.images.length ? `${input.images.length} photo(s) are attached. You may add what is CLEARLY visible in them (e.g. "the photo shows standing water around the pothole").` : 'No photos are attached.'}

Rewrite the description as a formal, polite complaint to a municipal authority, in clear English:
- First person ("I wish to report…"), 3 to 6 sentences, one paragraph.
- Keep every fact the citizen gave: what, where, since when, who is affected, any danger. Translate Hindi/Hinglish words (e.g. "gaddha" = pothole, "nala" = drain).
- Do not add a greeting, subject line, signature, name, phone number or request for a reference number.
- Do not exaggerate, and never invent sizes, dates, counts, causes or incidents that are not in the input.
- End with a short request to inspect and repair the problem.

Return JSON: { "formal_text": string, "not_a_civic_issue": boolean }
${GROUNDING_RULES}`;
  const parts: GeminiPart[] = [
    ...input.images.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.base64 } })),
    { text: prompt },
  ];
  return generateJson(RefineSchema, parts, {
    system: 'You turn citizens\' informal civic complaints into formal, accurate complaint text. You never add facts.',
    timeoutMs: 20000,
  });
}

export async function moderateText(text: string, context: 'comment' | 'report'): Promise<AIResult<Moderation>> {
  const prompt = `Classify this ${context} posted on a public civic-issue platform in India.
Text: ${JSON.stringify(text.slice(0, 3000))}

Return JSON: { "verdict": "ok" | "spam" | "abusive" | "irrelevant" | "suspicious", "confidence": number 0-1, "reason": string }
- "abusive": hate, threats, harassment, slurs, doxxing of private individuals.
- "spam": ads, promotions, links unrelated to the issue, repeated gibberish.
- "irrelevant": clearly not about civic matters (only for reports; comments discussing the issue are ok).
- Criticism of authorities or officials is allowed and is "ok".
${GROUNDING_RULES}`;
  return generateJson(ModerationSchema, [{ text: prompt }], {
    system: 'You are a fair content moderator. Strong criticism of public institutions is legitimate speech.',
    timeoutMs: 8000,
    preferFast: true,
  });
}

export async function rerankDuplicates(
  report: { title: string; description: string; category: string },
  candidates: { title: string; category: string; distance_m: number; status: string }[]
): Promise<AIResult<DuplicateRerank>> {
  const prompt = `New civic report:
Title: ${JSON.stringify(report.title)}
Description: ${JSON.stringify(report.description.slice(0, 800))}
Category: ${report.category}

Existing nearby reports (index: title | category | distance | status):
${candidates.map((c, i) => `${i}: ${JSON.stringify(c.title)} | ${c.category} | ${c.distance_m} m | ${c.status}`).join('\n')}

For each existing report decide whether it most likely describes the SAME physical problem as the new report.
Return JSON: { "matches": [ { "candidate_index": number, "same_issue": boolean, "confidence": number 0-1, "rationale": string } ] }
${GROUNDING_RULES}`;
  return generateJson(DuplicateRerankSchema, [{ text: prompt }], {
    system: 'You compare civic issue reports to detect duplicates. Be conservative: different problems at the same spot are not duplicates.',
    timeoutMs: 10000,
    preferFast: true,
  });
}

export async function checkResolution(input: {
  category: string;
  description: string;
  resolutionNote: string;
  before: { mimeType: string; base64: string }[];
  after: { mimeType: string; base64: string }[];
}): Promise<AIResult<ResolutionCheck>> {
  const parts: GeminiPart[] = [
    { text: `BEFORE photos (${input.before.length}):` },
    ...input.before.map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.base64 } })),
    { text: `AFTER photos (${input.after.length}):` },
    ...input.after.map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.base64 } })),
    {
      text: `Issue category: ${input.category}
Original description: ${JSON.stringify(input.description.slice(0, 600))}
Authority resolution note: ${JSON.stringify(input.resolutionNote.slice(0, 600))}

Assess ONLY from the photos whether the issue appears resolved. If photos are insufficient, use null.
Return JSON: { "appears_resolved": boolean | null, "confidence": number 0-1, "before_observations": string[], "after_observations": string[], "same_location_likely": boolean | null, "concerns": string[] }
${GROUNDING_RULES}`,
    },
  ];
  return generateJson(ResolutionCheckSchema, parts, {
    system: 'You give an advisory visual check of civic repair work. You never make the final decision.',
  });
}
