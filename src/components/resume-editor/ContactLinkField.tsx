"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * A profile link in the classic editor: the URL (what the PDF link opens and an ATS reads) and,
 * optionally, the words shown on the resume ("GitHub" instead of the full address).
 */
export function ContactLinkField({
  id,
  label,
  url,
  text,
  urlPlaceholder,
  textPlaceholder,
  inputClassName,
  onUrlChange,
  onTextChange,
}: {
  id: string;
  label: string;
  url: string;
  text: string;
  urlPlaceholder: string;
  textPlaceholder: string;
  inputClassName?: string;
  onUrlChange: (value: string) => void;
  onTextChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs">
        {label} link
      </Label>
      <Input id={id} value={url} placeholder={urlPlaceholder} onChange={(e) => onUrlChange(e.target.value)} className={inputClassName} />
      <Input
        id={`${id}-text`}
        aria-label={`${label} text on your resume`}
        value={text}
        placeholder={textPlaceholder}
        onChange={(e) => onTextChange(e.target.value)}
        className={inputClassName}
      />
    </div>
  );
}
