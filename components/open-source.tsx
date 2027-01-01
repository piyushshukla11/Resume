import { ArrowUpRight, GitMerge, GitPullRequest } from "lucide-react";
import { contributionUrl, type Contribution, type ContributionGroup } from "@/lib/contributions";

function StateChip({ item }: { item: Contribution }) {
  if (item.state === "merged") return <span className="pr-state is-merged"><GitMerge size={13} aria-hidden="true" /> Merged</span>;
  if (item.approved) return <span className="pr-state is-approved"><GitPullRequest size={13} aria-hidden="true" /> Approved</span>;
  return <span className="pr-state"><GitPullRequest size={13} aria-hidden="true" /> In review</span>;
}

export function OpenSource({ groups }: { groups: ContributionGroup[] }) {
  const all = groups.flatMap((group) => group.items);
  const merged = all.filter((item) => item.state === "merged").length;
  const open = all.length - merged;
  return (
    <section id="open-source" className="section-wrap open-source-section section-anchor" aria-labelledby="open-source-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">02 ❖ OPEN SOURCE</p>
          <h2 id="open-source-title">Fixing the engines<span>.</span></h2>
        </div>
        <p className="section-aside">
          Pull requests to game engines other people use.<br />
          <strong>{merged} merged</strong>{open > 0 && <>, {open} in review</>}.
        </p>
      </div>
      <div className="pr-groups">
        {groups.map((group) => (
          <article key={group.repo} className="pr-group">
            <header className="pr-group-head">
              <h3>{group.name}</h3>
              <p>{group.about}</p>
            </header>
            <ul className="pr-list">
              {group.items.map((item) => (
                <li key={item.number}>
                  <a className="pr-row" href={contributionUrl(item)} target="_blank" rel="noreferrer">
                    <StateChip item={item} />
                    <span className="pr-body">
                      <strong>{item.title}</strong>
                      {item.summary && <span>{item.summary}</span>}
                    </span>
                    <span className="pr-number">#{item.number} <ArrowUpRight size={14} aria-hidden="true" /></span>
                  </a>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
