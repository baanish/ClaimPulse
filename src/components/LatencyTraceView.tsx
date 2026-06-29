import { Timer } from "lucide-react";

import type { LatencyTrace } from "../schemas/shared.ts";

type LatencyTraceViewProps = {
  hero: LatencyTrace | null;
  foil: LatencyTrace | null;
};

const formatStageName = (stage: string) =>
  stage.replace("search_agent:", "").replaceAll("_", " ").replace("job ", "");

export function LatencyTraceView({ hero, foil }: LatencyTraceViewProps) {
  const traces = [
    { label: "Hero", trace: hero },
    { label: "Foil", trace: foil },
  ];

  return (
    <section className="panel latency-panel" aria-label="Latency trace">
      <div className="panel-header">
        <div>
          <span className="eyebrow">Trace</span>
          <h2>Stage latency</h2>
        </div>
        <Timer size={18} />
      </div>

      <div className="trace-columns">
        {traces.map(({ label, trace }) => (
          <div key={label} className="trace-column">
            <div className="trace-title">
              <strong>{label}</strong>
              <span>{trace ? `${trace.totalMs}ms` : "--"}</span>
            </div>
            {(trace?.stages ?? []).map((stage) => (
              <div key={`${label}-${stage.stage}`} className="trace-stage">
                <span>{formatStageName(stage.stage)}</span>
                <strong>{stage.latencyMs}ms</strong>
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
