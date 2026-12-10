-- =====================================================================
-- 1) Orçamento por categoria
--    Limite mensal (vale todo mês) por categoria de despesa.
--    escopo 'casal'      → limite da casa: conta as despesas da casa dos dois;
--    escopo 'individual' → meu limite: conta só as minhas despesas individuais.
-- 2) Limpar meus dados (Configurações), com confirmação no servidor.
-- =====================================================================

create table public.orcamentos (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users(id) on delete cascade,
  household_id uuid references public.households(id) on delete set null,
  escopo       public.escopo not null default 'individual',
  categoria_id uuid not null references public.categorias(id) on delete cascade,
  limite_cents bigint not null check (limite_cents > 0),
  -- Percentual do limite a partir do qual o app avisa (ex.: 80%).
  alerta_pct   smallint not null default 80 check (alerta_pct between 1 and 100),
  created_at   timestamptz not null default now()
);

-- Um limite por categoria: por pessoa (individual) e por família (casal).
create unique index orcamentos_individual_uk on public.orcamentos (owner_id, categoria_id) where escopo = 'individual';
create unique index orcamentos_casal_uk      on public.orcamentos (household_id, categoria_id) where escopo = 'casal';

alter table public.orcamentos enable row level security;

create policy orcamentos_select on public.orcamentos for select
  using (public.pode_ver(owner_id, escopo, household_id));
create policy orcamentos_insert on public.orcamentos for insert
  with check (owner_id = auth.uid() and (escopo = 'individual' or household_id = public.my_household_id()));
create policy orcamentos_update on public.orcamentos for update
  using (public.pode_ver(owner_id, escopo, household_id))
  with check (owner_id = auth.uid() or (escopo = 'casal' and household_id = public.my_household_id()));
create policy orcamentos_delete on public.orcamentos for delete
  using (owner_id = auth.uid() or (escopo = 'casal' and household_id = public.my_household_id()));

-- ---------------------------------------------------------------------
-- Limpar meus dados
-- Apaga tudo o que o usuário criou (inclusive itens "da casa" lançados por
-- ele). Mantém o login, o perfil/questionário e a conta conjunta.
-- A confirmação digitada é conferida também aqui, não só na tela.
-- ---------------------------------------------------------------------
create or replace function public.limpar_meus_dados(p_confirmacao text)
returns void language plpgsql security definer set search_path = public as $$
declare
  eu uuid := auth.uid();
begin
  if eu is null then raise exception 'Não autenticado'; end if;
  if p_confirmacao is distinct from 'APAGAR MEUS DADOS' then
    raise exception 'Confirmação inválida';
  end if;

  -- Categorias minhas usadas por lançamentos do cônjuge: solta a referência antes de apagar.
  update public.lancamentos   set categoria_id = null
   where categoria_id in (select id from public.categorias where owner_id = eu) and owner_id <> eu;
  update public.recorrencias  set categoria_id = null
   where categoria_id in (select id from public.categorias where owner_id = eu) and owner_id <> eu;
  update public.parcelamentos set categoria_id = null
   where categoria_id in (select id from public.categorias where owner_id = eu) and owner_id <> eu;

  delete from public.pagamentos_fatura
   where owner_id = eu or cartao_id in (select id from public.cartoes where owner_id = eu);
  delete from public.lancamentos    where owner_id = eu;  -- dízimo/oferta e alocações vão junto (cascade)
  delete from public.recorrencias   where owner_id = eu;
  delete from public.parcelamentos  where owner_id = eu;
  delete from public.orcamentos     where owner_id = eu;
  delete from public.listas_compras where owner_id = eu;  -- itens vão junto
  delete from public.terceiros      where owner_id = eu;
  delete from public.cartoes        where owner_id = eu;
  delete from public.contas         where owner_id = eu;
  delete from public.categorias     where owner_id = eu;
end $$;

revoke execute on function public.limpar_meus_dados(text) from anon;
