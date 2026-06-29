import { Database, FileText, Search } from "lucide-react";

import type { EvidenceResult } from "../schemas/shared.ts";

type EvidenceListProps = {
  evidence: EvidenceResult[];
};

const sourceIcon = {
  chat_log: Database,
  slide: FileText,
  web: Search,
  none: Search,
};

export function EvidenceList({ evidence }: EvidenceListProps) {
  return (
    <div className="evidence-list">
      {evidence.map((item) => {
        const Icon = sourceIcon[item.sourceType];
        return (
          <article key={item.id} className={`evidence-item stance-${item.stance}`}>
            <div className="evidence-topline">
              <span>
                <Icon size={14} />
                {item.title}
              </span>
              <strong>{item.stance}</strong>
            </div>
            <blockquote>{item.quote}</blockquote>
            <div className="evidence-meta">
              <span>{item.author}</span>
              <span>{item.channel}</span>
              <span>{item.timestamp}</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
