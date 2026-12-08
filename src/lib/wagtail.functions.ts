import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { mergeCeremonyText } from "./ceremony-text";
import { mergeQuiz } from "./quiz.data";

const VisaPathContentSchema = z.object({
  slug: z.string(),
  name: z.string(),
  tagline: z.string(),
  description: z.string(),
  order: z.number(),
});

export type VisaPathContent = z.infer<typeof VisaPathContentSchema>;

// One answer to a multiple-choice question. `id` is stable across edits, so
// it is what an applicant's answer is saved and submitted as.
const AgreementChoiceSchema = z.object({
  id: z.string(),
  text: z.string(),
  correct: z.boolean(),
});

export type AgreementChoice = z.infer<typeof AgreementChoiceSchema>;

// One item within an agreement's submission section: a statement to tick, or
// a multiple-choice question. `id` is a stable Wagtail row id, used as a React
// key and in the keys of FormState.agreementsAccepted / agreementAnswers.
// A CMS from before questions existed sends neither `kind` nor `choices`;
// anything that isn't a question with choices is treated as a statement.
const AgreementStatementSchema = z
  .object({
    id: z.number(),
    text: z.string(),
    kind: z.string().optional(),
    choices: z.array(AgreementChoiceSchema).optional(),
  })
  .transform((v) => {
    const choices = v.choices ?? [];
    const kind: "statement" | "question" =
      v.kind === "question" && choices.length > 0 ? "question" : "statement";
    return { id: v.id, text: v.text, kind, choices: kind === "question" ? choices : [] };
  });

export type AgreementStatement = z.infer<typeof AgreementStatementSchema>;

// Wagtail/Django returns snake_case field names on the wire; transformed to
// camelCase for the TS side.
const AgreementContentSchema = z
  .object({
    // Published revision id (null on a CMS that predates revisions). Stored
    // with each submission as the exact version the applicant accepted.
    revision_id: z.number().nullable().optional(),
    slug: z.string(),
    header_title: z.string(),
    header_description: z.string(),
    instructional_title: z.string(),
    body_title: z.string(),
    body_description: z.string(),
    submission_instruction_title: z.string(),
    submission_title: z.string(),
    submission_description: z.string(),
    statements: z.array(AgreementStatementSchema),
    order: z.number(),
  })
  .transform((v) => ({
    revisionId: v.revision_id ?? null,
    slug: v.slug,
    headerTitle: v.header_title,
    headerDescription: v.header_description,
    instructionalTitle: v.instructional_title,
    bodyTitle: v.body_title,
    bodyDescription: v.body_description,
    submissionInstructionTitle: v.submission_instruction_title,
    submissionTitle: v.submission_title,
    submissionDescription: v.submission_description,
    statements: v.statements,
    order: v.order,
  }));

export type AgreementContent = z.infer<typeof AgreementContentSchema>;

/** A slow CMS must not hold up the page: after this, the built-in copy is used. */
const CMS_TIMEOUT_MS = 4000;

// GET a path on the Wagtail API and return the parsed JSON. Returns null
// whenever the CMS isn't configured, can't be reached, is too slow or answers
// with an error, so callers can fall back to built-in content and the app keeps
// working even if Wagtail is down, unset, or mid-migration. A 404 is expected
// for some lookups and is not logged.
async function fetchWagtailJson(path: string): Promise<unknown> {
  const base = process.env.WAGTAIL_API_URL;
  if (!base) return null;
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/v2/${path}`, {
      signal: AbortSignal.timeout(CMS_TIMEOUT_MS),
    });
    if (!res.ok) {
      if (res.status !== 404) console.error(`Wagtail ${path} request failed: ${res.status}`);
      return null;
    }
    return await res.json();
  } catch (e) {
    console.error(`Failed to fetch ${path} from Wagtail:`, e);
    return null;
  }
}

// GET a Wagtail API v2 listing endpoint and validate its `items` against the
// given schema; null when the CMS can't be used (see fetchWagtailJson).
async function fetchWagtailListing<S extends z.ZodTypeAny>(
  endpoint: string,
  schema: S,
): Promise<z.infer<S>[] | null> {
  const data = await fetchWagtailJson(`${endpoint}/`);
  if (!data) return null;
  try {
    const json = data as { items?: unknown[] };
    const parsed = z.array(schema).safeParse(json.items ?? []);
    if (!parsed.success) {
      console.error(`Wagtail ${endpoint} response did not match expected shape:`, parsed.error);
      return null;
    }
    return parsed.data;
  } catch (e) {
    console.error(`Failed to fetch ${endpoint} from Wagtail:`, e);
    return null;
  }
}

// Fetches editable Visa Path copy (name/tagline/description/order) from the
// Wagtail CMS. Icon and color stay hardcoded in the frontend — see PATHS in
// routes/index.tsx — since those are presentation, not editable content.
export function loadVisaPaths() {
  return fetchWagtailListing("visapaths", VisaPathContentSchema);
}

export const fetchVisaPaths = createServerFn({ method: "GET" }).handler(() => loadVisaPaths());

/** The published name of a Visa Path, as applicants see it; null if the CMS has none. */
export async function visaPathName(slug: string): Promise<string | null> {
  const paths = await loadVisaPaths();
  return paths?.find((p) => p.slug === slug)?.name.trim() || null;
}

/** Server-side loader, also used by submitCeremony to verify what was accepted. */
export function loadAgreements() {
  return fetchWagtailListing("agreements", AgreementContentSchema);
}

// Fetches the agreement pages shown after the quiz, before River Run.
export const fetchAgreements = createServerFn({ method: "GET" }).handler(() => loadAgreements());

/**
 * An agreement exactly as it was in one published version (see the CMS's
 * /api/v2/agreement-revisions/ endpoint). Null for drafts, unknown versions,
 * or when the CMS can't be reached.
 */
export async function loadAgreementRevision(revisionId: number): Promise<AgreementContent | null> {
  const data = await fetchWagtailJson(`agreement-revisions/${revisionId}/`);
  const parsed = AgreementContentSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/**
 * The screen copy AIME edits in Wagtail, laid over the built-in defaults.
 * Never fails: with no CMS it returns the defaults.
 */
export async function loadCeremonyText() {
  const data = (await fetchWagtailJson("ceremonytext/")) as { items?: unknown[] } | null;
  const item = data?.items?.[0];
  return mergeCeremonyText(
    item && typeof item === "object" ? (item as Record<string, unknown>) : null,
  );
}

export const fetchCeremonyText = createServerFn({ method: "GET" }).handler(() =>
  loadCeremonyText(),
);

/**
 * The Relational Check-in (quiz) as published in Wagtail. Never fails: with
 * no CMS, or nothing usable in it, it returns the built-in quiz.
 */
export async function loadCheckIn() {
  const data = (await fetchWagtailJson("checkin/")) as { items?: unknown[] } | null;
  const item = data?.items?.[0];
  return mergeQuiz(item && typeof item === "object" ? (item as Record<string, unknown>) : null);
}

export const fetchCheckIn = createServerFn({ method: "GET" }).handler(() => loadCheckIn());
