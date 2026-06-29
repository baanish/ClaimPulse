import { Gauge, Zap } from "lucide-react";

import type { ProviderRun, VerifyDuelResponse } from "../schemas/shared.ts";

type DuelPanelProps = {
  response: VerifyDuelResponse | null;
  loading: boolean;
};

const formatStage = (stage: string) => stage.replace("search_agent:", "").replaceAll("_", " ");

function ProviderLane({ run, maxMs }: { run: ProviderRun; maxMs: number }) {
  const width = `${Math.max(10, Math.round((run.trace.totalMs / maxMs) * 100))}%`;
  const tokensIn = run.trace.stages.reduce((total, stage) => total + stage.tokensIn, 0);
  const tokensOut = run.trace.stages.reduce((total, stage) => total + stage.tokensOut, 0);

  return (
    <article className={`provider-lane lane-${run.providerRole}`}>
      <div className="provider-meta">
        <div>
          <span>{run.providerRole}</span>
          <strong>{run.providerLabel}</strong>
        </div>
        <div className="provider-time">
          <strong>{run.trace.totalMs}ms</strong>
          <span>
            {run.status} · in {tokensIn} / out {tokensOut}
          </span>
        </div>
      </div>

      <div className="latency-bar" aria-label={`${run.providerLabel} latency ${run.trace.totalMs}ms`}>
        <span style={{ width }} />
      </div>

      <div className="stage-chip-row">
        {run.trace.stages.slice(0, 5).map((stage) => (
          <span key={stage.stage} className={stage.success ? "stage-chip" : "stage-chip failed"}>
            {formatStage(stage.stage)}
          </span>
        ))}
      </div>
    </article>
  );
}

export function DuelPanel({ response, loading }: DuelPanelProps) {
  if (loading) {
    return (
      <section className="panel duel-panel" aria-label="Provider duel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Duel</span>
            <h2>Providers racing</h2>
          </div>
          <Gauge size={18} />
        </div>
        <div className="duel-loading">
          <span />
          <span />
        </div>
      </section>
    );
  }

  if (!response) {
    return (
      <section className="panel duel-panel" aria-label="Provider duel">
        <div className="panel-header">
          <div>
            <span className="eyebrow">Duel</span>
            <h2>Replay ready</h2>
          </div>
          <Gauge size={18} />
        </div>
      </section>
    );
  }

  const maxMs = Math.max(response.hero.trace.totalMs, response.foil.trace.totalMs, 1);

  return (
    <section className="panel duel-panel" aria-label="Provider duel">
      <div className="panel-header">
        <div>
          <span className="eyebrow">Duel</span>
          <h2>Provider race</h2>
        </div>
        <span className="faster-pill">
          <Zap size={16} />
          {response.fasterMultiplier.toFixed(1)}x faster
        </span>
      </div>

      <div className="provider-lanes">
        <ProviderLane run={response.hero} maxMs={maxMs} />
        <ProviderLane run={response.foil} maxMs={maxMs} />
      </div>
      <p className="duel-recap">{response.recap}</p>
    </section>
  );
}
