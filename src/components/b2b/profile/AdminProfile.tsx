"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useClerk, useUser } from "@clerk/nextjs";
import { Camera, KeyRound, Loader2, Lock, LogOut, Mail, ShieldCheck, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ProfilePictureCropper } from "@/components/ProfilePictureCropper";
import { SectionCard, SkeletonRows } from "@/components/b2b";
import { STAFF_ROLE_LABEL } from "@/components/b2b/StaffManager";
import { useActiveRole } from "@/components/roles/ActiveRoleProvider";
import { userApi } from "@/lib/api";
import { instituteApi } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

const MAX_BYTES = 10 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

type StaffMeta = { staffTitle?: string; staffPhone?: string };

/**
 * The institute staff member's own profile: photo (crop, then saved to their sign-in account so the
 * header and sidebar update everywhere), name, job title, phone; email and role are read-only.
 */
export function AdminProfile({ institutionId }: { institutionId: string }) {
  const { user, isLoaded } = useUser();
  const clerk = useClerk();
  const roleCtx = useActiveRole();
  const fileRef = useRef<HTMLInputElement>(null);
  const ids = { first: useId(), last: useId(), title: useId(), phone: useId() };

  const meta = (user?.unsafeMetadata ?? {}) as StaffMeta;
  const initial = useMemo(() => ({ first: user?.firstName ?? "", last: user?.lastName ?? "", title: meta.staffTitle ?? "", phone: meta.staffPhone ?? "" }), [user?.firstName, user?.lastName, meta.staffTitle, meta.staffPhone]);
  const [form, setForm] = useState(initial);
  useEffect(() => setForm(initial), [initial]);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [instName, setInstName] = useState<string | null>(null);
  const [sessions, setSessions] = useState<{ id: string; label: string; current: boolean; revoke: () => Promise<unknown> }[]>([]);

  useEffect(() => {
    instituteApi.policy(institutionId).then((p) => setInstName(p.institution.name)).catch(() => undefined);
  }, [institutionId]);

  useEffect(() => {
    if (!user) return;
    const currentId = clerk.session?.id;
    user
      .getSessions()
      .then((list) =>
        setSessions(
          list.map((s) => {
            const a = (s as unknown as { latestActivity?: { browserName?: string; deviceType?: string; city?: string } }).latestActivity;
            return { id: s.id, current: s.id === currentId, label: [a?.browserName, a?.deviceType, a?.city].filter(Boolean).join(" · ") || "Signed-in device", revoke: () => s.revoke() };
          }),
        ),
      )
      .catch(() => undefined);
  }, [user, clerk.session?.id]);

  if (!isLoaded || !user) return <SkeletonRows rows={6} />;

  const accessRole = roleCtx?.profile?.accessRole ?? "";
  const roleLabel = STAFF_ROLE_LABEL[accessRole] ?? (accessRole === "super_admin" ? "InterviewTrix admin" : "Staff");
  const displayName = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.primaryEmailAddress?.emailAddress || "You";
  const initials = displayName.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const google = user.externalAccounts.find((a) => String(a.provider).includes("google"));
  const hasPhoto = user.hasImage;

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!TYPES.includes(file.type)) return void toast.error("Use a JPG, PNG or WebP image.");
    if (file.size > MAX_BYTES) return void toast.error("That image is over 10 MB. Pick a smaller one.");
    const reader = new FileReader();
    reader.onload = () => setCropSrc(String(reader.result));
    reader.readAsDataURL(file);
  };

  const savePhoto = async (blobUrl: string) => {
    setCropSrc(null);
    setPhotoBusy(true);
    try {
      const blob = await (await fetch(blobUrl)).blob();
      await user.setProfileImage({ file: blob });
      await user.reload();
      toast.success("Photo updated.");
    } catch {
      toast.error("We couldn't save the photo. Try again.");
    } finally {
      URL.revokeObjectURL(blobUrl);
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    try {
      await user.setProfileImage({ file: null });
      await user.reload();
      toast.success("Photo removed.");
    } catch {
      toast.error("We couldn't remove the photo.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const save = async () => {
    if (!form.first.trim()) return void toast.error("Enter your first name.");
    setSaving(true);
    try {
      await user.update({
        firstName: form.first.trim(),
        lastName: form.last.trim(),
        unsafeMetadata: { ...user.unsafeMetadata, staffTitle: form.title.trim() || undefined, staffPhone: form.phone.trim() || undefined },
      });
      await userApi.updateProfile({ name: [form.first.trim(), form.last.trim()].filter(Boolean).join(" ") }).catch(() => undefined);
      await user.reload();
      toast.success("Profile saved.");
    } catch (e) {
      toast.error((e as { errors?: { message?: string }[] }).errors?.[0]?.message || "We couldn't save your profile.");
    } finally {
      setSaving(false);
    }
  };

  const field = (id: string, label: string, value: string, onChange: (v: string) => void, hint?: string, opts: { type?: string; autoComplete?: string } = {}) => (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-[13.5px] font-medium text-foreground">{label}</label>
      <input
        id={id}
        type={opts.type ?? "text"}
        autoComplete={opts.autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="h-11 w-full rounded-xl border border-input bg-background px-3.5 text-[16px] text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-ring/60 sm:text-[14px]"
      />
      {hint ? <p id={`${id}-hint`} className="text-[12.5px] text-muted-foreground">{hint}</p> : null}
    </div>
  );

  const readOnly = (label: string, value: string, hint: string, Icon: typeof Lock) => (
    <div className="space-y-1.5">
      <p className="text-[13.5px] font-medium text-foreground">{label}</p>
      <div className="flex h-11 items-center gap-2 rounded-xl border border-border bg-muted px-3.5 text-[14px] text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">{value}</span>
        <Icon className="size-4 shrink-0" aria-hidden />
      </div>
      <p className="text-[12.5px] text-muted-foreground">{hint}</p>
    </div>
  );

  return (
    <div className="space-y-5 lg:space-y-6">
      {/* Two equal cards side by side, security full width below (same rhythm as Plan & seats). */}
      <div className="grid gap-5 lg:grid-cols-2 lg:gap-6">
      <SectionCard bodyClassName="flex h-full flex-col items-center justify-center gap-4 text-center">
        <div className="relative mt-2">
          {hasPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.imageUrl} alt="" className="size-[136px] rounded-full object-cover ring-[3px] ring-primary/50 ring-offset-4 ring-offset-card" />
          ) : (
            <span className="grid size-[136px] place-items-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-500 text-[44px] font-bold text-white ring-[3px] ring-primary/50 ring-offset-4 ring-offset-card" aria-hidden>
              {initials}
            </span>
          )}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={photoBusy}
            className="absolute bottom-1 right-1 grid size-10 place-items-center rounded-full border-[3px] border-card bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Change photo"
          >
            {photoBusy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Camera className="size-[18px]" aria-hidden />}
          </button>
        </div>
        <div>
          <p className="text-[22px] font-bold tracking-tight text-foreground">{displayName}</p>
          {initial.title ? <p className="text-[13px] text-muted-foreground">{initial.title}</p> : null}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <span className="rounded-full bg-primary/12 px-2.5 py-1 text-[12px] font-medium text-primary">{roleLabel}</span>
          {instName ? <span className="rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium text-muted-foreground">{instName}</span> : null}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" className="h-10 rounded-xl" onClick={() => fileRef.current?.click()} disabled={photoBusy}>
            <Upload className="mr-2 size-4" aria-hidden /> {hasPhoto ? "Change photo" : "Upload photo"}
          </Button>
          {hasPhoto ? (
            <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={() => void removePhoto()} disabled={photoBusy}>
              <Trash2 className="mr-2 size-4" aria-hidden /> Remove
            </Button>
          ) : null}
        </div>
        <p className="max-w-[280px] text-[12.5px] text-muted-foreground">JPG, PNG or WebP, up to 10 MB. Crop and zoom before saving. Your photo shows in the top bar, sidebar and on schedules you send.</p>
        <input ref={fileRef} type="file" accept={TYPES.join(",")} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => {
          pick(e.target.files?.[0]);
          e.target.value = "";
        }} />
      </SectionCard>

        <SectionCard title="Personal details" description="Your name updates everywhere straight after you save.">
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
            className="space-y-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {field(ids.first, "First name", form.first, (v) => setForm({ ...form, first: v }), undefined, { autoComplete: "given-name" })}
              {field(ids.last, "Last name", form.last, (v) => setForm({ ...form, last: v }), undefined, { autoComplete: "family-name" })}
              {field(ids.title, "Job title", form.title, (v) => setForm({ ...form, title: v }), "For example Training & Placement Officer.", { autoComplete: "organization-title" })}
              {field(ids.phone, "Phone (optional)", form.phone, (v) => setForm({ ...form, phone: v }), "Only you can see this for now.", { type: "tel", autoComplete: "tel" })}
              {readOnly("Email", user.primaryEmailAddress?.emailAddress ?? "", "Your sign-in email. Ask InterviewTrix support to change it.", Lock)}
              {readOnly("Role", [roleLabel, instName].filter(Boolean).join(" · "), "Set by your institute. A placement head can change it in Team.", ShieldCheck)}
            </div>
            <div className={cn("flex justify-end gap-2", !dirty && "opacity-70")}>
              <Button type="button" variant="ghost" className="h-11 rounded-xl" disabled={!dirty || saving} onClick={() => setForm(initial)}>Cancel</Button>
              <Button type="submit" className="h-11 rounded-xl px-5" disabled={!dirty || saving}>
                {saving ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : null} Save changes
              </Button>
            </div>
          </form>
        </SectionCard>
      </div>

        <SectionCard title="Sign-in & security" description="Handled by our secure sign-in provider.">
          <ul className="divide-y divide-border">
            <li className="flex flex-wrap items-center gap-3.5 py-3">
              <span className="grid size-9 place-items-center rounded-xl bg-muted" aria-hidden><Mail className="size-4 text-primary" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-foreground">{google ? "Signed in with Google" : "Signed in with email"}</p>
                <p className="truncate text-[12.5px] text-muted-foreground">{user.primaryEmailAddress?.emailAddress}{user.lastSignInAt ? ` · last sign-in ${user.lastSignInAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}</p>
              </div>
              <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={() => clerk.openUserProfile()}>Manage</Button>
            </li>
            <li className="flex flex-wrap items-center gap-3.5 py-3">
              <span className="grid size-9 place-items-center rounded-xl bg-muted" aria-hidden><KeyRound className="size-4 text-primary" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-foreground">Password</p>
                <p className="text-[12.5px] text-muted-foreground">{user.passwordEnabled ? "Set" : google ? "Not set — you sign in with Google" : "Not set"}</p>
              </div>
              <Button type="button" variant="outline" className="h-10 rounded-xl" onClick={() => clerk.openUserProfile()}>{user.passwordEnabled ? "Change password" : "Set a password"}</Button>
            </li>
            <li className="flex flex-wrap items-center gap-3.5 py-3">
              <span className="grid size-9 place-items-center rounded-xl bg-muted" aria-hidden><LogOut className="size-4 text-primary" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-foreground">Active sessions</p>
                <p className="text-[12.5px] text-muted-foreground">
                  {(() => {
                    const here = sessions.find((x) => x.current);
                    const others = sessions.length - (here ? 1 : 0);
                    return `${here ? `This device: ${here.label}` : "This device"}${others ? ` · ${others} other device${others === 1 ? "" : "s"} signed in` : ""}`;
                  })()}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-xl"
                disabled={sessions.filter((s) => !s.current).length === 0}
                onClick={async () => {
                  await Promise.all(sessions.filter((s) => !s.current).map((s) => s.revoke().catch(() => undefined)));
                  setSessions(sessions.filter((s) => s.current));
                  toast.success("Signed out of your other devices.");
                }}
              >
                Sign out other devices
              </Button>
            </li>
          </ul>
        </SectionCard>

      {cropSrc ? (
        <ProfilePictureCropper open={!!cropSrc} onOpenChange={(o) => !o && setCropSrc(null)} imageSrc={cropSrc} onCropComplete={(url) => void savePhoto(url)} />
      ) : null}
    </div>
  );
}
