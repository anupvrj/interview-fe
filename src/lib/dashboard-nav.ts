import { INSTITUTE_NAV_ITEMS } from "@/lib/institute-nav";
import { canAccessInstituteNav, type InstituteNavSegment } from "@/lib/institute-access";
import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  FileText,
  BarChart3,
  Crown,
  User,
  FileEdit,
  Briefcase,
  Building2,
  Users,
  UsersRound,
  CalendarClock,
  Settings,
  Receipt,
  Layers,
  Code2,
  Network,
  BarChart2,
  UserPlus,
  ClipboardList,
  Award,
  Plug,
  Shield,
  Share2,
  Waypoints,
} from "lucide-react";
import type { AccessRole, User as ApiUser } from "@/lib/api";
import { isPathAllowedForRole, type ActiveRole } from "@/lib/roles";

/** Label of the "Subscription" item in the institute workspace (same link; the page says who manages the plan). */
export const INSTITUTE_PLAN_NAV_LABEL = "Institute plan";

/**
 * @deprecated Students in the institute workspace no longer see the Subscription item at all
 * (see {@link withoutInstitutePlanForStudent}). Retained for the managed-surfaces contract test.
 * The "Subscription" item reads "Institute plan" in the institute workspace; everything else is unchanged.
 */
export function withInstitutePlanLabel<T extends { href: string; title: string }>(item: T, inInstituteWorkspace: boolean): T {
  return inInstituteWorkspace && item.href === "/dashboard/plan" ? { ...item, title: INSTITUTE_PLAN_NAV_LABEL } : item;
}

/**
 * A student in the institute workspace has no personal subscription — the plan is the institute's —
 * so drop the "Subscription" nav item entirely. The /dashboard/plan page itself still shows a
 * managed message for direct visits. Personal users and staff keep their nav unchanged.
 */
export function withoutInstitutePlanForStudent(
  items: DashboardNavItem[],
  isWorkspaceStudent: boolean,
): DashboardNavItem[] {
  if (!isWorkspaceStudent) return items;
  return items.filter((item) => item.href !== "/dashboard/plan");
}

export type DashboardNavAccent = {
  iconBg: string;
  iconText: string;
  activeIconBg: string;
};

export type DashboardNavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  accent: DashboardNavAccent;
  locked?: boolean;
  featureKey?: string;
  description?: string;
  badge?: string;
  /** Rose pulsing chip. Used for time-sensitive items such as a live hackathon. */
  badgeTone?: "live";
  /** Small group heading shown above this item in the sidebar (e.g. "Manage"). */
  sectionLabel?: string;
  /** Rendered at the bottom of the sidebar, below a spacer (e.g. Profile). */
  pinBottom?: boolean;
};

const accent = {
  purple: {
    iconBg: "bg-[#7367F0]/12",
    iconText: "text-[#7367F0]",
    activeIconBg: "bg-white/20",
  },
  emerald: {
    iconBg: "bg-emerald-500/12",
    iconText: "text-emerald-600",
    activeIconBg: "bg-white/20",
  },
  blue: {
    iconBg: "bg-sky-500/12",
    iconText: "text-sky-600",
    activeIconBg: "bg-white/20",
  },
  cyan: {
    iconBg: "bg-cyan-500/12",
    iconText: "text-cyan-600",
    activeIconBg: "bg-white/20",
  },
  indigo: {
    iconBg: "bg-indigo-500/12",
    iconText: "text-indigo-600",
    activeIconBg: "bg-white/20",
  },
  violet: {
    iconBg: "bg-violet-500/12",
    iconText: "text-violet-600",
    activeIconBg: "bg-white/20",
  },
  rose: {
    iconBg: "bg-rose-500/12",
    iconText: "text-rose-600",
    activeIconBg: "bg-white/20",
  },
  amber: {
    iconBg: "bg-amber-500/12",
    iconText: "text-amber-600",
    activeIconBg: "bg-white/20",
  },
  orange: {
    iconBg: "bg-orange-500/12",
    iconText: "text-orange-600",
    activeIconBg: "bg-white/20",
  },
  slate: {
    iconBg: "bg-slate-500/12",
    iconText: "text-slate-600",
    activeIconBg: "bg-white/20",
  },
} as const;

const baseMenuItems: DashboardNavItem[] = [
  {
    title: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    accent: accent.purple,
  },
  {
    title: "AI Resume Builder",
    href: "/dashboard/resumes",
    icon: FileEdit,
    accent: accent.emerald,
    featureKey: "resume_builder",
  },
  {
    title: "AI Interview Practice",
    href: "/dashboard/interviews",
    icon: FileText,
    accent: accent.blue,
    featureKey: "ai_interview",
  },
  {
    title: "Practice Coding Round",
    href: "/dashboard/coding-interviews",
    icon: Code2,
    accent: accent.cyan,
    featureKey: "coding_practice",
  },
  {
    title: "Practice System Design",
    href: "/dashboard/system-design",
    icon: Network,
    accent: accent.indigo,
    featureKey: "system_design",
  },
  {
    title: "Peer Interviews",
    href: "/dashboard/peer-interviews",
    icon: UsersRound,
    accent: accent.violet,
    featureKey: "peer_interviews",
  },
  {
    title: "Job Tracker",
    href: "/dashboard/job-tracker",
    icon: Briefcase,
    accent: accent.blue,
    featureKey: "job_tracker",
  },
  {
    title: "iX Report",
    href: "/dashboard/ix-report",
    icon: Award,
    accent: accent.purple,
    featureKey: "ix_report",
  },
  {
    title: "Skill Graph",
    href: "/dashboard/skill-graph",
    icon: Waypoints,
    accent: accent.indigo,
    featureKey: "skill_graph",
  },
  {
    title: "Interviewer Dashboard",
    href: "/dashboard/peer-interviews/interviewer",
    icon: CalendarClock,
    accent: accent.cyan,
    featureKey: "peer_interviews",
  },
  {
    title: "Analytics",
    href: "/dashboard/analytics",
    icon: BarChart3,
    accent: accent.amber,
    featureKey: "analytics",
  },
  {
    title: "Subscription",
    href: "/dashboard/plan",
    icon: Crown,
    accent: accent.orange,
  },
  {
    title: "Affiliate",
    href: "/dashboard/affiliate",
    icon: Share2,
    accent: accent.violet,
  },
  {
    title: "My Profile",
    href: "/dashboard/profile",
    icon: User,
    accent: accent.slate,
  },
  {
    title: "Identity",
    href: "/dashboard/identity-verification",
    icon: Shield,
    accent: accent.cyan,
  },
  {
    title: "AI Connectors",
    href: "/dashboard/profile/connectors",
    icon: Plug,
    accent: accent.violet,
    featureKey: "api_connector",
  },
];

export function isPlatformAdmin(accessRole: AccessRole | null): boolean {
  return accessRole === "super_admin";
}

export function getDashboardNavItems(
  accessRole: AccessRole | null,
  institutionId: string | null,
  activeRole?: ActiveRole | null,
): DashboardNavItem[] {
  const isStaff =
    accessRole === "institution_admin" ||
    accessRole === "institution_interview_manager" ||
    accessRole === "institution_moderator";
  const isInstitutionAdmin =
    activeRole === "institution_admin" || (!activeRole && isStaff);

  if (isInstitutionAdmin && institutionId) {
    // One institute menu (src/lib/institute-nav.ts), filtered by what this role may open.
    const base = `/dashboard/institute/${institutionId}`;
    const allowed = INSTITUTE_NAV_ITEMS.filter((item) =>
      canAccessInstituteNav(accessRole, (item.segment || "overview") as InstituteNavSegment),
    );
    let lastGroup = "";
    const items: DashboardNavItem[] = allowed.map((item) => {
      const showLabel = item.group === "Manage" && lastGroup !== "Manage";
      lastGroup = item.group;
      return {
        title: item.title,
        href: item.segment ? `${base}/${item.segment}` : base,
        icon: item.icon,
        accent: item.accent,
        ...(showLabel ? { sectionLabel: "Manage" } : {}),
        ...(item.pinBottom ? { pinBottom: true } : {}),
      };
    });
    return items;
  }

  if (isInstitutionAdmin && !institutionId) {
    return [
      {
        title: "Institution",
        href: "/dashboard/institute",
        icon: Building2,
        accent: accent.purple,
      },
      {
        title: "Your Profile",
        href: "/dashboard/profile",
        icon: User,
        accent: accent.slate,
      },
      {
        title: "AI Connectors",
        href: "/dashboard/profile/connectors",
        icon: Plug,
        accent: accent.violet,
        featureKey: "api_connector",
      },
    ];
  }

  return [...baseMenuItems];
}

const INTERVIEWER_DASHBOARD_NAV_ITEM: DashboardNavItem = {
  title: "Interviewer Dashboard",
  href: "/dashboard/peer-interviews/interviewer",
  icon: CalendarClock,
  accent: accent.cyan,
  featureKey: "peer_interviews",
};

const PEER_APPLICATION_NAV_ITEM: DashboardNavItem = {
  title: "Interviewer application",
  href: "/dashboard/peer-interviews/interviewer",
  icon: CalendarClock,
  accent: accent.amber,
  featureKey: "peer_interviews",
};

const PEER_APPLY_NAV_ITEM: DashboardNavItem = {
  title: "Become an Interviewer",
  href: "/dashboard/peer-interviews/interviewer/apply",
  icon: UserPlus,
  accent: accent.emerald,
  featureKey: "peer_interviews",
};

function insertAfterPeerInterviews(
  items: DashboardNavItem[],
  ...extras: DashboardNavItem[]
): DashboardNavItem[] {
  if (extras.length === 0) return items;
  const peerIdx = items.findIndex(
    (item) => item.href === "/dashboard/peer-interviews",
  );
  const insertAt = peerIdx === -1 ? items.length : peerIdx + 1;
  return [...items.slice(0, insertAt), ...extras, ...items.slice(insertAt)];
}

const PEER_EARNINGS_NAV_ITEM: DashboardNavItem = {
  title: "Peer — Earnings",
  href: "/dashboard/peer-interviews/interviewer/earnings",
  icon: Receipt,
  accent: accent.violet,
  featureKey: "peer_interviews",
};

const PEER_BOOKINGS_NAV_ITEM: DashboardNavItem = {
  title: "Peer — Bookings",
  href: "/dashboard/peer-interviews/interviewer/bookings",
  icon: ClipboardList,
  accent: accent.blue,
  featureKey: "peer_interviews",
};

/** Scope peer nav: approved interviewers get the hub; pending users get application status only. */
export function withPeerNavItems(
  items: DashboardNavItem[],
  peer: ApiUser["peer"] | null | undefined,
): DashboardNavItem[] {
  const status = peer?.interviewerStatus;
  const isApprovedInterviewer = peer?.isInterviewer === true;

  let next = items.filter(
    (item) =>
      item.href !== "/dashboard/peer-interviews/interviewer" &&
      item.href !== "/dashboard/peer-interviews/bookings",
  );

  if (isApprovedInterviewer) {
    next = insertAfterPeerInterviews(next, INTERVIEWER_DASHBOARD_NAV_ITEM);
    const hubIdx = next.findIndex(
      (item) => item.href === INTERVIEWER_DASHBOARD_NAV_ITEM.href,
    );
    if (hubIdx !== -1) {
      const peerExtras: DashboardNavItem[] = [];
      if (!next.some((item) => item.href === PEER_BOOKINGS_NAV_ITEM.href)) {
        peerExtras.push(PEER_BOOKINGS_NAV_ITEM);
      }
      if (!next.some((item) => item.href === PEER_EARNINGS_NAV_ITEM.href)) {
        peerExtras.push(PEER_EARNINGS_NAV_ITEM);
      }
      if (peerExtras.length > 0) {
        next = [
          ...next.slice(0, hubIdx + 1),
          ...peerExtras,
          ...next.slice(hubIdx + 1),
        ];
      }
    }
  } else if (status === "pending" || status === "suspended") {
    next = insertAfterPeerInterviews(next, PEER_APPLICATION_NAV_ITEM);
  }

  const shouldShowApply =
    peer && !peer.isInterviewer && !peer.interviewerStatus;
  if (!shouldShowApply) return next;

  const profileIdx = next.findIndex(
    (item) => item.href === "/dashboard/profile",
  );
  if (profileIdx === -1) return [...next, PEER_APPLY_NAV_ITEM];

  return [
    ...next.slice(0, profileIdx + 1),
    PEER_APPLY_NAV_ITEM,
    ...next.slice(profileIdx + 1),
  ];
}

const RECRUITER_DASHBOARD_NAV_ITEM: DashboardNavItem = {
  title: "Recruiter Dashboard",
  href: "/dashboard/ix-recruiter",
  icon: Briefcase,
  accent: accent.violet,
  featureKey: "ix_recruiter",
};

const HIRE_TALENT_NAV_ITEM: DashboardNavItem = {
  title: "Hire iX Talent",
  href: "/dashboard/ix-recruiter/candidates",
  icon: UsersRound,
  accent: accent.emerald,
  featureKey: "ix_recruiter",
};

const SHORTLISTED_TALENTS_NAV_ITEM: DashboardNavItem = {
  title: "Shortlisted Talents",
  href: "/dashboard/ix-recruiter/shortlisted",
  icon: ClipboardList,
  accent: accent.blue,
  featureKey: "ix_recruiter",
};

const RECRUITER_APPLICATION_NAV_ITEM: DashboardNavItem = {
  title: "Recruiter application",
  href: "/dashboard/ix-recruiter/apply",
  icon: Briefcase,
  accent: accent.amber,
  featureKey: "ix_recruiter",
};

const RECRUITER_APPLY_NAV_ITEM: DashboardNavItem = {
  title: "Become a Recruiter",
  href: "/dashboard/ix-recruiter/apply",
  icon: UserPlus,
  accent: accent.emerald,
  featureKey: "ix_recruiter",
};

/** Scope recruiter nav: approved recruiters get the workspace; pending users get application status only. */
export function withRecruiterNavItems(
  items: DashboardNavItem[],
  recruiter: ApiUser["recruiter"] | null | undefined,
): DashboardNavItem[] {
  const status = recruiter?.recruiterStatus;
  const isApprovedRecruiter = recruiter?.isRecruiter === true;

  // Anchor recruiter entries right after the iX Report item when present.
  const anchorIdx = items.findIndex(
    (item) => item.href === "/dashboard/ix-report",
  );
  const insertAt = anchorIdx === -1 ? items.length : anchorIdx + 1;

  if (isApprovedRecruiter) {
    return [
      ...items.slice(0, insertAt),
      RECRUITER_DASHBOARD_NAV_ITEM,
      HIRE_TALENT_NAV_ITEM,
      SHORTLISTED_TALENTS_NAV_ITEM,
      ...items.slice(insertAt),
    ];
  }

  if (status === "pending" || status === "suspended") {
    return [
      ...items.slice(0, insertAt),
      RECRUITER_APPLICATION_NAV_ITEM,
      ...items.slice(insertAt),
    ];
  }

  // No recruiter profile yet — offer to apply (placed after profile).
  const profileIdx = items.findIndex(
    (item) => item.href === "/dashboard/profile",
  );
  if (profileIdx === -1) return [...items, RECRUITER_APPLY_NAV_ITEM];
  return [
    ...items.slice(0, profileIdx + 1),
    RECRUITER_APPLY_NAV_ITEM,
    ...items.slice(profileIdx + 1),
  ];
}

/**
 * Scope the sidebar to the active role. super_admin (and a null/unknown role)
 * sees every item; other roles only keep items they're allowed to open.
 */
export function filterNavByActiveRole(
  items: DashboardNavItem[],
  activeRole: ActiveRole | null,
  profile:
    | Pick<ApiUser, "institutionId" | "peer" | "recruiter">
    | null
    | undefined,
): DashboardNavItem[] {
  if (!activeRole || activeRole === "super_admin") return items;
  return items.filter((item) =>
    isPathAllowedForRole(activeRole, item.href, profile),
  );
}

export function filterNavByFeatures(
  items: DashboardNavItem[],
  isHrefVisible: (href: string, featureKey?: string) => boolean,
): DashboardNavItem[] {
  return items.filter((item) => isHrefVisible(item.href, item.featureKey));
}
