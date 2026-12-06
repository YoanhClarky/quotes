/** The frame of a sign-in, sign-up or reset page: one narrow column with a title and a sentence. */
export function AuthShell({ id, title, lead, notice, children }: { id: string; title: string; lead?: string; notice?: string | null; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="page-w pb-16 pt-8 sm:pb-28 sm:pt-16">
        <div className="mx-auto max-w-md">
          <h1 id={id} className="text-balance font-serif text-[clamp(1.75rem,4.6vw,2.75rem)] font-medium leading-[1.05] tracking-tight">
            {title}
          </h1>
          {lead ? <p className="mt-3 text-pretty text-base leading-snug text-muted sm:text-lg">{lead}</p> : null}
          {notice ? (
            <p role="status" className="mt-6 border border-line bg-sunken px-3 py-2.5 text-[0.9375rem]">
              {notice}
            </p>
          ) : null}
          {children}
        </div>
      </div>
    </section>
  );
}
