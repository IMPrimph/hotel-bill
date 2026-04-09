import type { CheckResult } from "@/lib/types";

const STATUS_ICONS: Record<string, string> = {
  pass: "\u2705",
  fail: "\u274C",
  warn: "\u26A0\uFE0F",
  skip: "\u23ED\uFE0F",
};

const STATUS_CLASS: Record<string, string> = {
  pass: "check-pass",
  fail: "check-fail",
  warn: "check-warn",
  skip: "check-skip",
};

interface CheckItemProps {
  check: CheckResult;
}

export default function CheckItem({ check }: CheckItemProps) {
  return (
    <div className={`check-item ${STATUS_CLASS[check.status]}`}>
      <span className="check-icon">{STATUS_ICONS[check.status]}</span>
      <div className="check-content">
        <span className="check-label">{check.label}</span>
        <span className="check-message">{check.message}</span>
        {check.expected !== undefined && check.actual !== undefined && (
          <span className="check-detail">
            Expected: &#8377;{check.expected.toFixed(2)} | Actual: &#8377;
            {check.actual.toFixed(2)}
          </span>
        )}
      </div>
    </div>
  );
}
