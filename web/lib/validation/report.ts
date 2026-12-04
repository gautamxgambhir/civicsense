import { z } from 'zod';

const uuid = z.string().uuid();
const sources = z.enum(['user', 'ai_accepted', 'ai_edited']);

/** Evidence uploaded by the reporter: evidence/{userId}/{uuid}.{jpg|png|webp} */
export const EVIDENCE_PATH = /^evidence\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_IMAGES = 5;

export const EvidenceImageSchema = z.object({
  path: z.string().regex(EVIDENCE_PATH, 'Invalid image path'),
  mimeType: z.enum(ALLOWED_IMAGE_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_IMAGE_BYTES),
  width: z.number().int().positive().max(10000).optional(),
  height: z.number().int().positive().max(10000).optional(),
  blurDataUrl: z.string().startsWith('data:image/').max(4096).optional(),
});

export const LocationSchema = z.object({
  latitude: z.number().min(6).max(38, 'Location must be in India'),
  longitude: z.number().min(68).max(98, 'Location must be in India'),
  source: z.enum(['gps', 'search', 'manual', 'map']),
  accuracyM: z.number().int().nonnegative().max(100000).optional(),
  address: z.string().trim().max(400).default(''),
  landmark: z.string().trim().max(200).default(''),
});

export const CreateReportSchema = z.object({
  title: z.string().trim().min(8, 'Title needs at least 8 characters').max(140),
  description: z.string().trim().min(20, 'Describe the issue in at least 20 characters').max(5000),
  categorySlug: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
  subcategorySlug: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/).nullable().optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  urgency: z.enum(['routine', 'soon', 'urgent', 'emergency']).default('routine'),
  sources: z.object({ category: sources, severity: sources, title: sources }).default({ category: 'user', severity: 'user', title: 'user' }),
  isAnonymous: z.boolean().default(false),
  location: LocationSchema,
  images: z.array(EvidenceImageSchema).max(MAX_IMAGES).default([]),
  analysisId: uuid.nullable().optional(),
  acknowledgedDuplicateIds: z.array(uuid).max(10).default([]),
  /**
   * Idempotency key chosen by the client once per report. Retrying a submit with the
   * same key returns the report created the first time instead of creating another.
   */
  clientRequestId: uuid.nullable().optional(),
});
export type CreateReportInput = z.infer<typeof CreateReportSchema>;

export const IntakeRequestSchema = z.object({
  title: z.string().trim().max(140).default(''),
  description: z.string().trim().min(10, 'Add a short description first').max(5000),
  categorySlug: z.string().nullable().optional(),
  imagePaths: z.array(z.string().regex(EVIDENCE_PATH)).max(3).default([]),
  location: z.object({
    latitude: z.number().min(6).max(38),
    longitude: z.number().min(68).max(98),
    address: z.string().max(400).optional(),
    landmark: z.string().max(200).optional(),
  }).nullable().optional(),
});

export const CommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
  parentId: uuid.nullable().optional(),
});

export const UpdateReportSchema = z.object({
  title: z.string().trim().min(8).max(140).optional(),
  description: z.string().trim().min(20).max(5000).optional(),
  landmark: z.string().trim().max(200).optional(),
});
