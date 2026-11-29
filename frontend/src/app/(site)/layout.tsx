import { SiteFooter, SiteHeader } from "@/components/shell/site";
import { SiteFrame } from "@/components/shell/site-frame";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <SiteFrame>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <SiteFooter />
    </SiteFrame>
  );
}
