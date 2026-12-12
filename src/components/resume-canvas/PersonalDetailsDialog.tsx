"use client";

import { useState } from "react";
import type { Resume } from "@/lib/api";
import { dateOfBirthForStorage } from "@/lib/dateOfBirth";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type PersonalInfo = Resume["content"]["personalInfo"];
export type PersonalField = keyof PersonalInfo;
export type PersonalChanges = Partial<Record<PersonalField, string>>;

const GROUPS: { title: string; fields: { key: PersonalField; label: string; hint?: string; date?: boolean }[] }[] = [
  {
    title: "Contact",
    fields: [
      { key: "email", label: "Email" },
      { key: "phone", label: "Phone" },
      { key: "location", label: "Location" },
      { key: "linkedin", label: "LinkedIn", hint: "linkedin.com/in/you" },
      { key: "github", label: "GitHub", hint: "github.com/you" },
      { key: "website", label: "Website" },
    ],
  },
  {
    title: "More links",
    fields: [
      { key: "medium", label: "Medium" },
      { key: "orcid", label: "ORCID" },
      { key: "x", label: "X (Twitter)" },
      { key: "bluesky", label: "Bluesky" },
      { key: "threads", label: "Threads" },
      { key: "skype", label: "Skype" },
    ],
  },
  {
    title: "Personal",
    fields: [
      { key: "yearsOfExperience", label: "Years of experience", hint: "e.g. 5 years" },
      { key: "dateOfBirth", label: "Date of birth", date: true },
      { key: "nationality", label: "Nationality" },
      { key: "visa", label: "Visa status", hint: "e.g. Work visa" },
      { key: "gender", label: "Gender" },
      { key: "maritalStatus", label: "Marital status" },
      { key: "drivingLicense", label: "Driving licence" },
      { key: "militaryService", label: "Military service" },
      { key: "disability", label: "Disability" },
    ],
  },
  {
    title: "Passport",
    fields: [
      { key: "passportNo", label: "Passport number" },
      { key: "passportPlaceOfIssue", label: "Place of issue" },
      { key: "passportDateOfIssue", label: "Date of issue", date: true },
      { key: "passportDateOfExpiry", label: "Date of expiry", date: true },
    ],
  },
];

/** What's stored. Older resumes keep the passport number in `passport`, shown when `passportNo` is empty. */
const storedValue = (info: PersonalInfo, key: PersonalField) =>
  (key === "passportNo" ? info.passportNo || info.passport : info[key]) ?? "";

/** Every contact and personal field, also the ones with no place to type on the page. */
export function PersonalDetailsDialog({
  info,
  focusField,
  onSave,
  onClose,
  onChangePhoto,
  onRemovePhoto,
}: {
  info: PersonalInfo;
  /** Field to start in ("phone"). */
  focusField?: string;
  /** The fields that changed, only when some did. Closing in any way saves: Undo takes it back. */
  onSave: (changes: PersonalChanges) => void;
  onClose: () => void;
  onChangePhoto: () => void;
  onRemovePhoto: () => void;
}) {
  const [draft, setDraft] = useState<PersonalChanges>({});

  const close = () => {
    const changes: PersonalChanges = {};
    for (const { key } of GROUPS.flatMap((g) => g.fields)) {
      const typed = draft[key];
      if (typed === undefined) continue;
      const value = key === "dateOfBirth" ? dateOfBirthForStorage(typed) : typed.trim();
      if (value === storedValue(info, key)) continue;
      changes[key] = value;
      if (key === "passportNo") changes.passport = ""; // or a cleared number would show the old one
    }
    if (Object.keys(changes).length) onSave(changes);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        // Above the phone's bottom sheet, which can open it.
        overlayClassName="z-[80]"
        className="z-[80] max-h-[88dvh] w-[calc(100vw-1.5rem)] max-w-xl overflow-y-auto"
        onOpenAutoFocus={(e) => {
          const field = focusField && document.getElementById(`rx-personal-${focusField}`);
          if (!field) return;
          e.preventDefault();
          field.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Contact &amp; personal details</DialogTitle>
          <DialogDescription>Leave blank anything you don&apos;t want on your resume.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            close();
          }}
        >
          {GROUPS.map((group) => (
            <fieldset key={group.title}>
              <legend className="mb-2 text-sm font-semibold text-foreground">{group.title}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {group.fields.map(({ key, label, hint, date }) => {
                  const stored = storedValue(info, key);
                  // A date kept as words ("12 April 1999") would look empty in a date box.
                  const asDate = date && (!stored || /^\d{4}-\d{2}-\d{2}$/.test(stored));
                  return (
                    <div key={key}>
                      <label htmlFor={`rx-personal-${key}`} className="mb-1 block text-xs font-medium text-muted-foreground">
                        {label}
                      </label>
                      <Input
                        id={`rx-personal-${key}`}
                        type={asDate ? "date" : "text"}
                        value={draft[key] ?? stored}
                        placeholder={hint}
                        autoComplete="off"
                        onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                      />
                    </div>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            {info.profilePicture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={info.profilePicture} alt="Your photo" className="h-10 w-10 rounded-full border border-border object-cover" />
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                close();
                onChangePhoto();
              }}
            >
              {info.profilePicture ? "Change photo" : "Add photo"}
            </Button>
            {info.profilePicture ? (
              <Button type="button" variant="outline" size="sm" onClick={onRemovePhoto}>
                Remove photo
              </Button>
            ) : null}
            <Button type="submit" size="sm" className="ml-auto">
              Done
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
