"use client";

import { useQuery } from "@tanstack/react-query";
import { getCurrentUserIdToken } from "@/lib/firebase/auth";
import { requestWorkflowSchedule } from "@/lib/explore/workflow-schedule-transport";

export function useBackgroundScheduleAvailability(owner: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["explore-background-scheduling", owner],
    enabled: enabled && !!owner,
    staleTime: 60000,
    retry: false,
    queryFn: async () => {
      try {
        const reply = await requestWorkflowSchedule(
          { token: () => getCurrentUserIdToken(owner!), fetch },
          "/api/explore/schedules?configOnly=1",
        );
        return reply.enabled === true;
      } catch {
        return false;
      }
    },
  });
}
