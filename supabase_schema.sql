-- Run this SQL in your Supabase SQL Editor if these tables are not created yet.

create extension if not exists "pgcrypto";

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'New Chat',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  image_url text,
  sources jsonb,
  mode text default 'chat',
  created_at timestamptz not null default now()
);

create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at asc);

create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  content text not null,
  category text not null default 'general',
  created_at timestamptz not null default now()
);
