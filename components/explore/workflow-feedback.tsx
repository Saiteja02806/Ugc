import type { ReactNode } from "react";

/** Keep workflow feedback in its own section and out of the results overlay. */
export function WorkflowFeedback({ id, children, active = true, className }: { id: string; children: ReactNode; active?: boolean; className?: string }) {
  return <div id={id} hidden={!active} className={className}>{children}</div>;
}
