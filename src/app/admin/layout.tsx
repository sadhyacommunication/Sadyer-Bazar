import type { Metadata } from "next";
import { LocaleProvider } from "@/i18n/context";

export const metadata: Metadata = {
  title: "Admin Portal | Sadhyer Bazar",
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <LocaleProvider locale="en">{children}</LocaleProvider>;
}
