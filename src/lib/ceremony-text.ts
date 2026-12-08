// Screen copy that AIME edits in Wagtail (Content Management -> Ceremony text).
//
// The defaults below are the site's built-in copy and match the CMS's own
// defaults. They are used whenever the CMS is unreachable or leaves a field
// blank, so a CMS problem never leaves a screen empty. Field names are the
// camelCase form of the CMS field names (welcome_title -> welcomeTitle).

export type RiverRunUnlock = "done" | "open" | "golden_ticket" | "locked";
export type RiverRunStage = { title: string; note: string; unlock: RiverRunUnlock };

const UNLOCKS: RiverRunUnlock[] = ["done", "open", "golden_ticket", "locked"];

export const DEFAULT_CEREMONY_COPY = {
  welcomeEyebrow: "You are welcome here",
  welcomeTitle: "Step into the Ceremony-In.",
  welcomeIntro:
    "This is where you meet the movement. A few gentle questions, a story you bring with you, and a path chosen with care. No forms that feel like forms.",
  welcomeBeginLabel: "Begin Ceremony-In",
  goldenTicketToggleLabel: "I have a Golden Ticket",
  goldenTicketHelp:
    "Optional. Enter the number on your ticket. We check it against the first and last name you give next. A Golden Ticket unlocks mentor invitations and early stages on the River Run.",

  identityEyebrow: "A few gentle details",
  identityTitle: "Tell us who is arriving.",
  identitySubtitle:
    "Just the basics. Your story comes next. Fields marked with an asterisk are required.",
  languagesEyebrow: "Your languages",
  languagesTitle: "What other languages do you speak?",
  languagesSubtitle:
    "Besides {mother_tongue}. Add as many as you like, or none at all. This page is optional.",

  storyEyebrow: "Your reflection",
  storyTitle: "What brought you to the river?",
  // Paragraphs are separated by a blank line.
  storySubtitle:
    "You’ve all been moving through this world, shifting, learning, listening. Maybe without even realising it, we've been carrying stories, old stories and new ones too, stories unfolding right now, right now, right now...\n\n" +
    "This in an invite to take a moment, a breath and take step back to see where you stand and acknowledge and choose who walks with you.\n\n" +
    "This is about stepping into the flow, tracing the lines of connection, and drawing your own map because the world is shaped by what we carry forward.",
  storyPlaceholder: "I keep noticing that...",
  storyHelp: "Written from the heart, not for the algorithm. At least 10 characters.",
  beingsEyebrow: "A relational welcome",
  beingsTitle: "Name four beings you bring with you.",
  beingsIntro:
    "Not yourself. Four others whose presence walks beside you into Imagination — past, present or future, human or more than human.",
  beingPlaceholder1: "e.g. My grandmother Nan, or the old river red gum",
  beingPlaceholder2: "e.g. The river near my home",
  beingPlaceholder3: "e.g. A child not yet born",
  beingPlaceholder4: "e.g. A wedge-tailed eagle",
  beingNotePlaceholder: "Why they walk with you",

  verdictGreenBadge: "You are in",
  verdictGreenTitle: "Welcome, {first_name}. The river makes room for you.",
  verdictGreenMessage:
    "Your Ceremony-In is complete. A mentor will meet you at the first bend of the River Run.",
  verdictYellowBadge: "Held with care",
  verdictYellowTitle: "Thank you, {first_name}. A human wants to meet you first.",
  verdictYellowMessage:
    "Your reflection is thoughtful, and a mentor will read it with their own eyes before you continue down the river.",
  verdictGoldenTicketBadge: "Approved · Golden Ticket",
  verdictGoldenTicketTitle: "Welcome, {first_name}. Your Golden Ticket opens the way.",
  verdictGoldenTicketMessage:
    "Your reflection is thoughtful, and a mentor will read it with their own eyes before you continue down the river.",
  verdictRedFlagBadge: "Flagged for review",
  verdictRedFlagTitle: "Thank you, {first_name}. Your reflection has been flagged for review.",
  verdictRedFlagMessage:
    "You wrote something, and you can continue down the river. An admin will read your reflection because it did not fully meet the ceremony criteria.",
  verdictRedBlockBadge: "Please try again",
  verdictRedBlockTitle: "Thank you for arriving, {first_name}. Your reflection is not ready yet.",
  verdictRedBlockMessage:
    "Your reflection did not show meaningful engagement with this ceremony. Please go back and share a few honest sentences before continuing.",

  ticketInvalid:
    "We couldn't match that Golden Ticket to your first and last name. Check the number and the name you entered, or continue without a ticket.",
  ticketUnavailable:
    "We couldn't check your Golden Ticket just now. Please try again in a moment, or continue without a ticket.",
  ticketRateLimited: "Too many attempts. Please wait a few minutes and try again.",

  riverRunBadge: "Unlocked",
  riverRunTitle: "Your river is open.",
  riverRunIntro:
    "{steps} levels in. Here is what opened up, and what is still waiting further down the river.",
  riverRunListHeading: "Your next steps down the river",
  riverRunBeginLabel: "Begin this stage",

  saveNote:
    "Your answers save on this device as you go. Leave any time and come back to pick up where you left off.",
  saveNoteUnavailable:
    "This browser can't keep your answers between visits, so please finish in one sitting.",
};

export type CeremonyCopy = typeof DEFAULT_CEREMONY_COPY;
export type CeremonyText = CeremonyCopy & { riverRunStages: RiverRunStage[] };

export const DEFAULT_RIVER_RUN_STAGES: RiverRunStage[] = [
  { title: "Ceremony-In", note: "You arrived with a story.", unlock: "done" },
  { title: "Meet your Mentor", note: "A first conversation at the river bend.", unlock: "open" },
  {
    title: "Cohort Circle",
    note: "You gather with 6 to 8 fellow travellers.",
    unlock: "golden_ticket",
  },
  {
    title: "First Ripple Project",
    note: "A small act of imagination in your city.",
    unlock: "locked",
  },
  {
    title: "River Council",
    note: "You mentor someone through their Ceremony-In.",
    unlock: "locked",
  },
  {
    title: "Custodian",
    note: "You carry the river forward for the next 100 years.",
    unlock: "locked",
  },
];

export const DEFAULT_CEREMONY_TEXT: CeremonyText = {
  ...DEFAULT_CEREMONY_COPY,
  riverRunStages: DEFAULT_RIVER_RUN_STAGES,
};

/** welcomeTitle -> welcome_title, beingPlaceholder1 -> being_placeholder_1. */
export function cmsFieldName(key: string): string {
  return key
    .replace(/([A-Z])/g, "_$1")
    .replace(/(\d+)/g, "_$1")
    .toLowerCase();
}

const nonEmpty = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

/**
 * Lays the CMS's published copy over the defaults. Only non-empty text
 * replaces a default; stages come from the CMS when it has at least one
 * usable stage, and an unknown "who it is open to" value counts as locked.
 */
export function mergeCeremonyText(cms: Record<string, unknown> | null | undefined): CeremonyText {
  const copy = { ...DEFAULT_CEREMONY_COPY };
  if (!cms) return { ...copy, riverRunStages: DEFAULT_RIVER_RUN_STAGES };
  for (const key of Object.keys(copy) as (keyof CeremonyCopy)[]) {
    const value = cms[cmsFieldName(key)];
    if (nonEmpty(value)) copy[key] = value.trim();
  }
  const stages = Array.isArray(cms.river_run_stages)
    ? cms.river_run_stages.flatMap((raw): RiverRunStage[] => {
        if (!raw || typeof raw !== "object") return [];
        const s = raw as Record<string, unknown>;
        if (!nonEmpty(s.title)) return [];
        const unlock = UNLOCKS.includes(s.unlock as RiverRunUnlock)
          ? (s.unlock as RiverRunUnlock)
          : "locked";
        return [{ title: s.title.trim(), note: nonEmpty(s.note) ? s.note.trim() : "", unlock }];
      })
    : [];
  return { ...copy, riverRunStages: stages.length > 0 ? stages : DEFAULT_RIVER_RUN_STAGES };
}

/** Replaces {placeholders} with values; unknown ones are left as they are. */
export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(/\{([a-z_]+)\}/g, (match, name: string) =>
    name in values ? values[name] : match,
  );
}
