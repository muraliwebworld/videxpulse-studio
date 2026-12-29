"use client";

import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  // Omit hardcoded localhost so browser requests always hit the active origin
  // (works on vortasi.si, www.vortasi.si, and localhost:3000 automatically).
  baseURL:
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL,
});

export const { signIn, signUp, signOut, useSession } = authClient;
