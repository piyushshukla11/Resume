import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Contact — ME",
  description: "Contact Piyush Shukla: email, LinkedIn, GitHub and LeetCode.",
};

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
