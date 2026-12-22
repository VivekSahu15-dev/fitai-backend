-- FitAI Phase 0: auth foundation

-- 1. Profiles: one row per auth user, created automatically
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can read own profile"
  on public.profiles for select using (auth.uid() = id);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email) values (new.id, lower(new.email));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Credentials: password hashes (scrypt) and login lockout state
create table public.credentials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  password_hash text not null,
  failed_attempts smallint not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

-- 3. One-time codes for signup verification and login
create table public.auth_otps (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  purpose text not null check (purpose in ('signup', 'login')),
  code_hash text not null,
  attempts smallint not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index auth_otps_lookup on public.auth_otps (user_id, purpose, created_at desc);

-- Atomic attempt counter (prevents parallel brute-force guesses)
create function public.bump_otp_attempts(p_id uuid)
returns smallint
language sql
security definer
set search_path = public
as $$
  update public.auth_otps set attempts = attempts + 1 where id = p_id returning attempts;
$$;

revoke all on function public.bump_otp_attempts(uuid) from public, anon, authenticated;
grant execute on function public.bump_otp_attempts(uuid) to service_role;

-- 4. Biometric login: one public key per enrolled device
create table public.biometric_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null unique,
  device_name text,
  public_key text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index biometric_devices_user on public.biometric_devices (user_id);

create table public.biometric_challenges (
  id uuid primary key default gen_random_uuid(),
  device_row_id uuid not null references public.biometric_devices(id) on delete cascade,
  nonce text not null,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- 5. Lock everything down. Only the backend (service role) touches these tables.
alter table public.credentials enable row level security;
alter table public.auth_otps enable row level security;
alter table public.biometric_devices enable row level security;
alter table public.biometric_challenges enable row level security;