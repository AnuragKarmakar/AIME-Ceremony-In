import { useRef, useState } from "react";
import { Check, ChevronsUpDown, Languages } from "lucide-react";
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
  OTHER_LANGUAGE,
  canonicalLanguage,
  isListedLanguage,
} from "@/lib/languages";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  placeholder?: string;
  /** Hint inside the text box that appears when "Other" is chosen. */
  otherPlaceholder?: string;
};

/**
 * A searchable language dropdown. "Other" sits at the bottom of the list for
 * a language that is not on it; choosing it reveals a text box, and what is
 * typed there becomes the value, exactly as if it had been picked.
 */
export function LanguageCombobox({
  value,
  onChange,
  className,
  placeholder = "Select your mother tongue",
  otherPlaceholder = "Type your mother tongue",
}: Props) {
  const [open, setOpen] = useState(false);
  // "Other" is a mode, not a value: while it is on, the text typed below IS the
  // value. It starts on when the saved value is not a listed language, so
  // someone coming back to a language they typed still sees it in the box.
  const [otherMode, setOtherMode] = useState(() => value.trim() !== "" && !isListedLanguage(value));
  const otherInput = useRef<HTMLInputElement>(null);
  const focusOtherOnClose = useRef(false);

  return (
    <div className="grid gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={open}
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-3 text-left text-sm text-[var(--color-foreground)] shadow-sm outline-none transition focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]",
              className,
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <Languages className="h-4 w-4 shrink-0 opacity-60" />
              <span
                className={cn(
                  "truncate",
                  !otherMode && !value && "text-[var(--color-muted-foreground)]",
                )}
              >
                {otherMode ? OTHER_LANGUAGE : value || placeholder}
              </span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          className="w-(--radix-popover-trigger-width) p-0"
          align="start"
          // Choosing "Other" hands focus to the text box instead of back to the button.
          onCloseAutoFocus={(e) => {
            if (focusOtherOnClose.current) {
              e.preventDefault();
              focusOtherOnClose.current = false;
              otherInput.current?.focus();
            }
          }}
        >
          <Command>
            <CommandInput placeholder="Search languages..." />
            <CommandList>
              <CommandEmpty>No language found. Choose “Other” to type yours.</CommandEmpty>
              <CommandGroup>
                {LANGUAGES.map((lang) => {
                  const selected = !otherMode && value.toLowerCase() === lang.toLowerCase();
                  return (
                    <CommandItem
                      key={lang}
                      value={lang}
                      onSelect={() => {
                        setOtherMode(false);
                        onChange(selected ? "" : lang);
                        setOpen(false);
                      }}
                    >
                      <Check
                        className={cn("mr-2 h-4 w-4", selected ? "opacity-100" : "opacity-0")}
                      />
                      {lang}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              {/* forceMount on the group AND the item: without it the group hides itself
                  whenever a search matches nothing, which is exactly when "Other" is needed. */}
              <CommandGroup forceMount>
                <CommandItem
                  value="Other (type your own)"
                  forceMount
                  onSelect={() => {
                    setOtherMode(true);
                    if (isListedLanguage(value)) onChange("");
                    focusOtherOnClose.current = true;
                    setOpen(false);
                  }}
                >
                  <Check className={cn("mr-2 h-4 w-4", otherMode ? "opacity-100" : "opacity-0")} />
                  {OTHER_LANGUAGE}
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {otherMode && (
        <input
          ref={otherInput}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          // Matches the list's spelling and trims stray spaces once they finish typing.
          onBlur={() => {
            const tidy = canonicalLanguage(value);
            if (tidy !== value) onChange(tidy);
          }}
          maxLength={MAX_LANGUAGE_LENGTH}
          placeholder={otherPlaceholder}
          aria-label={otherPlaceholder}
          autoComplete="off"
          className="w-full rounded-xl border-[1.5px] border-ink/25 bg-white px-3.5 py-2.5 text-sm text-ink outline-none transition focus:border-primary focus:ring-[3px] focus:ring-primary/25"
        />
      )}
    </div>
  );
}
