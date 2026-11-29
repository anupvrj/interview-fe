"use client";

import { usePathname } from "next/navigation";
import { Toaster } from "sonner";

/** Root toasts for marketing/public routes; dashboard and super-admin use DashboardToaster instead. */
export function AppToaster() {
  const pathname = usePathname();
  // Dashboard and super-admin render their own themed DashboardToaster (one toast region per page).
  if (pathname?.startsWith("/dashboard") || pathname?.startsWith("/super-admin")) return null;

  return (
    <Toaster
      position="top-right"
      toastOptions={{
        className: "sonner-toast",
      }}
      richColors
    />
  );
}
