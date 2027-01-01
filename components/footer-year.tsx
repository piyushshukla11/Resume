"use client";

import { useSyncExternalStore } from "react";

// Pages are built ahead of time, so a year written during the build is wrong
// after New Year. React compares it with the browser's year while starting up
// and throws an error when they differ. This starts from the year of the build
// on both sides, then switches to the current one.
const never = () => () => {};
const currentYear = () => new Date().getFullYear();
const BUILD_YEAR = Number(process.env.NEXT_PUBLIC_BUILD_YEAR);

export function FooterYear() {
  const year = useSyncExternalStore(never, currentYear, () => BUILD_YEAR);
  return <span className="footer-year">© {year}</span>;
}
