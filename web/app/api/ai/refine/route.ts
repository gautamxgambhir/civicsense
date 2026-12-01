import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { jsonError, parseBody, requireUser, ApiError } from '@/lib/server/api';
import { createServiceClient } from '@/lib/supabase/server';
import { rateLimit } from '@/lib/server/rate-limit';
import { refineDescription } from '@/lib/ai/tasks';
import { downloadImages } from '@/lib/server/media';
import { loadCategories } from '@/lib/server/reference';
import { recordAnalysis } from '@/lib/server/ai-audit';

export const runtime = 'nodejs';
export const maxDuration = 60;

const RefineRequestSchema = z.object({
  description: z.string().trim().min(10, 'Write a few words first, then refine.').max(5000),
  title: z.string().max(140).optional().default(''),
  categorySlug: z.string().max(60).nullable().optional(),
  address: z.string().max(400).optional().default(''),
  landmark: z.string().max(200).optional().default(''),
  imagePaths: z.array(z.string().max(300)).max(3).optional().default([]),
});

/** "Refine with AI": the citizen's description rewritten as a formal complaint. Suggestion only; the client keeps an undo. */
export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser();
    if (!rateLimit(`refine:${user.id}`, 10, 10 * 60_000)) {
      throw new ApiError('You have refined a lot just now. Try again in a few minutes, or edit the text yourself.', 429, 'rate_limited');
    }
    const input = await parseBody(req, RefineRequestSchema);
    const service = createServiceClient();
    // Only the caller's own uploads may be read
    const owned = input.imagePaths.filter((p) => p.startsWith(`evidence/${user.id}/`)).slice(0, 2);
    const [{ categories }, images] = await Promise.all([loadCategories(service), downloadImages(service, owned)]);
    const categoryName = categories.find((c) => c.slug === input.categorySlug)?.name ?? null;

    const result = await refineDescription({
      description: input.description,
      title: input.title,
      categoryName,
      place: { address: input.address, landmark: input.landmark },
      images: images.map((i) => ({ mimeType: i.mimeType, base64: i.base64 })),
    });
    await recordAnalysis(service, {
      task: 'refine_description',
      userId: user.id,
      inputSummary: { description_length: input.description.length, category: input.categorySlug ?? null, image_count: images.length },
      result,
    });
    if (!result.ok) {
      throw new ApiError('AI refine is unavailable right now. Your text is unchanged; you can still submit it.', 503, 'ai_unavailable');
    }
    return NextResponse.json({ text: result.data.formal_text, notCivic: result.data.not_a_civic_issue });
  } catch (err) {
    return jsonError(err);
  }
}
