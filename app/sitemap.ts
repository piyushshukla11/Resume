import type { MetadataRoute } from "next";
import { featuredProjects } from "@/lib/projects";
import { siteUrl } from "@/lib/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl();
  const paths = ["/", "/work", "/contact", ...featuredProjects.map((project) => `/projects/${project.id}`)];
  return paths.map((path) => ({ url: new URL(path, base).toString() }));
}
