"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Mail, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminApi } from "@/lib/api";
import { ConfirmDialog } from "./ConfirmDialog";
import { DataTable, type Column } from "./DataTable";
import { SectionCard } from "./layout";
import { EmptyState } from "./states";
import { SelectField, TextField } from "./form";

export const STAFF_ROLE_OPTIONS = [
  { value: "institution_admin", label: "Placement head (full access)" },
  { value: "institution_interview_manager", label: "Placement coordinator" },
  { value: "institution_moderator", label: "Faculty / viewer (read only)" },
];
export const STAFF_ROLE_LABEL: Record<string, string> = Object.fromEntries(STAFF_ROLE_OPTIONS.map((o) => [o.value, o.label.replace(/ \(.*\)$/, "")]));
const ROLE_LABEL = STAFF_ROLE_LABEL;

type StaffRow = { clerkId: string; name: string; email: string; accessRole: string };

/** Invite, list and remove an institute's staff (used by super admin and the institute's Settings). */
export function StaffManager({ institutionId }: { institutionId: string }) {
  const [rows, setRows] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("institution_admin");
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<StaffRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await adminApi.listInstitutionStaff(institutionId));
    } catch {
      setError("We couldn't load the admins.");
    } finally {
      setLoading(false);
    }
  }, [institutionId]);
  useEffect(() => {
    void load();
  }, [load]);

  const invite = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("Enter a valid email.");
      return;
    }
    setInviting(true);
    try {
      const r = await adminApi.inviteInstitutionStaff(institutionId, { email: email.trim().toLowerCase(), staffRole: role });
      toast.success(r.message || "Invitation sent.");
      setEmail("");
      await load();
    } catch (e) {
      toast.error((e as { response?: { data?: { message?: string } } }).response?.data?.message || "Couldn't send the invitation.");
    } finally {
      setInviting(false);
    }
  };

  const columns: Column<StaffRow>[] = [
    { key: "name", header: "Name", sortValue: (r) => r.name, cell: (r) => <span className="font-medium">{r.name || "—"}</span> },
    { key: "email", header: "Email", sortValue: (r) => r.email },
    { key: "role", header: "Role", cell: (r) => ROLE_LABEL[r.accessRole] ?? r.accessRole },
    {
      key: "actions",
      header: "",
      align: "right",
      hideOnMobile: true,
      cell: (r) => (
        <Button variant="ghost" size="sm" className="h-9 rounded-lg text-red-700 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300" onClick={() => setRemoving(r)} aria-label={`Remove ${r.email}`}>
          <Trash2 className="size-4" aria-hidden />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <SectionCard title="Invite an admin" description="They get an email invitation to set up their sign-in.">
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void invite();
          }}
          className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_260px_auto] sm:items-end"
        >
          <TextField label="Email" type="email" value={email} onChange={setEmail} placeholder="name@college.edu" />
          <SelectField label="Role" value={role} onChange={setRole} options={STAFF_ROLE_OPTIONS} />
          <Button type="submit" className="h-11 rounded-xl" disabled={inviting}>
            {inviting ? <Loader2 className="mr-2 size-4 animate-spin" aria-hidden /> : <UserPlus className="mr-2 size-4" aria-hidden />} Invite
          </Button>
        </form>
      </SectionCard>
      <SectionCard title="Admins and coordinators">
        <DataTable
          rows={rows}
          columns={columns}
          rowKey={(r) => r.clerkId}
          loading={loading}
          error={error}
          onRetry={() => void load()}
          caption="Institute staff"
          mobileActions={(r) => (
            <Button variant="outline" size="sm" className="h-9 rounded-lg text-red-700 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300" onClick={() => setRemoving(r)}>
              <Trash2 className="mr-1.5 size-4" aria-hidden /> Remove
            </Button>
          )}
          empty={<EmptyState icon={Mail} title="No admins yet" description="Invite the placement head above." />}
        />
      </SectionCard>
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.email ?? ""}?`}
        destructive
        confirmLabel="Remove"
        description="They lose access to this institute's workspace. Their personal account stays."
        onConfirm={async () => {
          if (!removing) return;
          await adminApi.removeInstitutionStaff(institutionId, removing.clerkId);
          toast.success("Removed.");
          await load();
        }}
      />
    </div>
  );
}

