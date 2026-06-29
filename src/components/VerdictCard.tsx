import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";

import { EvidenceList } from "./EvidenceList.tsx";
import type { ProviderRun, Verdict } from "../schemas/shared.ts";

type VerdictCardProps = {
  run: ProviderRun | null;
  loading: boolean;
};

const labelIcon = (label: Verdict["label"]) => {
  if (label === "SUPPORTED") {
    return CheckCircle2;
  }
  if (label === "INSUFFICIENT_EVIDENCE") {
    return AlertTriangle;
  }
  return ShieldAlert;
};

export function VerdictCard({ run, loading }: VerdictCardProps) {
  const verdict = run?.verdict;

  if (loading) {
    return (
      <section className="panel verdict-card" aria-label="Verdict">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Verdict</span>
            <h2>Running verification</h2>
          </div>
        </div>
        <div className="verdict-skeleton" />
      </section>
    );
  }

  if (!verdict) {
    return (
      <section className="panel verdict-card" aria-label="Verdict">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Verdict</span>
            <h2>No claim selected</h2>
          </div>
        </div>
      </section>
    );
  }

  const Icon = labelIcon(verdict.label);

  return (
    <section className={`panel verdict-card verdict-${verdict.label.toLowerCase()}`} aria-label="Verdict">
      <div className="verdict-headline">
        <span className="verdict-label">
          <Icon size={18} />
          {verdict.label.replace("_", " ")}
        </span>
        <span>{Math.round(verdict.confidence * 100)}% confidence</span>
      </div>

      <h2>{verdict.oneLine}</h2>
      <p className="claim-text">{verdict.claim}</p>

      <div className="because-list">
        {verdict.because.map((reason, index) => (
          <p key={`${index}-${reason}`}>{reason}</p>
        ))}
      </div>

      <EvidenceList evidence={verdict.evidence} />

      <div className="followup">
        <strong>Follow-up</strong>
        <span>{verdict.recommendedFollowup}</span>
      </div>
    </section>
  );
}
