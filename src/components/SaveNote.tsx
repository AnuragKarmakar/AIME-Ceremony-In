import { BookmarkCheck } from "lucide-react";
import { useStorageAvailable } from "@/hooks/use-storage-available";
import { useCeremonyText } from "@/lib/ceremony-text-context";

/**
 * The one-line reassurance that applicants can leave and return later. Shown
 * where leaving is most likely (the Welcome screen and the long quiz). The
 * wording is edited in Wagtail (Ceremony text, "Leave and return"). Text colour comes from the caller, since it sits on
 * both the cream cards and the coloured step backgrounds.
 */
export function SaveNote({ className = "" }: { className?: string }) {
  const canSave = useStorageAvailable();
  const text = useCeremonyText();
  return (
    <p className={`flex items-start gap-2 text-[13px] leading-relaxed ${className}`}>
      <BookmarkCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{canSave ? text.saveNote : text.saveNoteUnavailable}</span>
    </p>
  );
}
