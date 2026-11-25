import { isPaidBillingPlan } from "../billing/policy.ts";

type ReferenceSourceSubscription = {
  isActive?: boolean;
  planKey?: string;
};

export type ReferenceSourceSubscriptionQuery = {
  data?: ReferenceSourceSubscription;
  isSuccess?: boolean;
  isPending?: boolean;
  isFetching?: boolean;
  isFetchedAfterMount?: boolean;
  isError?: boolean;
};

/** True while billing entitlement is still loading or running its initial mount verification. */
export function isReferenceSourceAccessChecking(
  query: ReferenceSourceSubscriptionQuery,
) {
  return (
    query.isPending === true ||
    (query.isFetching === true && query.isFetchedAfterMount !== true)
  );
}

/** Generation credit grants are deliberately not a source-post entitlement. */
export function canOpenReferenceSource(
  query: ReferenceSourceSubscriptionQuery,
) {
  return (
    query.isSuccess === true &&
    !isReferenceSourceAccessChecking(query) &&
    query.isError === false &&
    query.data?.isActive === true &&
    isPaidBillingPlan(query.data.planKey)
  );
}
