"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, ArrowRight, ArrowUpRight, Cloud, Command, Github, Linkedin, Menu, X } from "lucide-react";
import { useWeather } from "@/components/weather-provider";
import { resolveWeatherState } from "@/lib/weather-state";
import { WeatherCanvas } from "@/components/weather-canvas";
import { AdminDrawer } from "@/components/admin-drawer";
import { FooterYear } from "@/components/footer-year";
import { OpenSource } from "@/components/open-source";
import { CommandPalette } from "@/components/command-palette";
import type { ContributionGroup } from "@/lib/contributions";
import { featuredProjects, projectKind } from "@/lib/projects";
import type { PortfolioProject } from "@/lib/projects";
import type { WeatherCondition, WeatherMode } from "@/lib/weather";

const modes: { id: WeatherMode; label: string }[] = [
  { id: "auto", label: "Live weather" }, { id: "rain", label: "Rain" }, { id: "clear-day", label: "Clear day" },
  { id: "clear-night", label: "Clear night" }, { id: "cloudy", label: "Cloud cover" }, { id: "snow", label: "Snow" }, { id: "mist", label: "Mist" },
];
const stacks = [
  { label: "SYSTEMS & CORE", items: ["C", "Python", "Java", "Kotlin", "Android dev", "C++"] },
  { label: "GAME DEV & 3D", items: ["C#", "Unity", "Blender"] },
  { label: "WEB, DATA & AI", items: ["JavaScript", "React", "Node.js", "Gemini API", "CesiumJS", "SQL"] },
];
const conditionLabels: Record<WeatherCondition, string> = {
  clear: "Clear", "partly-cloudy": "Clouds", cloudy: "Overcast", fog: "Fog", rain: "Rain", snow: "Snow", thunderstorm: "Storm",
};
const pad = (value: number) => String(value).padStart(2, "0");
const projectTotal = featuredProjects.length;
const teamTotal = featuredProjects.filter((project) => project.team).length;
const systemsTotal = featuredProjects.filter((project) => project.category === "systems").length;
const aiTotal = featuredProjects.filter((project) => project.category === "ai").length;
const highlightProjects = ["voyage", "ulpin-cadastre"]
  .map((id) => featuredProjects.find((project) => project.id === id))
  .filter((project): project is PortfolioProject => Boolean(project));
const isStackPrimary = (item: string) =>
  !["unity", "c++", "blender", "sql"].includes(item.toLowerCase());
const milestones = [
  { date: "2025 — PRESENT", title: "Robotics & Artificial Intelligence", detail: "Undergraduate studies · Bengaluru", mark: "01" },
  { date: "NOV – DEC 2026", title: "First pull requests merged", detail: "Two in Terasology, one in the Godot Engine", mark: "02" },
  { date: "HACK MALENADU ’26", title: "PRISM · Top 12 finalist", detail: "AI-powered customer review intelligence", mark: "03" },
  { date: "RIFT ’26", title: "Systems under constraints", detail: "Competitive build sprint and prototype work", mark: "04" },
  { date: "YUGAANTAR", title: "Ideas into working systems", detail: "Hackathon prototyping across software and hardware", mark: "05" },
  { date: "ONGOING", title: "Hardware & IoT experiments", detail: "Prototyping at the edge of software and physical systems", mark: "06" },
];

export function Portfolio({ openSource }: { openSource: ContributionGroup[] }) {
  const router = useRouter();
  const { weather, mode, localHour, setMode, minimal, setMinimal, refreshLocation, error } = useWeather();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "piyushshukla775314@gmail.com";
  const leetcodeUsername = process.env.NEXT_PUBLIC_LEETCODE_USERNAME || "zogratis_775314";
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); setPaletteOpen((open) => !open); }
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "m") { event.preventDefault(); setAdminOpen(true); }
      if (event.key === "Escape") { setPaletteOpen(false); setAdminOpen(false); setMobileMenu(false); }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);

  const { weatherClass } = useMemo(() => resolveWeatherState(weather, mode, localHour), [weather, mode, localHour]);
  // Show that live weather is live: "Live 29° Clear".
  const liveLabel = weather && weather.source === "open-meteo" && Number.isFinite(weather.temperature)
    ? `Live ${Math.round(weather.temperature)}° ${weather.condition === "partly-cloudy" && weather.cloudCover < 40 ? "Fair" : conditionLabels[weather.condition]}`
    : "Live weather";

  return <div className={`site-shell ${weatherClass}${minimal ? " focus-mode" : ""}`}>
    <WeatherCanvas onProjectSelect={(target) => router.push(target === "work" ? "/work" : `/projects/${target}`)} />
    <header className="hud-header">
      <a className="brand-lockup" href="#top" aria-label="ME, return to top"><span className="wordmark">ME<span>.</span></span></a>
      <button className="mobile-menu-button" aria-label={mobileMenu ? "Close navigation" : "Open navigation"} aria-expanded={mobileMenu} aria-controls="main-navigation" onClick={() => setMobileMenu((value) => !value)}>{mobileMenu ? <X size={18} /> : <Menu size={18} />}</button>
      <nav id="main-navigation" className={`primary-nav${mobileMenu ? " is-open" : ""}`} aria-label="Main navigation">
        <Link href="/work" onClick={() => setMobileMenu(false)}>Work</Link>
        <a href="#open-source" onClick={() => setMobileMenu(false)}>Open source</a>
        <a href="#stack" onClick={() => setMobileMenu(false)}>Stack</a>
        <a href="#competitive" onClick={() => setMobileMenu(false)}>Competitive</a>
        <a href="#experience" onClick={() => setMobileMenu(false)}>Experience</a>
        <Link href="/contact" onClick={() => setMobileMenu(false)}>Contact</Link>
      </nav>
      <div className="hud-actions">
        <div className="weather-control">
          <label htmlFor="weather-mode" className="sr-only">Weather simulator</label>
          <select
            id="weather-mode"
            value={mode}
            onChange={(event) => {
              const value = event.target.value;
              // "Use my location" is an action, not a mode: switch to live
              // weather and ask the browser for a precise position.
              const nextMode = (value === "locate" ? "auto" : value) as WeatherMode;
              setMode(nextMode);
              if (nextMode === "auto") {
                refreshLocation();
              }
            }}
            aria-label="Weather simulator"
          >
            {modes.map((item) => <option value={item.id} key={item.id}>{item.id === "auto" ? liveLabel : item.label}</option>)}
            <option value="locate">Use my location</option>
          </select>
          <Cloud size={14} />
        </div>
        <a
          href="/ME.pdf"
          target="_blank"
          rel="noopener noreferrer"
          className="export-button"
          download="ME.pdf"
          title="Download my resume as a PDF"
        >
          <ArrowDownToLine size={14} />
          <span>Resume PDF</span>
        </a>
      </div>
    </header>

    {error && <span className="weather-error" role="status">{error}</span>}

    <main id="top">
      <section className="hero section-wrap" aria-labelledby="hero-title">
        <div className="hero-content">
          <p className="eyebrow hero-eyebrow"><span className="status-light" /> ❖ KEEP ON BUILDING ❖</p>
          <h1 id="hero-title">I push pixels until<br />they push <em>back.</em></h1>
          <p className="hero-copy">I’m Piyush Shukla — a robotics and artificial intelligence undergrad drawn to the layers beneath the interface. I build execution systems, useful AI, and playful worlds.</p>
          <div className="hero-actions"><Link className="button button-primary" href="/work">Explore the index <ArrowRight size={15} /></Link><a className="button button-outline" href="https://github.com/piyushshukla11" target="_blank" rel="noreferrer"><Github size={15} /> GitHub <ArrowUpRight size={13} /></a></div>
        </div>
        <a className="scroll-cue" href="#work"><span /> SCROLL TO EXPLORE</a>
      </section>

      <section id="work" className="section-wrap work-section section-anchor" aria-labelledby="work-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">01 ❖ SELECTED WORK</p>
            <h2 id="work-title">Engineering index<span>.</span></h2>
          </div>
          <p className="section-aside">Builds shaped by curiosity, constraints,<br />and the details underneath.</p>
        </div>

        {/* Portal Gateway to Dedicated Engineering Index */}
        <div className="index-gateway-card">
          <div className="index-gateway-header">
            <div className="gateway-badge">
              <span className="status-light" />
              <span>{projectTotal} PROJECTS · {teamTotal} BUILT WITH A TEAM</span>
            </div>
            <Link href="/work" className="button button-primary">
              <span>Open Index</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div className="gateway-domain-grid">
            <div className="gateway-domain-item">
              <span className="domain-index">01</span>
              <h4>Systems & Low-Level</h4>
              <p>Sandboxes that run untrusted code in C, with Linux namespaces, cgroups and seccomp.</p>
              <span className="domain-count">{pad(systemsTotal)} PROJECTS</span>
            </div>
            <div className="gateway-domain-item">
              <span className="domain-index">02</span>
              <h4>AI & Computer Vision</h4>
              <p>Lining up photos of the Moon, reading product reviews, and answering spoken questions.</p>
              <span className="domain-count">{pad(aiTotal)} PROJECTS</span>
            </div>
            <div className="gateway-domain-item">
              <span className="domain-index">03</span>
              <h4>Games & 3D</h4>
              <p>Fixes for open-source game engines, and a 3D globe where every flat has its own ID.</p>
              <a className="domain-count" href="#open-source">SEE OPEN SOURCE ↓</a>
            </div>
          </div>

          {/* Featured flagship preview cards */}
          <div className="gateway-preview-section">
            <div className="gateway-preview-title">
              <span>TWO TO START WITH</span>
              <Link href="/work" className="gateway-view-all">
                <span>See all {projectTotal}</span>
                <ArrowRight size={13} />
              </Link>
            </div>
            <div className="project-grid">
              {highlightProjects.map((project, index) => (
                <Link key={project.id} href={`/projects/${project.id}`} className="project-card">
                  <span className="project-card-top">
                    <span className="project-count">{String(index + 1).padStart(2, "0")} / {project.category.toUpperCase()}</span>
                    <span className="project-open" title="Open case study webpage"><ArrowUpRight size={16} /></span>
                  </span>
                  <span className="project-title">{project.title}</span>
                  <span className="project-subtitle">{project.subtitle}</span>
                  <span className="project-description">{project.summary}</span>
                  <span className="tag-row">
                    {project.tags.slice(0, 4).map((tag) => (
                      <span key={tag} className="tag">{tag}</span>
                    ))}
                  </span>
                  <span className="project-card-foot">
                    <span>{projectKind(project).toUpperCase()}</span>
                    <span className="card-webpage-btn" aria-label={`Open ${project.title} webpage`}>
                      <span>READ MORE</span>
                      <ArrowUpRight size={13} />
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </div>

          {/* Launchpad Banner */}
          <div className="index-launchpad-row">
            <div className="launchpad-text">
              <strong>Everything in one place</strong>
              <p>All {projectTotal} projects, with search, filters and how each one works.</p>
            </div>
            <Link href="/work" className="index-launchpad-btn">
              <span>OPEN THE INDEX ({projectTotal})</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>

      <OpenSource groups={openSource} />

      <section id="stack" className="section-wrap stack-section section-anchor" aria-labelledby="stack-title">
        <div className="section-heading"><div><p className="eyebrow">03 ❖ TOOLING & CRAFT</p><h2 id="stack-title">A practical toolkit<span>.</span></h2></div><p className="section-aside">The tools change. The instinct to understand<br />the system stays.</p></div>
        <div className="stack-matrix">
          {stacks.map((group, groupIndex) => {
            const sortedItems = [...group.items].sort((a, b) => {
              const aPrimary = isStackPrimary(a);
              const bPrimary = isStackPrimary(b);
              if (aPrimary && !bPrimary) return -1;
              if (!aPrimary && bPrimary) return 1;
              return 0;
            });
            return (
              <article className="stack-group" key={group.label}>
                <div className="stack-group-head">
                  <span className="stack-number">0{groupIndex + 1}</span>
                  <h3>{group.label}</h3>
                </div>
                <div className="stack-items">
                  {sortedItems.map((item) => (
                    <span
                      key={item}
                      className={isStackPrimary(item) ? "stack-primary" : ""}
                    >
                      {item}
                    </span>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section id="competitive" className="section-wrap competitive-section section-anchor" aria-labelledby="competitive-title">
        <div className="section-heading"><div><p className="eyebrow">04 ❖ PROBLEM SOLVING</p><h2 id="competitive-title">Think in constraints<span>.</span></h2></div><p className="section-aside">Practice that carries back into the code:<br />clear invariants, measured trade-offs.</p></div>
        <div className="competitive-grid">
          <a className="profile-card" href={`https://leetcode.com/u/${encodeURIComponent(leetcodeUsername)}/`} target="_blank" rel="noreferrer">
            <span className="profile-mark">LC</span>
            <span className="profile-body">
              <span className="eyebrow">PROFILE</span>
              <strong>LeetCode</strong>
              <small>Dynamic programming · graphs · trees & algorithms</small>
            </span>
            <ArrowUpRight size={16} />
          </a>
          <div className="principle-card"><span className="eyebrow">WORKING PRINCIPLE</span><p>“Make the invariant visible. Let the code explain the rest.”</p><span className="principle-signature">P / ENGINEERING NOTES</span></div>
        </div>
      </section>

      <section id="experience" className="section-wrap experience-section section-anchor" aria-labelledby="experience-title">
        <div className="section-heading"><div><p className="eyebrow">05 ❖ EDUCATION & MILESTONES</p><h2 id="experience-title">Learning by building<span>.</span></h2></div><p className="section-aside">A timeline of rooms entered, ideas tested,<br />and systems made real.</p></div>
        <div className="timeline">{milestones.map((item) => <article className="timeline-row" key={item.mark}><span className="timeline-mark">{item.mark}</span><span className="timeline-date">{item.date}</span><div className="timeline-copy"><h3>{item.title}</h3><p>{item.detail}</p></div><span className="timeline-dot" /></article>)}</div>
      </section>

      <section id="contact" className="section-wrap contact-section section-anchor" aria-labelledby="contact-title">
        <div className="contact-orbit" aria-hidden="true"><span /><span /><span /></div>
        <div className="contact-content"><p className="eyebrow">06 ❖ OPEN CHANNEL</p><h2 id="contact-title">Let’s make<br /><em>something matter.</em></h2><p>For systems engineering, game development, internships, or a curious technical conversation.</p><div className="contact-actions">{email ? <a className="button button-primary" href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}`} target="_blank" rel="noreferrer">Start a conversation <ArrowUpRight size={15} /></a> : <a className="button button-primary" href="https://github.com/piyushshukla11" target="_blank" rel="noreferrer">Reach out on GitHub <ArrowUpRight size={15} /></a>}<a className="button button-outline" href="https://www.linkedin.com/in/piyush-shukla-dev" target="_blank" rel="noreferrer"><Linkedin size={15} /> LinkedIn</a><Link className="button button-outline" href="/contact">View Profile & Contact Page <ArrowRight size={14} /></Link></div></div>
      </section>
    </main>

    <footer className="site-footer"><a href="#top" className="footer-brand">ME<span>.</span></a><span>PIYUSH SHUKLA · SYSTEMS / GAMES / SOFTWARE</span><div><Link href="/work">WORK</Link><Link href="/contact">CONTACT</Link><a href="https://github.com/piyushshukla11" target="_blank" rel="noreferrer">GITHUB</a><a href="https://www.linkedin.com/in/piyush-shukla-dev" target="_blank" rel="noreferrer">LINKEDIN</a><button onClick={() => setPaletteOpen(true)}><Command size={12} /> COMMANDS</button></div><FooterYear /></footer>

    <button className="command-hint" onClick={() => setPaletteOpen(true)} aria-label="Open command palette"><Command size={14} /><span>COMMANDS</span><kbd>⌘ K</kbd></button>
    <AdminDrawer open={adminOpen} onClose={() => setAdminOpen(false)} />
    <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} email={email} onToggleFocus={() => setMinimal(!minimal)} />
  </div>;
}
