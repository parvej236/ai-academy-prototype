"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { LoginForm } from "@/components/login-form";
import { nextParam } from "@/lib/next";
import { useStore } from "@/lib/store";

/* One login for everyone: email or mobile number, and password. Everyone
   lands on the student dashboard (or the page they were sent from); people
   with a mentor or admin role find those panels in the workspace menu. */
export default function Login() {
  const { user, ready } = useStore();
  const router = useRouter();

  // already signed in: carry on
  useEffect(() => {
    if (ready && user) router.replace(nextParam("/app"));
  }, [ready, user, router]);

  return <LoginForm onDone={() => router.push(nextParam("/app"))} />;
}
