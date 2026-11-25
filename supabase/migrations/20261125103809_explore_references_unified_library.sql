-- Unified Explore reference catalog (DB-backed library merged backwards-compatibly
-- with static curated catalogs). Powers workflow recipe routing, 70/30 Mobile/Web
-- smart feed targeting, and Excel-driven viral library publishing without deploys.

create table if not exists public.explore_references (
  id text primary key,
  format text not null check (format in ('hook', 'wall_text', 'talking_head', 'slideshow')),
  workflow_recipe text not null check (
    workflow_recipe in (
      'hook_action',
      'hook_vocal',
      'wall_text',
      'talking_head_full',
      'talking_head_demo',
      'talking_head_sandwich',
      'cutout_avatar',
      'slideshow'
    )
  ),
  status text not null default 'published' check (
    status in ('pending_review', 'published', 'rejected', 'archived')
  ),
  product_fit text not null default 'universal' check (
    product_fit in ('mobile_app', 'web_saas', 'universal')
  ),
  sub_library text,
  title text not null,
  video_url text,
  preview_video_url text,
  hook_preview_video_url text,
  poster_url text not null,
  audio_url text,
  audio_sha256 text,
  audio_duration_seconds double precision check (
    audio_duration_seconds is null or (audio_duration_seconds > 0 and audio_duration_seconds <= 600)
  ),
  audio_title text,
  source_sha256 text,
  source_url text,
  source_platform text check (
    source_platform is null or source_platform in ('tiktok', 'instagram', 'youtube', 'manual')
  ),
  view_count bigint,
  duration_seconds double precision check (
    duration_seconds is null or (duration_seconds > 0 and duration_seconds <= 600)
  ),
  aspect_ratio text not null default '9:16' check (aspect_ratio in ('9:16', '16:9', '4:5', '1:1')),
  cut_markers_json jsonb,
  script_json jsonb,
  scene_prompt text,
  slides_json jsonb,
  verified boolean not null default false,
  upload_batch_sequence integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_explore_references_format_status_fit
  on public.explore_references (format, status, product_fit, upload_batch_sequence desc);

create index if not exists idx_explore_references_recipe_status
  on public.explore_references (workflow_recipe, status);

create index if not exists idx_explore_references_source_sha256
  on public.explore_references (source_sha256)
  where source_sha256 is not null;

alter table public.explore_references enable row level security;

drop policy if exists "Authenticated users can read published explore references"
  on public.explore_references;

create policy "Authenticated users can read published explore references"
  on public.explore_references
  for select
  to authenticated
  using (status = 'published');

create or replace function public.touch_explore_references_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_explore_references_updated_at on public.explore_references;

create trigger trg_explore_references_updated_at
  before update on public.explore_references
  for each row
  execute function public.touch_explore_references_updated_at();
