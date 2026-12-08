-- Fix billing credit recovery after on_hold / paused / cancelled clamping,
-- allow retrying failed webhook rows, safely reassign stale billing_customers
-- mappings for recreated accounts, and allow past_due in status check.
-- Forward-only migration; review and apply before deploying matching app code.

alter table public.billing_subscriptions
  drop constraint if exists billing_subscriptions_status_check;

alter table public.billing_subscriptions
  add constraint billing_subscriptions_status_check
  check (
    status in (
      'pending',
      'active',
      'on_hold',
      'past_due',
      'paused',
      'cancelled',
      'failed',
      'expired'
    )
  );

do $migration$
declare
  definition text;
  needle text;
  replacement text;
begin
  -- 1. Patch apply_dodo_subscription_event:
  --    (a) Restore at least paid_plan_monthly_credit_limit(p_plan_key) when
  --        recovering from a clamped 0 / used_credits balance.
  --    (b) Allow retrying a previously recorded status='failed' webhook_id.
  --    (c) Reassign a stale dodo_customer_id row when an old user_id has no
  --        active subscription (e.g., deleted and recreated Firebase account).
  definition := pg_get_functiondef(
    'public.apply_dodo_subscription_event(text,text,timestamptz,text,text,text,text,text,text,text,text,timestamptz,timestamptz,boolean,timestamptz,jsonb,jsonb)'::regprocedure
  );
  definition := replace(definition, E'\r\n', E'\n');

  needle := $n$resolved_credit_limit := coalesce(
    (select existing.credit_limit from public.billing_credit_balances as existing
     where existing.user_id = p_user_id
       and existing.dodo_subscription_id = p_subscription_id
       and existing.plan_key = p_plan_key and existing.period_end > now()),
    public.paid_plan_monthly_credit_limit(p_plan_key)
  );$n$;
  replacement := $r$resolved_credit_limit := greatest(
    coalesce(
      (select existing.credit_limit from public.billing_credit_balances as existing
       where existing.user_id = p_user_id
         and existing.dodo_subscription_id = p_subscription_id
         and existing.plan_key = p_plan_key and existing.period_end > now()),
      0
    ),
    public.paid_plan_monthly_credit_limit(p_plan_key)
  );$r$;
  if position(needle in definition) = 0 then
    raise exception 'billing_recovery_credit_limit_drift';
  end if;
  definition := replace(definition, needle, replacement);

  needle := $n$    return jsonb_build_object(
      'duplicate', true,
      'status', coalesce(existing_event_status, 'unknown')
    );$n$;
  replacement := $r$    if existing_event_status = 'failed' then
      update public.billing_webhook_events
      set
        event_type = p_event_type,
        event_timestamp = p_event_timestamp,
        payload = p_payload,
        status = 'processing',
        error_message = null,
        processed_at = null
      where webhook_id = p_webhook_id;
    else
      return jsonb_build_object(
        'duplicate', true,
        'status', coalesce(existing_event_status, 'unknown')
      );
    end if;$r$;
  if position(needle in definition) = 0 then
    raise exception 'billing_recovery_webhook_retry_drift';
  end if;
  definition := replace(definition, needle, replacement);

  needle := $n$  insert into public.billing_customers ($n$;
  replacement := $r$  if p_status = 'active' then
    delete from public.billing_customers as stale_customer
    where stale_customer.dodo_customer_id = p_customer_id
      and stale_customer.user_id <> p_user_id
      and not exists (
        select 1 from public.billing_subscriptions as other_active
        where other_active.user_id = stale_customer.user_id
          and other_active.status = 'active'
      );
  end if;

  insert into public.billing_customers ($r$;
  if position(needle in definition) = 0 then
    raise exception 'billing_recovery_customer_reassign_drift';
  end if;
  definition := replace(definition, needle, replacement);

  execute definition;

  -- 2. Patch normalize_billing_credit_cycle() so active cycle rollover also
  --    never preserves a clamped credit_limit below the plan monthly allowance.
  definition := pg_get_functiondef('public.normalize_billing_credit_cycle()'::regprocedure);
  definition := replace(definition, E'\r\n', E'\n');

  needle := $n$      new.credit_limit := coalesce(
        (select existing.credit_limit from public.billing_credit_balances as existing
         where existing.user_id = new.user_id
           and existing.dodo_subscription_id = new.dodo_subscription_id
           and existing.plan_key = new.plan_key and existing.period_end > now()),
        public.paid_plan_monthly_credit_limit(new.plan_key)
      );$n$;
  replacement := $r$      new.credit_limit := greatest(
        coalesce(
          (select existing.credit_limit from public.billing_credit_balances as existing
           where existing.user_id = new.user_id
             and existing.dodo_subscription_id = new.dodo_subscription_id
             and existing.plan_key = new.plan_key and existing.period_end > now()),
          0
        ),
        public.paid_plan_monthly_credit_limit(new.plan_key)
      );$r$;
  if position(needle in definition) = 0 then
    raise exception 'billing_recovery_normalize_cycle_drift';
  end if;
  execute replace(definition, needle, replacement);
end;
$migration$;
