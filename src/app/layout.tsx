import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VidexPulse Studio — Adaptive AI Workflow Workspace",
  description:
    "Build adaptive, memory-first AI workflows tailored to each user with React Flow, AI-Pilot, and your Personal Twin Context Vault.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="font-sans bg-[#0a0d14] text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
