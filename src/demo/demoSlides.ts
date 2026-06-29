export type DemoSlide = {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  bullets: string[];
  metrics: Array<{
    label: string;
    value: string;
    tone: "green" | "amber" | "red";
  }>;
  footer: string;
};

export const NORTHSTAR_SCENARIO_ID = "claimpulse-gemma-benchmark";

export const northstarBullets = [
  "Customer onboarding copy is ready for design review",
  "Pilot dashboard polish is waiting on final screenshots",
  "Launch checklist needs owner updates by Thursday",
  "Support macros are being consolidated into one sheet",
  "Next sync: confirm open questions and blockers",
];

export const northstarSlide: DemoSlide = {
  id: "claimpulse-gemma-benchmark-slide",
  eyebrow: "Standup",
  title: "Arbor Labs standup",
  subtitle: "Weekly product and operations sync",
  bullets: northstarBullets,
  metrics: [
    {
      label: "Open items",
      value: "7",
      tone: "green",
    },
    {
      label: "Blocked",
      value: "2",
      tone: "amber",
    },
    {
      label: "Next review",
      value: "Thu",
      tone: "red",
    },
  ],
  footer: "Arbor Labs internal - customer pilot planning",
};
