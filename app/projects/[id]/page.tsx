import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, CheckCircle2, Cpu, ExternalLink, Github, Layers } from "lucide-react";
import { FooterYear } from "@/components/footer-year";
import { featuredProjects, getProject, projectKind } from "@/lib/projects";
import { WeatherShell } from "@/components/weather-shell";

type Props = {
  params: Promise<{ id: string }>;
};

export async function generateStaticParams() {
  return featuredProjects.map((project) => ({ id: project.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const project = getProject(id);
  if (!project) return { title: "Project Not Found — ME" };
  return {
    title: `${project.title} — Technical Case Study | ME`,
    description: project.summary,
  };
}

export default async function ProjectDetailPage({ params }: Props) {
  const { id } = await params;
  const project = getProject(id);
  if (!project) notFound();

  const otherProjects = featuredProjects.filter((p) => p.id !== project.id);

  return (
    <WeatherShell className="project-page-shell">
      <header className="hud-header">
        <Link href="/" className="brand-lockup" aria-label="Return to portfolio home">
          <ArrowLeft size={16} />
          <span className="wordmark">ME<span>.</span></span>
          <span className="brand-caption">PIYUSH SHUKLA / CASE STUDY</span>
        </Link>
        <div className="hud-actions">
          <Link href="/#work" className="button button-quiet">
            <ArrowLeft size={13} />
            <span>Return to Work</span>
          </Link>
          <Link href="/projects" className="button button-quiet">
            <Layers size={13} />
            <span>All Projects</span>
          </Link>
          <a href={project.githubUrl} target="_blank" rel="noreferrer" className="button button-primary">
            <Github size={14} />
            <span>Source Code</span>
            <ArrowUpRight size={13} />
          </a>
        </div>
      </header>

      <main className="project-page-main">
        {/* Project Hero */}
        <section className="section-wrap project-hero-section">
          <div className="project-hero-badge">
            <span className="status-light" />
            <span className="eyebrow">{projectKind(project).toUpperCase()}</span>
          </div>
          <h1 className="project-hero-title">{project.title}</h1>
          <p className="project-hero-subtitle">{project.subtitle}</p>
          <p className="project-hero-summary">{project.summary}</p>

          <div className="project-repo-banner">
            <a href={project.githubUrl} target="_blank" rel="noreferrer" className="project-repo-link-pill">
              <Github size={15} />
              <span className="repo-label">Code:</span>
              <span className="repo-name">{project.githubUrl.replace("https://github.com/", "")}</span>
              <ArrowUpRight size={13} />
            </a>
            {project.demoUrl && (
              <a href={project.demoUrl} target="_blank" rel="noreferrer" className="project-demo-link-pill">
                <ExternalLink size={14} />
                <span>Live Demo</span>
              </a>
            )}
          </div>

          <div className="tag-row project-hero-tags">
            {project.tags.map((tag) => (
              <span key={tag} className="tag tag-large">{tag}</span>
            ))}
          </div>

          {project.metrics && (
            <div className="project-metrics-grid">
              {project.metrics.map((m) => (
                <div key={m.label} className="metric-card">
                  <span className="metric-label">{m.label}</span>
                  <strong className="metric-value">{m.value}</strong>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Problem & Motivation */}
        {project.problemStatement && (
          <section className="section-wrap project-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">01 / THE PROBLEM</p>
                <h2>What makes it hard<span>.</span></h2>
              </div>
            </div>
            <div className="project-box">
              <p className="project-box-text">{project.problemStatement}</p>
            </div>
          </section>
        )}

        {/* Deep Dive & Invariants */}
        <section className="section-wrap project-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">02 / THE PARTS</p>
              <h2>{project.status === "design" ? "How it would work" : "How it works"}<span>.</span></h2>
            </div>
            <p className="section-aside">From the first step to the last.</p>
          </div>

          <div className="project-architecture-grid">
            {project.architecture.map((item, idx) => {
              const [title, ...descParts] = item.split(":");
              return (
                <article key={item} className="architecture-card">
                  <span className="architecture-step-num">0{idx + 1}</span>
                  <h3>{title.trim()}</h3>
                  <p>{descParts.join(":").trim() || title.trim()}</p>
                </article>
              );
            })}
          </div>

          {/* Interactive Flow visual */}
          <div className="project-flow-visual" aria-label="System flow pipeline">
            {project.architecture.map((item, index) => {
              const shortName = item.split(":")[0];
              return (
                <div key={item} className="flow-node">
                  <span className="flow-step">STAGE 0{index + 1}</span>
                  <strong>{shortName}</strong>
                  {index < project.architecture.length - 1 && <span className="flow-arrow" aria-hidden="true">→</span>}
                </div>
              );
            })}
          </div>
        </section>

        {/* Technical Deep Dive list */}
        {project.technicalDeepDive && (
          <section className="section-wrap project-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">03 / DETAILS</p>
                <h2>A closer look<span>.</span></h2>
              </div>
            </div>
            <div className="deep-dive-list">
              {project.technicalDeepDive.map((detail, idx) => (
                <div key={idx} className="deep-dive-item">
                  <div className="deep-dive-icon"><Cpu size={15} /></div>
                  <p>{detail}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Code Highlight if present */}
        {project.codeHighlight && (
          <section className="section-wrap project-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">04 / CODE</p>
                <h2>From the repository<span>.</span></h2>
              </div>
              <p className="section-aside">Copied as it is, not rewritten for this page.</p>
            </div>
            <div className="code-snippet-box">
              <div className="code-snippet-header">
                <span className="code-snippet-lang">{project.codeHighlight.language.toUpperCase()}</span>
                <a className="code-snippet-file" href={project.codeHighlight.url} target="_blank" rel="noreferrer">{project.codeHighlight.filename} ↗</a>
              </div>
              <pre className="code-snippet-pre">
                <code>{project.codeHighlight.snippet}</code>
              </pre>
            </div>
          </section>
        )}

        {/* Challenges Solved */}
        {project.challengesSolved && project.challengesSolved.length > 0 && (
          <section className="section-wrap project-section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">05 / DECISIONS</p>
                <h2>Tricky parts and limits<span>.</span></h2>
              </div>
            </div>
            <div className="deep-dive-list">
              {project.challengesSolved.map((challenge) => {
                const separator = challenge.indexOf(":");
                const candidate = separator > 0 ? challenge.slice(0, separator).trim() : "";
                const heading = candidate && candidate.split(/\s+/).length <= 6 ? candidate : "";
                const detail = heading ? challenge.slice(separator + 1).trim() : challenge;
                return (
                  <div key={challenge} className="deep-dive-item">
                    <div className="deep-dive-icon"><CheckCircle2 size={15} /></div>
                    <p>{heading && <strong>{heading}: </strong>}{detail}</p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Key Outcomes */}
        <section className="section-wrap project-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">06 / WHERE IT STANDS</p>
              <h2>{project.status === "design" ? "What exists today" : "What it does today"}<span>.</span></h2>
            </div>
          </div>
          <div className="outcomes-grid">
            {project.outcomes.map((outcome, idx) => (
              <div key={idx} className="outcome-card">
                <CheckCircle2 size={16} className="outcome-icon" />
                <p>{outcome}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Action bar */}
        <section className="section-wrap project-cta-section">
          <div className="project-cta-box">
            <div>
              <h2>See for yourself.</h2>
              <p>The code, its history and its limits are on GitHub.</p>
            </div>
            <div className="project-cta-actions">
              <a href={project.githubUrl} target="_blank" rel="noreferrer" className="button button-primary">
                <Github size={15} />
                <span>View on GitHub</span>
                <ArrowUpRight size={13} />
              </a>
              {project.demoUrl && (
                <a href={project.demoUrl} target="_blank" rel="noreferrer" className="button button-outline">
                  <ExternalLink size={15} />
                  <span>Live Demo</span>
                </a>
              )}
            </div>
          </div>
        </section>

        {/* Explore other projects */}
        <section className="section-wrap project-next-section">
          <p className="eyebrow">MORE PROJECTS</p>
          <div className="other-projects-grid">
            {otherProjects.map((other) => (
              <Link key={other.id} href={`/projects/${other.id}`} className="other-project-card">
                <div>
                  <span className="eyebrow">{projectKind(other).toUpperCase()}</span>
                  <h3>{other.title}</h3>
                  <p>{other.subtitle}</p>
                </div>
                <div className="other-project-link-row">
                  <span className="card-webpage-btn">
                    <span>READ MORE</span>
                    <ArrowUpRight size={12} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <Link href="/" className="footer-brand">ME<span>.</span></Link>
        <span>PIYUSH SHUKLA · SYSTEMS / GAMES / SOFTWARE</span>
        <div>
          <Link href="/">HOME</Link>
          <Link href="/projects">ALL PROJECTS</Link>
          <a href="https://github.com/piyushshukla11" target="_blank" rel="noreferrer">GITHUB</a>
        </div>
        <FooterYear />
      </footer>
    </WeatherShell>
  );
}
