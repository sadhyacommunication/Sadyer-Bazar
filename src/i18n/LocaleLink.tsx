"use client";

import React from "react";
import Link, { type LinkProps } from "next/link";
import { useI18n } from "./context";
import { localizeHref } from "./href";
import type { Locale } from "./config";

export interface LocaleLinkProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">,
    Omit<LinkProps, "href"> {
  href: string;
  localeOverride?: Locale;
}

/**
 * Drop-in replacement for `next/link` that prefixes storefront paths with
 * `/${locale}` while leaving external URLs, anchors, `/admin`, and `/api` untouched.
 */
export default function LocaleLink({
  href,
  localeOverride,
  children,
  ...rest
}: LocaleLinkProps) {
  const { locale } = useI18n();
  const targetLocale = localeOverride ?? locale;
  const resolvedHref = localizeHref(targetLocale, href);

  return (
    <Link href={resolvedHref} {...rest}>
      {children}
    </Link>
  );
}
