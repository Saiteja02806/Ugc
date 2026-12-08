import "server-only";

import { createAuthEmailHandlers } from "./email-handlers";
import { consumeAuthEmailLimit } from "./email-rate-limit";
import { deliverAuthEmail, getAuthEmailConfiguration } from "./email-service";
import { requireFirebaseIdentity } from "../firebase/server-auth";

export function getAuthEmailHandlers(schedule: (work: () => Promise<void>) => void) {
  return createAuthEmailHandlers({
    authenticate: requireFirebaseIdentity,
    ensureConfigured: getAuthEmailConfiguration,
    consumeLimit: consumeAuthEmailLimit,
    deliver: async (kind, email, intent) => {
      try {
        await deliverAuthEmail(kind, email, intent);
      } catch (error) {
        const status =
          typeof (error as { status?: unknown })?.status === "number"
            ? (error as { status: number }).status
            : null;
        console.error("Auth email delivery error detail", {
          kind,
          message:
            error instanceof Error
              ? error.message.slice(0, 200)
              : "Unknown error",
          name: error instanceof Error ? error.name : "Error",
          status,
        });
        throw error;
      }
    },
    schedule,
    reportFailure: (kind) => console.error("Auth email delivery failed", { kind }),
  });
}
