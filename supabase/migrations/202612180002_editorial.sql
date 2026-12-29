begin;
alter table public.blog_posts
 add column if not exists image_alt text,
 add column if not exists canonical_path text check (canonical_path is null or canonical_path='' or canonical_path ~ '^/blog/[a-z0-9-]+$'),
 add column if not exists related_service text,
 add column if not exists related_project text,
 add column if not exists review_status text check (review_status in ('pending','approved'));
create table if not exists public.article_aliases(
 slug text primary key, post_id uuid not null references public.blog_posts(id) on delete cascade
);
alter table public.article_aliases enable row level security;
create or replace function public.track_article_slug() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.article_aliases where slug=new.slug and post_id<>new.id) then
 raise exception 'Previous article URL is reserved' using errcode='23505';
 end if;
 if tg_op='UPDATE' and old.slug<>new.slug and old.status='Published' then
 insert into public.article_aliases values(old.slug,old.id) on conflict do nothing;
 end if;
 return new;
end $$;
drop trigger if exists remember_slug on public.blog_posts;
create trigger remember_slug before insert or update of slug on public.blog_posts for each row execute function public.track_article_slug();
create or replace function public.replaced_article(old_slug text) returns text
language sql stable security definer set search_path='' as $$
 select p.slug from public.article_aliases a join public.blog_posts p on p.id=a.post_id
 where a.slug=old_slug and p.slug<>old_slug and p.status='Published' and (p.published_at is null or p.published_at<=now())
$$;
revoke all on function public.replaced_article(text) from public;
grant execute on function public.replaced_article(text) to anon,authenticated;
commit;