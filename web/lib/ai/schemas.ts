import { z } from 'zod';

const shortText = (max: number) => z.string().trim().max(max);

export const ModerationSchema = z.object({
  verdict: z.enum(['ok', 'spam', 'abusive', 'irrelevant', 'suspicious']),
  confidence: z.number().min(0).max(1),
  reason: shortText(300).default(''),
});
export type Moderation = z.infer<typeof ModerationSchema>;

/** A citizen's description rewritten as a formal complaint (same facts, clearer words). */
export const RefineSchema = z.object({
  formal_text: z.string().trim().min(20).max(3000),
  not_a_civic_issue: z.boolean().default(false),
});
export type Refine = z.infer<typeof RefineSchema>;

export const IntakeSchema = z.object({
  is_civic_issue: z.boolean(),
  category_slug: z.string().nullable(),
  subcategory_slug: z.string().nullable().default(null),
  category_confidence: z.number().min(0).max(1),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  urgency: z.enum(['routine', 'soon', 'urgent', 'emergency']),
  severity_rationale: shortText(400),
  suggested_title: shortText(140),
  structured: z.object({
    what_happened: shortText(500).nullable(),
    where: shortText(300).nullable(),
    affected_infrastructure: shortText(200).nullable(),
    public_impact: shortText(400).nullable(),
    hazards: z.array(shortText(120)).max(6).default([]),
  }),
  image_findings: z
    .array(
      z.object({
        image_index: z.number().int().min(0),
        observations: z.array(shortText(160)).max(6),
        matches_description: z.boolean().nullable(),
      })
    )
    .max(6)
    .default([]),
  missing_information: z.array(shortText(200)).max(5).default([]),
  moderation: ModerationSchema,
});
export type IntakeAnalysis = z.infer<typeof IntakeSchema>;

export const DuplicateRerankSchema = z.object({
  matches: z
    .array(
      z.object({
        candidate_index: z.number().int().min(0),
        same_issue: z.boolean(),
        confidence: z.number().min(0).max(1),
        rationale: shortText(240),
      })
    )
    .max(10),
});
export type DuplicateRerank = z.infer<typeof DuplicateRerankSchema>;

export const ResolutionCheckSchema = z.object({
  appears_resolved: z.boolean().nullable(),
  confidence: z.number().min(0).max(1),
  before_observations: z.array(shortText(160)).max(5),
  after_observations: z.array(shortText(160)).max(5),
  same_location_likely: z.boolean().nullable(),
  concerns: z.array(shortText(200)).max(5).default([]),
});
export type ResolutionCheck = z.infer<typeof ResolutionCheckSchema>;
