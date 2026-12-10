-- =====================================================================
-- Sonhos
-- Um sonho é um cofrinho (contas.tipo = 'cofrinho') marcado como sonho, com
-- descrição e prioridade. Guardar/retirar continuam sendo transferências.
-- Ao realizar, a compra é lançada como despesa paga com o dinheiro do
-- cofrinho e o sonho vai para o mural de conquistas (concluido_em).
-- =====================================================================

alter table public.contas
  add column if not exists sonho                 boolean not null default false,
  add column if not exists descricao             text,
  add column if not exists prioridade            smallint not null default 2 check (prioridade between 1 and 3),
  add column if not exists conquista_nota        text,
  add column if not exists conquista_valor_cents bigint check (conquista_valor_cents is null or conquista_valor_cents > 0);

comment on column public.contas.sonho                 is 'Cofrinho que representa um sonho (aparece na tela Sonhos)';
comment on column public.contas.prioridade            is 'Sonho: 1 alta, 2 média, 3 baixa';
comment on column public.contas.conquista_nota        is 'Sonho realizado: lembrança/comentário do casal';
comment on column public.contas.conquista_valor_cents is 'Sonho realizado: quanto custou de fato';
