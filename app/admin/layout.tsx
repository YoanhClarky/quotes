import type { Metadata } from "next";
import Link from "next/link";

import { currentAdmin } from "@/lib/admin/auth";
import { getPool } from "@/lib/db/pool";
import { activityReady, unseenCount } from "@/lib/visual/activity";

import { logoutAction } from "./actions";
import { ActivityBadge } from "./_components/activity-badge";

export const metadata: Metadata = {
  title: { default: "Administration", template: "%s · Administration" },
  robots: { index: false, follow: false, nocache: true },
};

const NAV = [
  { href: "/admin", label: "Tableau de bord" },
  { href: "/admin/quotes", label: "Citations" },
  { href: "/admin/authors", label: "Auteurs" },
  { href: "/admin/themes", label: "Thèmes" },
  { href: "/admin/creations", label: "Liens publics" },
  { href: "/admin/activity", label: "Activité" },
  { href: "/admin/reviews", label: "Avis" },
  { href: "/admin/import", label: "Importer" },
];

/**
 * The chrome of the back office. It only draws: whether a page may be seen is decided by the page
 * itself (`requireAdmin`), because a layout does not run again when one navigates between pages.
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await currentAdmin();
  // New since the administrator last looked at the activity: shown next to its menu item.
  let unseen = 0;
  if (admin) {
    try {
      const db = getPool();
      if (await activityReady(db)) unseen = await unseenCount(db, admin.email);
    } catch {
      // Never let a count take the back office down.
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line">
        <div className="page-w flex flex-wrap items-center justify-between gap-x-8 gap-y-3 py-4">
          <p className="font-brand text-xl font-medium">
            Quotes <span className="eyebrow ms-2">administration</span>
          </p>
          {admin && (
            <>
              <nav aria-label="Administration" className="order-last flex w-full flex-wrap gap-x-6 gap-y-1 sm:order-none sm:w-auto">
                {NAV.map((item) => (
                  <Link key={item.href} href={item.href} prefetch={false} className="py-1 text-[0.9375rem] font-semibold hover:text-accent">
                    {item.label}
                    {item.href === "/admin/activity" ? <ActivityBadge initial={unseen} /> : null}
                  </Link>
                ))}
              </nav>
              <form action={logoutAction} className="flex items-center gap-3">
                <span className="hidden text-sm text-muted sm:inline">{admin.email}</span>
                <button type="submit" className="h-9 border border-line px-3 text-sm font-semibold hover:border-fg">
                  Se déconnecter
                </button>
              </form>
            </>
          )}
        </div>
      </header>
      <main className="page-w flex-1 py-8 sm:py-10">{children}</main>
    </div>
  );
}
