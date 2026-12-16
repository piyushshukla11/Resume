// Where people can find Piyush. X shows up once NEXT_PUBLIC_X_URL is set.
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "piyushshukla775314@gmail.com";

export type SocialLink = { id: "linkedin" | "github" | "x" | "mail"; label: string; href: string };

export const SOCIAL_LINKS: SocialLink[] = [
  { id: "linkedin", label: "LinkedIn", href: "https://www.linkedin.com/in/piyush-shukla-dev" },
  { id: "github", label: "GitHub", href: "https://github.com/piyushshukla11" },
  ...(process.env.NEXT_PUBLIC_X_URL ? [{ id: "x" as const, label: "X", href: process.env.NEXT_PUBLIC_X_URL }] : []),
  {
    id: "mail",
    label: "Mail",
    href: `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(CONTACT_EMAIL)}`,
  },
];
