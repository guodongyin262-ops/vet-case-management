-- 犬心血管与肾脏研究病例管理系统
-- 在 Supabase SQL Editor 中整体执行。所有研究成员仅能登录后访问。
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'teacher' check (role in ('admin','researcher','teacher')),
  created_at timestamptz not null default now()
);

create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null default '{}'::jsonb,
  review_status text not null default '待审核' check (review_status in ('待审核','已审核','需补充')),
  review_note text not null default '',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.followups (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases(id) on delete cascade,
  case_no text,
  followup_date date,
  stage text,
  summary text not null default '',
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create or replace function public.current_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;
drop trigger if exists cases_updated_at on public.cases;
create trigger cases_updated_at before update on public.cases
for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;
alter table public.cases enable row level security;
alter table public.followups enable row level security;

drop policy if exists "profile read self" on public.profiles;
create policy "profile read self" on public.profiles for select to authenticated
using (id = auth.uid() or public.current_role() = 'admin');

drop policy if exists "signed in read cases" on public.cases;
create policy "signed in read cases" on public.cases for select to authenticated using (true);
drop policy if exists "researchers insert cases" on public.cases;
create policy "researchers insert cases" on public.cases for insert to authenticated
with check (public.current_role() in ('admin','researcher'));
drop policy if exists "researchers update cases" on public.cases;
create policy "researchers update cases" on public.cases for update to authenticated
using (public.current_role() in ('admin','researcher'))
with check (public.current_role() in ('admin','researcher'));
-- 教师审核更新通过独立 RPC 完成，避免教师直接改动病例检查数据。
create or replace function public.teacher_review(p_case_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = public
as $$
begin
  if public.current_role() not in ('admin','teacher') then
    raise exception '无审核权限';
  end if;
  if p_status not in ('待审核','已审核','需补充') then
    raise exception '审核状态无效';
  end if;
  update public.cases set review_status=p_status, review_note=coalesce(p_note,'')
  where id=p_case_id;
end; $$;
revoke all on function public.teacher_review(uuid,text,text) from public;
grant execute on function public.teacher_review(uuid,text,text) to authenticated;

drop policy if exists "signed in read followups" on public.followups;
create policy "signed in read followups" on public.followups for select to authenticated using (true);
drop policy if exists "researchers insert followups" on public.followups;
create policy "researchers insert followups" on public.followups for insert to authenticated
with check (public.current_role() in ('admin','researcher'));
drop policy if exists "researchers update followups" on public.followups;
create policy "researchers update followups" on public.followups for update to authenticated
using (public.current_role() in ('admin','researcher'))
with check (public.current_role() in ('admin','researcher'));

-- 首位用户注册后，在 Table Editor -> profiles 中将其 role 改为 admin。
-- 添加带教老师账号：老师先注册，再在 profiles 表中将该用户 role 改为 teacher。
-- 研究录入者 role 设置为 researcher。不要开放匿名读写，不要把 service_role key 放进网页。
