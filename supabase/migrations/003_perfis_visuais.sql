-- Perfis visuais declarativos com herança em dois níveis (arquiteturas -> perfis) e vínculo opcional em componentes.
-- Arquivo versionado no repositório; a execução local utiliza o store em memória (seed.json + perfis_visuais.json).

create table if not exists perfis_visuais (
  chave text primary key,
  categoria text not null check (categoria in ('arquitetura', 'perfil')),
  tipo text check (tipo in ('cpu','gpu','placa_mae','memoria','armazenamento','fonte','gabinete','cooler','extra')),
  herda text references perfis_visuais(chave),
  fonte text not null check (fonte like 'https://%'),
  dados jsonb not null default '{}',
  atualizado_em timestamptz not null default now(),
  check (herda is null or herda <> chave)
);

create index if not exists perfis_visuais_tipo on perfis_visuais (tipo);

alter table perfis_visuais enable row level security;
create policy "perfis visuais publicos" on perfis_visuais for select using (true);

alter table componentes add column if not exists perfil_visual text;
create index if not exists componentes_perfil_visual on componentes (perfil_visual);
