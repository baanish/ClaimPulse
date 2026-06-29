import { LoaderCircle, ShieldCheck } from "lucide-react";

type VerifyButtonProps = {
  disabled: boolean;
  loading: boolean;
  completedMs: number | null;
  onClick: () => void;
};

export function VerifyButton({ disabled, loading, completedMs, onClick }: VerifyButtonProps) {
  const label = loading
    ? "Gemma agents verifying..."
    : completedMs !== null
      ? `Verified in ${(completedMs / 1000).toFixed(1)}s`
      : "Verify last 30s";

  return (
    <button className="verify-button" type="button" disabled={disabled || loading} onClick={onClick}>
      {loading ? <LoaderCircle className="spin" size={18} /> : <ShieldCheck size={18} />}
      <span>{label}</span>
    </button>
  );
}
