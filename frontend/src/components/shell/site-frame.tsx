"use client";

import { usePathname } from "next/navigation";
import { HomeBackdrop } from "@/components/landing/home-backdrop";
import { Assistant } from "@/components/assistant";

/* Wraps the public pages. The home page gets the sky-to-sea backdrop
   behind everything, header and footer included. */
export function SiteFrame({ children }: { children: React.ReactNode }) {
  const home = usePathname() === "/";
  return (
    <div className="relative isolate">
      {home && <HomeBackdrop />}
      {children}
      <Assistant />
    </div>
  );
}
