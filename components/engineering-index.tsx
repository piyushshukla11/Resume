"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowUpRight, Github, Search, SlidersHorizontal, Sparkles } from "lucide-react";
import type { PortfolioProject, ProjectCategory } from "@/lib/projects";
import { FooterYear } from "@/components/footer-year";
import { WeatherShell } from "@/components/weather-shell";
import { projectKind } from "@/lib/projects";

type CategoryFilter = ProjectCategory | "all";

const filterTabs: { id: CategoryFilter; label: string }[] = [
  { id: "all", label: "All work" },
  { id: "systems", label: "Systems & low-level" },
  { id: "ai", label: "AI & full-stack" },
  { id: "games", label: "Game dev & graphics" },
];

export function EngineeringIndexView({ projects: featured }: { projects: PortfolioProject[] }) {
  const [curated, setCurated] = useState<PortfolioProject[]>([]);
  const projects = [...featured, ...curated];
  const [activeFilter, setActiveFilter] = useState<CategoryFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Owner-approved GitHub repositories from the curation queue. They have no
  // case-study page, so their cards link straight to the repository.
  useEffect(() => {
    let alive = true;
    fetch("/api/projects")
      .then((response) => (response.ok ? response.json() : []))
      .then((data) => {
        if (alive && Array.isArray(data)) setCurated(data as PortfolioProject[]);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const visibleTabs = filterTabs.filter((tab) => tab.id === "all" || projects.some((p) => p.category === tab.id));

  const filteredProjects = projects.filter((project) => {
    const matchesCategory = activeFilter === "all" || project.category === activeFilter;
    if (!matchesCategory) return false;

    if (!searchQuery.trim()) return true;

    const q = searchQuery.toLowerCase().trim();
    const inTitle = project.title.toLowerCase().includes(q);
    const inSubtitle = project.subtitle.toLowerCase().includes(q);
    const inSummary = project.summary.toLowerCase().includes(q);
    const inTags = project.tags.some((t) => t.toLowerCase().includes(q));

    return inTitle || inSubtitle || inSummary || inTags;
  });

  return (
    <WeatherShell className="project-page-shell">
      <header className="hud-header">
        <Link href="/" className="brand-lockup" aria-label="Return to portfolio home">
          <ArrowLeft size={16} />
          <span className="wordmark">ME<span>.</span></span>
          <span className="brand-caption">PIYUSH SHUKLA / WORK</span>
        </Link>
        <div className="hud-actions">
          <Link href="/" className="button button-quiet">
            <ArrowLeft size={13} />
            <span>Portfolio Home</span>
          </Link>
          <a
            href="https://github.com/piyushshukla11"
            target="_blank"
            rel="noreferrer"
            className="button button-primary"
          >
            <Github size={14} />
            <span>GitHub Profile</span>
            <ArrowUpRight size={13} />
          </a>
        </div>
      </header>

      <main className="project-page-main">
        {/* Index Hero Header */}
        <section className="section-wrap project-hero-section">
          <h1 className="project-hero-title">Engineering index<span>.</span></h1>
          <p className="project-hero-subtitle">
            Builds shaped by curiosity, constraints, and the details underneath.
          </p>
          <p className="project-hero-summary">
            Sandboxes that run untrusted code, tools that line up photos of the Moon, and a 3D globe where every
            flat has an ID. Open a project to see the problem, how it works, real code from the repository, and
            what doesn’t work yet.
          </p>

          <div className="index-metrics-banner">
            <div className="index-metric-pill">
              <span className="metric-count">{projects.length.toString().padStart(2, "0")}</span>
              <span className="metric-tag">PROJECTS</span>
            </div>
            <div className="index-metric-pill">
              <span className="metric-count">
                {projects.filter((p) => p.category === "systems").length.toString().padStart(2, "0")}
              </span>
              <span className="metric-tag">SYSTEMS</span>
            </div>
            <div className="index-metric-pill">
              <span className="metric-count">
                {projects.filter((p) => p.category === "ai").length.toString().padStart(2, "0")}
              </span>
              <span className="metric-tag">AI & ML</span>
            </div>
            <div className="index-metric-pill">
              <span className="metric-count">{projects.filter((p) => p.team).length.toString().padStart(2, "0")}</span>
              <span className="metric-tag">BUILT WITH A TEAM</span>
            </div>
          </div>
        </section>

        {/* Filter Controls & Search */}
        <section className="section-wrap project-section">
          <div className="index-controls-bar">
            <div className="filter-bar" role="group" aria-label="Filter engineering projects">
              {visibleTabs.map((tab) => {
                const count = tab.id === "all"
                  ? projects.length
                  : projects.filter((p) => p.category === tab.id).length;
                const isSelected = activeFilter === tab.id;

                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveFilter(tab.id)}
                    className={isSelected ? "is-selected" : ""}
                    aria-pressed={isSelected}
                  >
                    <span>{tab.label}</span>
                    <span>{count.toString().padStart(2, "0")}</span>
                  </button>
                );
              })}
            </div>

            <div className="index-search-wrap">
              <Search size={15} className="index-search-icon" />
              <input
                type="text"
                placeholder="Search by keyword, tag, or technology (e.g. Linux, PyTorch)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="index-search-input"
                aria-label="Search engineering index"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="index-search-clear"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          {/* Results Counter */}
          <div className="index-results-meta">
            <span>
              SHOWING {filteredProjects.length.toString().padStart(2, "0")} OF {projects.length.toString().padStart(2, "0")} PROJECTS
            </span>
            {searchQuery && (
              <span className="index-filter-indicator">
                FILTERED BY: &ldquo;{searchQuery}&rdquo;
              </span>
            )}
          </div>

          {/* Project Grid */}
          {filteredProjects.length > 0 ? (
            <div className="project-grid">
              {filteredProjects.map((project, index) => (
                <Link
                  key={project.id}
                  href={project.featured ? `/projects/${project.id}` : project.githubUrl}
                  {...(project.featured ? {} : { target: "_blank", rel: "noreferrer" })}
                  className="project-card"
                  aria-label={project.featured ? `Open case study webpage for ${project.title}` : `Open ${project.title} on GitHub`}
                >
                  <span className="project-card-top">
                    <span className="project-count">
                      {String(index + 1).padStart(2, "0")} / {project.category.toUpperCase()}
                    </span>
                    <span className="project-open" title="Open case study webpage">
                      <ArrowUpRight size={16} />
                    </span>
                  </span>
                  <span className="project-title">{project.title}</span>
                  <span className="project-subtitle">{project.subtitle}</span>
                  <span className="project-description">{project.summary}</span>
                  <span className="tag-row">
                    {project.tags.slice(0, 5).map((tag) => (
                      <span key={tag} className="tag">{tag}</span>
                    ))}
                  </span>
                  <span className="project-card-foot">
                    <span>{project.featured ? projectKind(project).toUpperCase() : "FROM GITHUB"}</span>
                    <span className="card-webpage-btn">
                      <span>{project.featured ? "READ MORE" : "GITHUB"}</span>
                      <ArrowUpRight size={13} />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="index-empty-box">
              <SlidersHorizontal size={28} />
              <h3>No project matches that.</h3>
              <p>Try another language, such as &ldquo;C&rdquo; or &ldquo;Python&rdquo;, or clear the search.</p>
              <button
                type="button"
                className="button button-primary"
                onClick={() => { setActiveFilter("all"); setSearchQuery(""); }}
              >
                Show all projects
              </button>
            </div>
          )}
        </section>

        {/* Footer Navigation CTA */}
        <section className="section-wrap project-cta-section">
          <div className="project-cta-box">
            <div>
              <h3>Open-source work</h3>
              <p>My pull requests to Godot, Terasology and GDevelop.</p>
            </div>
            <div className="project-cta-actions">
              <Link href="/#open-source" className="button button-primary">
                <Sparkles size={14} />
                <span>See pull requests</span>
                <ArrowUpRight size={13} />
              </Link>
              <Link href="/" className="button button-outline">
                <ArrowLeft size={14} />
                <span>Home</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <Link href="/" className="footer-brand">ME<span>.</span></Link>
        <span>PIYUSH SHUKLA · SYSTEMS / GAMES / SOFTWARE</span>
        <div>
          <Link href="/">HOME</Link>
          <Link href="/work">ENGINEERING INDEX</Link>
          <a href="https://github.com/piyushshukla11" target="_blank" rel="noreferrer">GITHUB</a>
        </div>
        <FooterYear />
      </footer>
    </WeatherShell>
  );
}
