-- =====================================================================
-- Rendas extras
--
-- Nova origem de receita 'renda_extra' (freela, bônus, venda, comissão...).
-- Como toda receita, gera dízimo/oferta automaticamente. O líquido pode:
--   a) ir para um cofrinho: transferência ligada à receita (gerado_de_id),
--      que sai do orçamento do mês (e, no casal, da contribuição ao fundo);
--   b) ficar no orçamento do mês, somando ao salário.
--
-- Também corrige o resumo do fundo: antes, lançar só uma renda extra no mês
-- fazia o app ignorar o salário estimado do cadastro. Agora a estimativa do
-- salário vale até o salário ser lançado, e as demais receitas somam a ela.
-- =====================================================================

-- Origem 'renda_extra' em lançamentos e recorrências (troca o check da coluna).
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tabela, c.conname
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
     where c.contype = 'c' and a.attname = 'origem_receita'
       and c.conrelid in ('public.lancamentos'::regclass, 'public.recorrencias'::regclass)
  loop
    execute format('alter table %s drop constraint %I', r.tabela, r.conname);
  end loop;
end $$;

alter table public.lancamentos add constraint lancamentos_origem_receita_check
  check (origem_receita in ('salario', 'decimo_terceiro', 'ferias', 'restituicao', 'renda_extra', 'outros'));
alter table public.recorrencias add constraint recorrencias_origem_receita_check
  check (origem_receita in ('salario', 'decimo_terceiro', 'ferias', 'restituicao', 'renda_extra', 'outros'));

insert into public.categorias (nome, tipo, icone, fixa)
select 'Renda extra', 'receita', 'sparkles', false
 where not exists (select 1 from public.categorias where owner_id is null and nome = 'Renda extra');

-- ---------------------------------------------------------------------
-- Resumo do fundo com alocações em cofrinhos e estimativa só do salário.
-- (Muda o tipo de retorno: precisa recriar.)
-- ---------------------------------------------------------------------
drop function if exists public.resumo_fundo(date);

create function public.resumo_fundo(p_mes date)
returns table (
  receitas_cents      bigint,   -- minhas receitas do mês (salário estimado pelo cadastro enquanto não lançado)
  contribuicoes_cents bigint,   -- meu dízimo + oferta (lançados + estimados sobre o salário não lançado)
  alocado_cents       bigint,   -- renda extra que mandei para cofrinhos
  estimado            boolean,  -- meu salário do mês ainda é estimativa?
  fundo_cents         bigint,   -- soma do que cada membro leva ao fundo comum
  fundo_estimado      boolean,  -- algum membro ainda sem salário lançado?
  membros             int
)
language sql stable security definer set search_path = public as $$
  with periodo as (
    select date_trunc('month', p_mes)::date as ini,
           (date_trunc('month', p_mes) + interval '1 month - 1 day')::date as fim
  ),
  base as (
    select p.*,
           coalesce(rec.salario, 0) as salario,
           coalesce(rec.outras, 0)  as outras,
           coalesce(c.total, 0)     as contrib_lancadas,
           coalesce(al.total, 0)    as alocado
      from public.profiles p
      cross join periodo
      left join lateral (
        select sum(l.valor_cents) filter (where l.origem_receita = 'salario')                         as salario,
               sum(l.valor_cents) filter (where l.origem_receita is distinct from 'salario')          as outras
          from public.lancamentos l
         where l.owner_id = p.id and l.tipo = 'receita' and l.terceiro_id is null
           and l.data between periodo.ini and periodo.fim
      ) rec on true
      left join lateral (
        select sum(l.valor_cents) as total
          from public.lancamentos l
          join public.categorias k on k.id = l.categoria_id and k.owner_id is null and k.nome in ('Dízimo', 'Oferta')
         where l.owner_id = p.id and l.tipo = 'despesa' and l.data between periodo.ini and periodo.fim
      ) c on true
      left join lateral (
        select sum(t.valor_cents) as total
          from public.lancamentos t
          join public.lancamentos r on r.id = t.gerado_de_id
         where t.tipo = 'transferencia' and r.owner_id = p.id and r.tipo = 'receita'
           and r.data between periodo.ini and periodo.fim
      ) al on true
     where p.id = auth.uid()
        or (public.my_household_id() is not null and p.household_id = public.my_household_id())
  ),
  por_membro as (
    select b.id,
           b.salario = 0 as estimado,
           ((case when b.salario > 0 then b.salario else b.renda_mensal_cents end) + b.outras)::bigint as receitas,
           (b.contrib_lancadas
             + case when b.salario > 0 then 0
                    else round(b.renda_mensal_cents *
                          ((case when b.dizimista then b.percentual_dizimo else 0 end)
                         + (case when b.ofertante then b.percentual_oferta else 0 end)) / 100)
               end)::bigint as contribuicoes,
           b.alocado::bigint as alocado
      from base b
  )
  select eu.receitas,
         eu.contribuicoes,
         eu.alocado,
         eu.estimado,
         (select sum(receitas - contribuicoes - alocado) from por_membro)::bigint,
         (select bool_or(estimado) from por_membro),
         (select count(*) from por_membro)::int
    from por_membro eu
   where eu.id = auth.uid()
$$;

revoke execute on function public.resumo_fundo(date) from anon;
