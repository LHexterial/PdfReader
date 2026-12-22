import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  CommandError, LOOKUP_HISTORY_CAP, LOOKUP_HISTORY_DAYS, MAX_PLACEHOLDERS, QUOTE_MIME, SCRUB_RENDER_PRIORITY,
} from '../src/core/phase28Contracts';
import type {
  ColorMeanings, ColorMeaningsRecord, CommandContext, CommandDescriptor, LeavingAnnotation, LocationCandidate,
  LookupRecord, LookupSource, MaskHole, MergeColorMeanings, PassStop, Placeholder, PlanAnnotationPass, QuotePayload,
  RecolouredAnnotation, SanitizeColorMeanings, SelectionUnit, TabSessionV2, TipSpec, UnitAt, UnitSpan,
} from '../src/core/phase28Contracts';
import { PEEK_RENDER_PRIORITY } from '../src/core/pdf/peekRender';
import type { AnnotationColor, AnnotationRecord, NormalizedRect, PageTextModel } from '../src/types';

// Brief §3.2. The type checks run under `npx tsc --noEmit` (tests are in tsconfig's `include`).
describe('Phase 28 contracts', () => {
  it('fixes the constants', () => {
    expect(MAX_PLACEHOLDERS).toBe(3);
    expect(LOOKUP_HISTORY_CAP).toBe(500);
    expect(LOOKUP_HISTORY_DAYS).toBe(180);
    expect(QUOTE_MIME).toBe('application/x-lexipdf-quote');
    // R13: lower runs first, so scrub previews run after peeks.
    expect(SCRUB_RENDER_PRIORITY).toBe(110);
    expect(SCRUB_RENDER_PRIORITY).toBeGreaterThan(PEEK_RENDER_PRIORITY);
  });

  it('gives command errors a code and a default message', () => {
    const error = new CommandError('invalid', 'not implemented');
    expect(error).toBeInstanceOf(Error);
    expect([error.code, error.message]).toEqual(['invalid', 'not implemented']);
    expect(new CommandError('aborted').message).toBe('aborted');
    expectTypeOf(error.code).toEqualTypeOf<'no-document' | 'not-found' | 'invalid' | 'aborted'>();
  });

  it('keeps the command descriptor shape', () => {
    expectTypeOf<CommandDescriptor['effect']>().toEqualTypeOf<'read' | 'navigate' | 'session' | 'write'>();
    expectTypeOf<Awaited<ReturnType<CommandDescriptor['load']>>['run']>()
      .toEqualTypeOf<(args: unknown, ctx: CommandContext) => Promise<unknown>>();
    expectTypeOf<CommandContext>().toEqualTypeOf<{ documentId?: string; paneId?: string; locale: string; signal?: AbortSignal }>();
  });

  it('keeps tooltips, selection units and locations', () => {
    expectTypeOf<TipSpec['preview']>().toEqualTypeOf<string | undefined>();
    expectTypeOf<SelectionUnit>().toEqualTypeOf<'word' | 'sentence' | 'paragraph'>();
    expectTypeOf<Parameters<UnitAt>[0]>().toEqualTypeOf<PageTextModel>();
    expectTypeOf<Parameters<UnitAt>[3]>().toEqualTypeOf<'sentence' | 'paragraph'>();
    expectTypeOf<ReturnType<UnitAt>>().toEqualTypeOf<UnitSpan | undefined>();
    expectTypeOf<LocationCandidate['page']>().toEqualTypeOf<number>();
  });

  it('keeps colour meanings as their own record (R17)', () => {
    expectTypeOf<ColorMeanings>().toEqualTypeOf<Partial<Record<AnnotationColor, string>>>();
    expectTypeOf<ColorMeaningsRecord>().toEqualTypeOf<{ meanings: ColorMeanings; updatedAt: number }>();
    expectTypeOf<SanitizeColorMeanings>().toEqualTypeOf<(raw: unknown) => ColorMeaningsRecord | undefined>();
    expectTypeOf<MergeColorMeanings>()
      .toEqualTypeOf<(a?: ColorMeaningsRecord, b?: ColorMeaningsRecord) => ColorMeaningsRecord | undefined>();
  });

  it('makes a pass stop a mask hole (R15)', () => {
    expectTypeOf<PassStop>().toExtend<MaskHole>();
    expectTypeOf<PassStop['color']>().toEqualTypeOf<AnnotationColor>();
    expectTypeOf<ReturnType<PlanAnnotationPass>>().toEqualTypeOf<PassStop[]>();
    expectTypeOf<MaskHole['rects']>().toEqualTypeOf<NormalizedRect[]>();
  });

  it('keeps placeholders, the tab session, lookups, ghosts and quotes', () => {
    expectTypeOf<Placeholder['slot']>().toEqualTypeOf<1 | 2 | 3>();
    expectTypeOf<TabSessionV2['placeholders']>().toEqualTypeOf<Record<string, Placeholder[]> | undefined>();
    expectTypeOf<LookupRecord['source']>().toEqualTypeOf<LookupSource>();
    expectTypeOf<LookupSource>().toEqualTypeOf<'dictionary' | 'online' | 'ai'>();
    expectTypeOf<LeavingAnnotation>().toEqualTypeOf<{ record: AnnotationRecord; at: number }>();
    expectTypeOf<RecolouredAnnotation>().toEqualTypeOf<{ id: string; previous: AnnotationColor; at: number }>();
    expectTypeOf<QuotePayload['annotationId']>().toEqualTypeOf<string | undefined>();
  });
});
