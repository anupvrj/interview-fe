"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Info, Loader2, Mail, RefreshCw, Send, ShieldCheck, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, DataTable, EmptyState, KpiStrip, MultiSelectFilter, SectionCard, SelectControl, type Column } from "@/components/b2b";
import { STAFF_ROLE_LABEL } from "@/components/b2b/StaffManager";
import { adminApi } from "@/lib/api";
import { membersApi, rosterApi, type BatchDto, type InvitationDto } from "@/lib/b2b/api";
import { cn } from "@/lib/utils";

type StaffRow = { clerkId: string; name: string; email: string; accessRole: string };
const STAFF_ROLES = ["institution_admin", "institution_interview_manager", "institution_moderator"] as const;
const ROLE_OPTIONS = [
  { value: "institution_admin", label: "Placement head" },
  { value: "institution_interview_manager", label: "Placement coordinator" },
  { value: "institution_moderator", label: "Faculty / viewer" },
];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Split pasted text into unique, lower-cased emails and the bits that aren't emails. */
export function parseEmails(text: string): { emails: string[]; invalid: string[] } {
  const parts = text.split(/[\s,;]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const p of parts) {
    if (!EMAIL_RE.test(p)) invalid.push(p);
    else if (!emails.includes(p)) emails.push(p);
  }
  return { emails, invalid };
}

function relative(iso: string): string {
  const days = Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}
function untilText(iso: string): string {
  const days = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return "Expired";
  return days === 1 ? "Expires tomorrow" : `Expires in ${days} days`;
}

const CAN = [
  { label: "See students & reports", v: [1, 1, 1] },
  { label: "Add students & batches", v: [1, 2, 0] },
  { label: "Schedule interviews", v: [1, 2, 0] },
  { label: "Edit academic structure", v: [1, 1, 0] },
  { label: "Change limits & tools", v: [1, 0, 0] },
  { label: "Invite & manage the team", v: [1, 0, 0] },
  { label: "See activity log & plan", v: [1, 0, 0] },
];

/** The institute's team: invite (several emails, role, batches), members with inline roles, pending invites, what each role can do. */
export function TeamManager({ institutionId, myClerkId }: { institutionId: string; myClerkId?: string | null }) {
  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [invites, setInvites] = useState<InvitationDto[]>([]);
  const [batches, setBatches] = useState<BatchDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"active" | "pending">("active");

  const [emailText, setEmailText] = useState("");
  const [chips, setChips] = useState<string[]>([]);
  const [role, setRole] = useState<string>("institution_interview_manager");
  const [scope, setScope] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState<StaffRow | null>(null);
  const [revoking, setRevoking] = useState<InvitationDto | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, i, b] = await Promise.all([
        adminApi.listInstitutionStaff(institutionId),
        membersApi.invitations(institutionId, "pending"),
        rosterApi.batches(institutionId, { pageSize: 100, status: "active" }).catch(() => ({ items: [] as BatchDto[] })),
      ]);
      setStaff(s);
      setInvites(i.filter((x) => (STAFF_ROLES as readonly string[]).includes(x.role)));
      setBatches(b.items ?? []);
    } catch (e) {
      setError((e as Error).message || "We couldn't load your team.");
    } finally {
      setLoading(false);
    }
  }, [institutionId]);
  useEffect(() => {
    void load();
  }, [load]);

  const heads = staff.filter((s) => s.accessRole === "institution_admin").length;
  const batchesBy = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const b of batches) for (const c of b.coordinators ?? []) m.set(c.clerkId, [...(m.get(c.clerkId) ?? []), b.name]);
    return m;
  }, [batches]);

  const addChips = (text: string) => {
    const { emails, invalid } = parseEmails(text);
    if (emails.length) setChips((c) => [...new Set([...c, ...emails])]);
    setEmailText(invalid.join(" "));
    if (invalid.length) toast.error(`Not an email: ${invalid.slice(0, 3).join(", ")}`);
  };

  const send = async () => {
    const pending = parseEmails(emailText).emails;
    const all = [...new Set([...chips, ...pending])];
    if (!all.length) {
      toast.error("Add at least one email.");
      return;
    }
    setSending(true);
    const failed: string[] = [];
    let ok = 0;
    for (const email of all) {
      try {
        await membersApi.invite(institutionId, { email, role, batchIds: role === "institution_interview_manager" ? scope : [] });
        ok++;
      } catch (e) {
        failed.push(`${email}: ${(e as Error).message}`);
      }
    }
    setSending(false);
    if (ok) toast.success(ok === 1 ? "Invite sent." : `${ok} invites sent.`);
    if (failed.length) toast.error(failed.slice(0, 2).join(" · "));
    setChips([]);
    setEmailText("");
    setScope([]);
    await load();
    if (ok) setTab("pending");
  };

  const changeRole = async (row: StaffRow, next: string) => {
    if (next === row.accessRole) return;
    if (row.accessRole === "institution_admin" && heads <= 1) {
      toast.error("There must always be at least one placement head.");
      return;
    }
    try {
      await adminApi.updateInstitutionStaffRole(institutionId, row.clerkId, next);
      toast.success(`${row.name || row.email} is now ${STAFF_ROLE_LABEL[next] ?? next}.`);
      await load();
    } catch (e) {
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || "Couldn't change the role.");
    }
  };

  const resend = async (inv: InvitationDto) => {
    try {
      const r = await membersApi.resend(institutionId, inv.id);
      toast.success("Invite sent again. The link is valid for 7 more days.");
      if (r.inviteUrl) await navigator.clipboard?.writeText(r.inviteUrl).catch(() => undefined);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const copyLink = async (inv: InvitationDto) => {
    try {
      const r = await membersApi.resend(institutionId, inv.id);
      if (r.inviteUrl && navigator.clipboard) {
        await navigator.clipboard.writeText(r.inviteUrl);
        toast.success("New invite link copied. The old link no longer works.");
      } else {
        toast.success("A fresh invite email was sent (links are only shown by email).");
      }
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const memberCols: Column<StaffRow>[] = [
    {
      key: "person",
      header: "Person",
      sortValue: (r) => r.name || r.email,
      cell: (r) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-500 text-[12px] font-semibold text-white" aria-hidden>
            {(r.name || r.email).split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-2 truncate font-semibold text-foreground">
              {r.name || "—"}
              {r.clerkId === myClerkId ? <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-primary">You</span> : null}
            </p>
            <p className="truncate text-[12.5px] text-muted-foreground">{r.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      cell: (r) => {
        const lastHead = r.accessRole === "institution_admin" && heads <= 1;
        return (
          <div className="w-[220px] max-w-full">
            <SelectControl
              ariaLabel={`Role for ${r.name || r.email}`}
              value={r.accessRole}
              disabled={lastHead}
              onChange={(v) => void changeRole(r, v)}
              options={ROLE_OPTIONS}
              className="h-10"
            />
            {lastHead ? <p className="mt-1 text-[11.5px] text-muted-foreground">Only placement head</p> : null}
          </div>
        );
      },
    },
    {
      key: "batches",
      header: "Batches",
      hideOnMobile: true,
      cell: (r) => (
        <span className="text-[13px] text-foreground">
          {r.accessRole === "institution_admin" ? "All batches" : r.accessRole === "institution_moderator" ? "All batches (view only)" : (batchesBy.get(r.clerkId) ?? []).join(", ") || "None yet"}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      hideOnMobile: true,
      cell: (r) => (
        <Button
          variant="outline"
          size="sm"
          className="h-9 rounded-lg"
          disabled={r.clerkId === myClerkId || (r.accessRole === "institution_admin" && heads <= 1)}
          onClick={() => setRemoving(r)}
          aria-label={`Remove ${r.email}`}
        >
          <Trash2 className="size-4 text-red-600 dark:text-red-400" aria-hidden />
        </Button>
      ),
    },
  ];

  const inviteCols: Column<InvitationDto>[] = [
    {
      key: "who",
      header: "Invited",
      cell: (i) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted" aria-hidden>
            <Mail className="size-4 text-muted-foreground" />
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-foreground">{i.email}</p>
            <p className="truncate text-[12.5px] text-muted-foreground">
              {STAFF_ROLE_LABEL[i.role] ?? i.role} · sent {relative(i.lastSentAt || i.createdAt)}
              {i.sentCount > 1 ? ` (${i.sentCount}×)` : ""}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "exp",
      header: "Link",
      cell: (i) => <span className="whitespace-nowrap rounded-full bg-amber-500/14 px-2.5 py-1 text-[12px] font-medium text-amber-700 dark:text-amber-300">{untilText(i.expiresAt)}</span>,
    },
    {
      key: "act",
      header: "",
      align: "right",
      cell: (i) => (
        <div className="flex justify-end gap-1.5">
          <Button variant="outline" size="sm" className="h-9 rounded-lg" onClick={() => void resend(i)} aria-label={`Resend invite to ${i.email}`} title="Resend">
            <RefreshCw className="size-4" aria-hidden />
          </Button>
          <Button variant="outline" size="sm" className="h-9 rounded-lg" onClick={() => void copyLink(i)} aria-label={`Copy invite link for ${i.email}`} title="Copy link">
            <Copy className="size-4" aria-hidden />
          </Button>
          <Button variant="outline" size="sm" className="h-9 rounded-lg" onClick={() => setRevoking(i)} aria-label={`Revoke invite for ${i.email}`} title="Revoke">
            <X className="size-4 text-red-600 dark:text-red-400" aria-hidden />
          </Button>
        </div>
      ),
    },
  ];

  const coordinators = staff.filter((s) => s.accessRole === "institution_interview_manager").length;
  const total = chips.length + parseEmails(emailText).emails.length;

  return (
    <div className="space-y-5 lg:space-y-6">
      <KpiStrip
        kpis={[
          { label: "Members", value: loading ? "—" : String(staff.length), hint: `${heads} placement head${heads === 1 ? "" : "s"}`, icon: Users },
          { label: "Pending invites", value: loading ? "—" : String(invites.length), hint: invites.length ? `oldest sent ${relative(invites.map((i) => i.lastSentAt || i.createdAt).sort()[0])}` : "none waiting", icon: Mail },
          { label: "Coordinators", value: loading ? "—" : String(coordinators), hint: "can manage their own batches", icon: ShieldCheck },
        ]}
      />

      <SectionCard title="Invite people" description="Paste one or more emails. Each person gets a secure link that expires in 7 days.">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px_220px_auto] lg:items-end"
        >
          <div className="min-w-0 space-y-1.5">
            <label htmlFor="team-emails" className="block text-[13.5px] font-medium text-foreground">Emails</label>
            <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-xl border border-input bg-background px-2 py-1.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/60">
              {chips.map((c) => (
                <span key={c} className="inline-flex items-center gap-1 rounded-lg bg-primary/12 py-1 pl-2.5 pr-1 text-[13px] font-medium text-foreground">
                  {c}
                  <button type="button" onClick={() => setChips(chips.filter((x) => x !== c))} className="grid size-5 place-items-center rounded text-muted-foreground hover:text-foreground" aria-label={`Remove ${c}`}>
                    <X className="size-3.5" aria-hidden />
                  </button>
                </span>
              ))}
              <input
                id="team-emails"
                value={emailText}
                onChange={(e) => setEmailText(e.target.value)}
                onKeyDown={(e) => {
                  if (["Enter", ",", " ", "Tab"].includes(e.key) && emailText.trim()) {
                    e.preventDefault();
                    addChips(emailText);
                  } else if (e.key === "Backspace" && !emailText && chips.length) setChips(chips.slice(0, -1));
                }}
                onPaste={(e) => {
                  const t = e.clipboardData.getData("text");
                  if (/[\s,;]/.test(t)) {
                    e.preventDefault();
                    addChips(`${emailText} ${t}`);
                  }
                }}
                onBlur={() => emailText.trim() && addChips(emailText)}
                placeholder={chips.length ? "Add another email…" : "name@college.edu, another@college.edu"}
                className="h-8 min-w-[160px] flex-1 bg-transparent px-1.5 text-[14px] text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
          </div>
          <label className="block text-[13.5px] font-medium text-foreground">
            Role
            <SelectControl ariaLabel="Role for new invites" value={role} onChange={setRole} options={ROLE_OPTIONS} className="mt-1.5" />
          </label>
          <div className={cn("min-w-0", role !== "institution_interview_manager" && "opacity-60")}>
            <p className="mb-1.5 text-[13.5px] font-medium text-foreground">Batches they manage</p>
            {role === "institution_interview_manager" ? (
              <MultiSelectFilter label="Batches" options={batches.map((b) => ({ value: b.id, label: b.name }))} value={scope} onChange={setScope} />
            ) : (
              <p className="flex h-11 items-center rounded-xl border border-dashed border-border px-3 text-[13px] text-muted-foreground">{role === "institution_admin" ? "All batches" : "View only, all batches"}</p>
            )}
          </div>
          <Button type="submit" className="h-11 rounded-xl" disabled={sending || !total}>
            {sending ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <Send className="mr-2 size-4" aria-hidden />}
            {total > 1 ? `Send ${total} invites` : "Send invite"}
          </Button>
        </form>
      </SectionCard>

      <SectionCard
        title={tab === "active" ? "Members" : "Pending invites"}
        actions={
          <div role="tablist" aria-label="Team lists" className="inline-flex rounded-xl border border-border bg-background p-1">
            {(["active", "pending"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                type="button"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn("inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-[13.5px] font-medium", tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {t === "active" ? "Active" : "Pending invites"}
                <span className={cn("rounded-full px-1.5 text-[11.5px]", tab === t ? "bg-white/25" : "bg-muted")}>{t === "active" ? staff.length : invites.length}</span>
              </button>
            ))}
          </div>
        }
      >
        {tab === "active" ? (
          <>
            <DataTable
              rows={staff}
              columns={memberCols}
              rowKey={(r) => r.clerkId}
              loading={loading}
              error={error}
              onRetry={() => void load()}
              caption="Institute team"
              mobileTitle={(r) => r.name || r.email}
              mobileActions={(r) => (
                <Button variant="outline" size="sm" className="h-9 rounded-lg" disabled={r.clerkId === myClerkId || (r.accessRole === "institution_admin" && heads <= 1)} onClick={() => setRemoving(r)}>
                  <Trash2 className="mr-1.5 size-4" aria-hidden /> Remove
                </Button>
              )}
              empty={<EmptyState icon={Users} title="No team members yet" description="Invite your placement staff above." />}
            />
            <p className="mt-3 flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <Info className="size-3.5" aria-hidden /> There must always be at least one placement head. To leave, make someone else head first.
            </p>
          </>
        ) : (
          <DataTable
            rows={invites}
            columns={inviteCols}
            rowKey={(r) => r.id}
            loading={loading}
            error={error}
            onRetry={() => void load()}
            caption="Pending team invites"
            mobileTitle={(r) => r.email}
            empty={<EmptyState icon={Mail} title="No pending invites" description="Invites you send appear here until they're accepted." />}
          />
        )}
      </SectionCard>

      <SectionCard title="What each role can do" description="Coordinators only see and manage the batches they are given.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-[13px]">
            <caption className="sr-only">Permissions by role</caption>
            <thead>
              <tr className="text-left text-[11.5px] uppercase tracking-wider text-muted-foreground">
                <th scope="col" className="py-2 font-medium">Can…</th>
                {ROLE_OPTIONS.map((r) => (
                  <th key={r.value} scope="col" className="py-2 text-center font-medium">{r.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CAN.map((row) => (
                <tr key={row.label} className="border-t border-border">
                  <th scope="row" className="py-2.5 text-left font-normal text-foreground">{row.label}</th>
                  {row.v.map((v, i) => (
                    <td key={i} className="py-2.5 text-center">
                      {v === 1 ? <Check className="mx-auto size-4 text-emerald-600 dark:text-emerald-400" aria-label="Yes" /> : v === 2 ? <span className="text-[12px] font-medium text-primary">Own batches</span> : <span className="text-muted-foreground" aria-label="No">—</span>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.name || removing?.email || ""}?`}
        destructive
        confirmLabel="Remove"
        description="They lose access to this institute's workspace straight away. Their personal account stays."
        onConfirm={async () => {
          if (!removing) return;
          await adminApi.removeInstitutionStaff(institutionId, removing.clerkId);
          toast.success("Removed from the team.");
          await load();
        }}
      />
      <ConfirmDialog
        open={!!revoking}
        onOpenChange={(o) => !o && setRevoking(null)}
        title={`Revoke the invite for ${revoking?.email ?? ""}?`}
        destructive
        confirmLabel="Revoke"
        description="The link stops working. You can invite them again later."
        onConfirm={async () => {
          if (!revoking) return;
          await membersApi.revoke(institutionId, revoking.id);
          toast.success("Invite revoked.");
          await load();
        }}
      />
    </div>
  );
}

