import { useRef, useState } from "react";
import { Languages, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  LANGUAGES,
  MAX_LANGUAGE_LENGTH,
  MAX_OTHER_LANGUAGES,
  OTHER_LANGUAGE,
  addOtherLanguage,
} from "@/lib/languages";

type Props = {
  value: string[];
  onChange: (next: string[]) => void;
  /** Already recorded on the previous page, so it is never offered again. */
  motherTongue: string;
};

/**
 * Pick any number of extra languages. Chosen ones show as removable chips;
 * languages missing from the list can be typed in via "Other".
 */
export function OtherLanguagesPicker({ value, onChange, motherTongue }: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const typedInput = useRef<HTMLInputElement>(null);
  const focusTypedOnClose = useRef(false);

  const taken = new Set([...value, motherTongue].map((l) => l.toLowerCase()));
  const available = LANGUAGES.filter((l) => !taken.has(l.toLowerCase()));
  const full = value.length >= MAX_OTHER_LANGUAGES;

  const add = (name: string) => {
    const next = addOtherLanguage(value, name, motherTongue);
    if (next.length > value.length) {
      onChange(next);
      setAnnouncement(`Added ${next[next.length - 1]}.`);
    }
  };
  const remove = (name: string) => {
    onChange(value.filter((l) => l !== name));
    setAnnouncement(`Removed ${name}.`);
  };
  const addTyped = () => {
    add(typed);
    setTyped("");
    typedInput.current?.focus();
  };

  return (
    <div className="grid gap-4">
      {value.length > 0 ? (
        <ul
          aria-label="Languages you speak besides your mother tongue"
          className="flex list-none flex-wrap gap-2 p-0"
        >
          {value.map((lang) => (
            <li
              key={lang}
              className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-ink bg-primary-soft py-1 pr-1.5 pl-3.5 text-[13px] font-semibold text-ink"
            >
              {lang}
              <button
                type="button"
                onClick={() => remove(lang)}
                aria-label={`Remove ${lang}`}
                className="grid h-6 w-6 place-items-center rounded-full transition hover:bg-white focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-ink/60">None added yet. That is fine.</p>
      )}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={open}
            disabled={full}
            className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-3 text-left text-sm text-[var(--color-foreground)] shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span className="flex items-center gap-2 truncate">
              <Languages className="h-4 w-4 shrink-0 opacity-60" />
              <span className="truncate text-[var(--color-muted-foreground)]">
                {full ? "That is the most you can add" : "Search and add a language"}
              </span>
            </span>
            <Plus className="h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-(--radix-popover-trigger-width) p-0"
          align="start"
          onCloseAutoFocus={(e) => {
            if (focusTypedOnClose.current) {
              e.preventDefault();
              focusTypedOnClose.current = false;
              typedInput.current?.focus();
            }
          }}
        >
          <Command>
            <CommandInput
              placeholder="Search languages..."
              value={search}
              onValueChange={setSearch}
            />
            <CommandList>
              <CommandEmpty>No language found. Choose “Other” to type yours.</CommandEmpty>
              <CommandGroup>
                {available.map((lang) => (
                  <CommandItem
                    key={lang}
                    value={lang}
                    // Stays open so several languages can be added in one go.
                    onSelect={() => {
                      add(lang);
                      setSearch("");
                    }}
                  >
                    {lang}
                  </CommandItem>
                ))}
              </CommandGroup>
              {/* forceMount on the group too, or it hides itself when a search matches nothing. */}
              <CommandGroup forceMount>
                <CommandItem
                  value="Other (type your own)"
                  forceMount
                  onSelect={() => {
                    setTyping(true);
                    focusTypedOnClose.current = true;
                    setOpen(false);
                  }}
                >
                  {OTHER_LANGUAGE}
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {typing && !full && (
        <div className="flex items-center gap-2">
          <input
            ref={typedInput}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addTyped();
              }
            }}
            maxLength={MAX_LANGUAGE_LENGTH}
            placeholder="Type a language"
            aria-label="Type a language that is not on the list"
            autoComplete="off"
            className="min-w-0 flex-1 rounded-xl border-[1.5px] border-ink/25 bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary focus:ring-[3px] focus:ring-primary/25"
          />
          <button
            type="button"
            onClick={addTyped}
            disabled={!typed.trim()}
            className="shrink-0 rounded-full bg-ink px-4 py-2.5 font-mono text-[11px] font-bold tracking-[0.12em] text-cream uppercase transition-transform hover:scale-105 active:scale-95 disabled:opacity-40 disabled:hover:scale-100"
          >
            Add
          </button>
        </div>
      )}

      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
