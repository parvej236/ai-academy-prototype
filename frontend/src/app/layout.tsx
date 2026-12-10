import type { Metadata } from "next";
import { Inter, Noto_Serif_Bengali } from "next/font/google";
import { StoreProvider } from "@/lib/store";
import { Toaster } from "@/components/ui";
import { SkipLink } from "@/components/shell/skip-link";
import { themeScript } from "@/lib/theme";
import "./globals.css";

// English: Inter everywhere, for body text and headings alike.
// Bangla: SutonnyOMJ when the visitor has it (see globals.css), otherwise
// Noto Serif Bengali, the closest free Unicode face with real bold weights.
const inter = Inter({ variable: "--font-body", subsets: ["latin"], display: "swap" });
const bangla = Noto_Serif_Bengali({ variable: "--font-bangla", subsets: ["bengali"], weight: ["400", "500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "AI Academy — trade and customs training by Tradevics AI", template: "%s · AI Academy" },
  description:
    "Courses, AI case simulations, exams and expert-led live classes for importers, C&F agents and tax practitioners in Bangladesh.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${bangla.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-dvh">
        <div className="ambient" aria-hidden />
        <StoreProvider>
          <SkipLink />
          {children}
          <Toaster />
        </StoreProvider>
      </body>
    </html>
  );
}
