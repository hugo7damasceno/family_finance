import { useState } from 'react'
import { PiggyBank, Repeat, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/Button'
import { Aviso } from '@/components/ui/Card'
import { Escolha } from '@/components/ui/Escolha'
import { Input, MoneyInput, Select } from '@/components/ui/Field'
import { mesDaFatura, useCartoes } from '@/features/cartoes/api'
import { ehCofrinho, useContasAtivas, useTransferir } from '@/features/contas/api'
import { useCriarParcelamento } from '@/features/parcelamentos/api'
import { criarRecorrenciaDoLancamento } from '@/features/recorrencias/api'
import { useTerceiros } from '@/features/terceiros/api'
import { cn } from '@/lib/cn'
import { hojeISO, nomeDoMes } from '@/lib/datas'
import { formatarBRL, percentual } from '@/lib/money'
import { mensagemDeErro } from '@/lib/queries'
import { supabase, traduzirErro } from '@/lib/supabase'
import type { Escopo, Lancamento, OrigemReceita } from '@/types/database'
import { ORIGENS_RECEITA, useCategorias, useExcluirLancamento, useSalvarLancamento, type DadosLancamento } from './api'

interface Props {
  lancamento?: Lancamento
  /** Valores iniciais para um novo lançamento (ex.: atalho "Lançar 13º"). */
  inicial?: Partial<DadosLancamento>
  onConcluir: () => void
}

/** Valor do campo "Pago com": 'conta:<id>', 'cartao:<id>' ou '' (não informado). */
function codificarOrigem(d: Pick<DadosLancamento, 'conta_id' | 'cartao_id'>): string {
  if (d.cartao_id) return `cartao:${d.cartao_id}`
  if (d.conta_id) return `conta:${d.conta_id}`
  return ''
}

export function FormLancamento({ lancamento, inicial, onConcluir }: Props) {
  const { user, profile, household } = useAuth()
  const { data: categorias = [] } = useCategorias()
  const { data: contas = [] } = useContasAtivas()
  const { data: cartoes = [] } = useCartoes()
  const { data: terceiros = [] } = useTerceiros()
  const salvar = useSalvarLancamento()
  const criarParcelamento = useCriarParcelamento()
  const excluir = useExcluirLancamento()
  const transferir = useTransferir()
  // Renda extra: o que fazer com o líquido (cofrinho ou orçamento do mês).
  const [destinoExtra, setDestinoExtra] = useState<'orcamento' | 'cofrinho'>('orcamento')
  const [cofrinhoId, setCofrinhoId] = useState('')
  const [valorGuardar, setValorGuardar] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [confirmarExclusao, setConfirmarExclusao] = useState(false)
  const [numParcelas, setNumParcelas] = useState(1)
  const [repetir, setRepetir] = useState(false)
  const [salvandoRecorrencia, setSalvandoRecorrencia] = useState(false)

  const gerado = Boolean(lancamento?.gerado_de_id)
  const parcela = Boolean(lancamento?.parcelamento_id)
  // Motivos de bloqueio exibidos nos campos (cursor e texto abaixo do campo).
  const BLOQUEIO_GERADO = 'Calculado a partir da receita de origem. Edite a receita para mudar.'
  const deOutroMembro = Boolean(lancamento && lancamento.owner_id !== user?.id)

  const [d, setD] = useState<DadosLancamento>(() => ({
    tipo: lancamento?.tipo === 'receita' ? 'receita' : (inicial?.tipo ?? 'despesa'),
    origem_receita: lancamento?.origem_receita ?? inicial?.origem_receita ?? 'salario',
    descricao: lancamento?.descricao ?? inicial?.descricao ?? '',
    valor_cents: lancamento?.valor_cents ?? inicial?.valor_cents ?? 0,
    data: lancamento?.data ?? hojeISO(),
    categoria_id: lancamento?.categoria_id ?? null,
    escopo: lancamento?.escopo ?? 'individual',
    pago: lancamento?.pago ?? true,
    observacao: lancamento?.observacao ?? null,
    conta_id: lancamento?.conta_id ?? null,
    cartao_id: lancamento?.cartao_id ?? inicial?.cartao_id ?? null,
    terceiro_id: lancamento?.terceiro_id ?? inicial?.terceiro_id ?? null,
  }))
  const set = <K extends keyof DadosLancamento>(k: K, v: DadosLancamento[K]) => setD((a) => ({ ...a, [k]: v }))

  const cartaoSelecionado = d.tipo === 'despesa' ? cartoes.find((c) => c.id === d.cartao_id) : undefined
  const ativos = cartoes.filter((c) => !c.arquivado || c.id === d.cartao_id)
  const parcelado = !lancamento && d.tipo === 'despesa' && numParcelas > 1
  const reembolso = d.tipo === 'receita' && Boolean(d.terceiro_id)
  const deTerceiro = d.tipo === 'despesa' && Boolean(d.terceiro_id)
  const terceirosAtivos = terceiros.filter((t) => !t.arquivado || t.id === d.terceiro_id)
  const cofrinhos = contas.filter(ehCofrinho)
  // Pergunta "guardar em cofrinho?" para receitas que não são o salário.
  const perguntaDestino =
    !lancamento && d.tipo === 'receita' && !reembolso && d.origem_receita !== 'salario' && !repetir
  const guardar = perguntaDestino && destinoExtra === 'cofrinho'

  // Receita já existente: mostra se parte dela foi para um cofrinho.
  const { data: alocacoes = [] } = useQuery({
    queryKey: ['lancamentos', 'alocacoes', lancamento?.id],
    enabled: lancamento?.tipo === 'receita',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('lancamentos')
        .select('id, valor_cents, conta_destino_id')
        .eq('gerado_de_id', lancamento!.id)
        .eq('tipo', 'transferencia')
      if (error) throw error
      return data as { id: string; valor_cents: number; conta_destino_id: string }[]
    },
  })

  const categoriasDoTipo = categorias.filter(
    (c) => c.tipo === d.tipo && !(d.tipo === 'despesa' && ['Dízimo', 'Oferta'].includes(c.nome) && !gerado),
  )

  function categoriaDaOrigem(origem: OrigemReceita): string | null {
    const nome = ORIGENS_RECEITA.find((o) => o.valor === origem)?.categoria
    return categorias.find((c) => c.owner_id === null && c.nome === nome)?.id ?? null
  }

  function escolherOrigem(valor: string) {
    const [tipo, id] = valor.split(':')
    setD((a) => ({
      ...a,
      conta_id: tipo === 'conta' ? id : null,
      cartao_id: tipo === 'cartao' ? id : null,
      // Compra no cartão só é "paga" quando a fatura for paga.
      pago: tipo === 'cartao' ? false : a.pago,
    }))
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!d.descricao.trim()) return setErro('Informe uma descrição.')
    if (d.valor_cents <= 0) return setErro('Informe um valor maior que zero.')
    if (d.tipo === 'despesa' && !d.categoria_id && !deTerceiro) return setErro('Escolha uma categoria.')
    if (parcelado && d.valor_cents < numParcelas) return setErro('Valor muito baixo para esse número de parcelas.')
    if (guardar) {
      if (!cofrinhoId) return setErro('Escolha o cofrinho.')
      if (!d.conta_id) return setErro('Informe em qual conta o dinheiro entrou, para transferir ao cofrinho.')
      if (d.conta_id === cofrinhoId) return setErro('A conta de entrada e o cofrinho precisam ser diferentes.')
      if (valorAGuardar <= 0) return setErro('Informe quanto guardar.')
      if (valorAGuardar > d.valor_cents) return setErro('O valor a guardar é maior que a receita.')
    }
    const dados: DadosLancamento = {
      ...d,
      descricao: d.descricao.trim(),
      observacao: d.observacao?.trim() || null,
      categoria_id: reembolso ? null : d.tipo === 'receita' ? categoriaDaOrigem(d.origem_receita!) : d.categoria_id,
      pago: cartaoSelecionado ? (lancamento?.pago ?? false) : d.pago,
    }
    try {
      if (parcelado) {
        await criarParcelamento.mutateAsync({
          descricao: dados.descricao,
          valor_total_cents: dados.valor_cents,
          num_parcelas: numParcelas,
          data_primeira: dados.data,
          categoria_id: dados.categoria_id,
          escopo: household ? dados.escopo : 'individual',
          cartao_id: dados.cartao_id,
          conta_id: dados.conta_id,
          pagas: 0,
          terceiro_id: dados.terceiro_id,
        })
      } else if (repetir && !lancamento) {
        setSalvandoRecorrencia(true)
        const recorrenciaId = await criarRecorrenciaDoLancamento(
          {
            tipo: dados.tipo,
            origem_receita: dados.origem_receita,
            descricao: dados.descricao,
            valor_cents: dados.valor_cents,
            categoria_id: dados.categoria_id,
            conta_id: dados.conta_id,
            cartao_id: dados.cartao_id,
            escopo: household ? dados.escopo : 'individual',
            data: dados.data,
          },
          user!.id,
          profile?.household_id ?? null,
        )
        await salvar.mutateAsync({ dados: { ...dados, recorrencia_id: recorrenciaId } })
      } else {
        const receitaId = await salvar.mutateAsync({ id: lancamento?.id, dados })
        if (guardar) {
          const origem = contas.find((c) => c.id === dados.conta_id)
          const destino = contas.find((c) => c.id === cofrinhoId)
          try {
            await transferir.mutateAsync({
              conta_id: dados.conta_id!,
              conta_destino_id: cofrinhoId,
              valor_cents: valorAGuardar,
              data: dados.data,
              descricao: `Guardado em ${destino?.nome ?? 'cofrinho'} — ${dados.descricao}`,
              escopo: origem?.escopo === 'casal' && destino?.escopo === 'casal' ? 'casal' : 'individual',
              gerado_de_id: receitaId,
            })
          } catch (err) {
            // A receita já foi salva: avisa sem perder o que deu certo.
            setErro(
              `A receita foi salva, mas não foi possível guardar no cofrinho (${traduzirErro(mensagemDeErro(err))}). ` +
                'Use “Guardar” na tela de Contas e cofrinhos.',
            )
            return
          }
        }
      }
      onConcluir()
    } catch (err) {
      setErro(traduzirErro(mensagemDeErro(err)))
    } finally {
      setSalvandoRecorrencia(false)
    }
  }

  async function onExcluir() {
    if (!lancamento) return
    try {
      await excluir.mutateAsync(lancamento.id)
      onConcluir()
    } catch (err) {
      setErro(traduzirErro(mensagemDeErro(err)))
    }
  }

  const dizimoPrevisto =
    d.tipo === 'receita' && profile?.dizimista ? percentual(d.valor_cents, profile.percentual_dizimo) : 0
  const ofertaPrevista =
    d.tipo === 'receita' && profile?.ofertante ? percentual(d.valor_cents, profile.percentual_oferta) : 0
  const liquidoExtra = Math.max(0, d.valor_cents - dizimoPrevisto - ofertaPrevista)
  const valorAGuardar = valorGuardar ?? liquidoExtra

  if (lancamento?.tipo === 'transferencia') {
    const nome = (id: string | null) => contas.find((c) => c.id === id)?.nome ?? '—'
    return (
      <div className="flex flex-col gap-4">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between">
            <dt className="text-slate-500">De</dt>
            <dd className="font-medium">{nome(lancamento.conta_id)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Para</dt>
            <dd className="font-medium">{nome(lancamento.conta_destino_id)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-slate-500">Valor</dt>
            <dd className="font-medium tabular-nums">{formatarBRL(lancamento.valor_cents)}</dd>
          </div>
        </dl>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <Button
          variante={confirmarExclusao ? 'perigo' : 'secundario'}
          carregando={excluir.isPending}
          onClick={() => (confirmarExclusao ? onExcluir() : setConfirmarExclusao(true))}
        >
          <Trash2 className="size-4" aria-hidden /> {confirmarExclusao ? 'Confirmar exclusão' : 'Excluir transferência'}
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {gerado && (
        <Aviso tipo="info">
          Gerado automaticamente a partir de uma receita. Para mudar o valor, edite a receita de origem.
        </Aviso>
      )}
      {lancamento?.recorrencia_id && (
        <Aviso tipo="info">
          Lançamento recorrente. As alterações valem só para este mês; para mudar os próximos, use “Recorrentes”.
        </Aviso>
      )}
      {reembolso && (
        <Aviso tipo="info">
          Pagamento recebido de um terceiro (não conta como renda). Para desfazer, exclua-o ou use a tela de Terceiros.
        </Aviso>
      )}
      {parcela && (
        <Aviso tipo="info">
          Parcela de um parcelamento. As alterações valem só para esta parcela; para excluir todas, use a tela de
          Parcelamentos.
        </Aviso>
      )}

      {!lancamento && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="radiogroup" aria-label="Tipo">
          {(['despesa', 'receita'] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={d.tipo === t}
              onClick={() => setD((a) => ({ ...a, tipo: t, categoria_id: null, cartao_id: null }))}
              className={cn(
                'h-10 rounded-lg text-sm font-semibold transition-colors',
                d.tipo === t
                  ? t === 'despesa'
                    ? 'bg-white text-red-600 shadow-sm'
                    : 'bg-white text-emerald-700 shadow-sm'
                  : 'text-slate-600',
              )}
            >
              {t === 'despesa' ? 'Despesa' : 'Receita'}
            </button>
          ))}
        </div>
      )}

      <MoneyInput
        label={d.tipo === 'receita' ? 'Valor líquido recebido' : parcelado ? 'Valor total da compra' : 'Valor'}
        valor={d.valor_cents}
        onChange={(v) => set('valor_cents', v)}
        bloqueio={gerado ? BLOQUEIO_GERADO : undefined}
        ajuda={parcelado ? `${numParcelas}x de ${formatarBRL(Math.floor(d.valor_cents / numParcelas))}` : undefined}
      />

      {reembolso ? null : d.tipo === 'receita' ? (
        <Select
          label="Origem"
          value={d.origem_receita ?? 'salario'}
          onChange={(e) => set('origem_receita', e.target.value as OrigemReceita)}
        >
          {ORIGENS_RECEITA.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </Select>
      ) : (
        <Select
          label={deTerceiro ? 'Categoria (opcional)' : 'Categoria'}
          value={d.categoria_id ?? ''}
          bloqueio={gerado ? BLOQUEIO_GERADO : undefined}
          onChange={(e) => set('categoria_id', e.target.value || null)}
        >
          <option value="">Selecione…</option>
          {categoriasDoTipo.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </Select>
      )}

      <Input
        label="Descrição"
        placeholder={d.tipo === 'receita' ? 'Ex.: Salário empresa X' : 'Ex.: Conta de luz'}
        value={d.descricao}
        bloqueio={gerado ? BLOQUEIO_GERADO : undefined}
        onChange={(e) => set('descricao', e.target.value)}
      />

      <Input
        label={parcelado ? 'Data da compra (1ª parcela)' : 'Data'}
        type="date"
        value={d.data}
        bloqueio={gerado ? BLOQUEIO_GERADO : undefined}
        onChange={(e) => set('data', e.target.value)}
      />

      <Select
        label={d.tipo === 'receita' ? 'Recebido em' : 'Pago com'}
        value={codificarOrigem(d)}
        bloqueio={
          parcela && d.cartao_id
            ? 'Parcela de compra no cartão: o cartão vale para todas as parcelas. Para trocar, exclua o parcelamento e lance de novo.'
            : undefined
        }
        onChange={(e) => escolherOrigem(e.target.value)}
        ajuda={
          contas.length === 0 && cartoes.length === 0
            ? 'Cadastre suas contas e cartões para acompanhar saldos e faturas.'
            : cartaoSelecionado
              ? `Entra na fatura de ${nomeDoMes(mesDaFatura(d.data, cartaoSelecionado.dia_fechamento, cartaoSelecionado.dia_vencimento)).toLowerCase()}.`
              : undefined
        }
      >
        <option value="">Não informar</option>
        {contas.length > 0 && (
          <optgroup label="Contas">
            {contas.map((c) => (
              <option key={c.id} value={`conta:${c.id}`}>
                {c.nome}
              </option>
            ))}
          </optgroup>
        )}
        {d.tipo === 'despesa' && ativos.length > 0 && (
          <optgroup label="Cartões de crédito">
            {ativos.map((c) => (
              <option key={c.id} value={`cartao:${c.id}`}>
                {c.nome}
              </option>
            ))}
          </optgroup>
        )}
      </Select>

      {d.tipo === 'despesa' && !gerado && (terceirosAtivos.length > 0 || deTerceiro) && (
        <Select
          label="Compra de terceiro?"
          value={d.terceiro_id ?? ''}
          bloqueio={
            parcela
              ? 'A pessoa vale para todas as parcelas. Para trocar, exclua o parcelamento e lance de novo.'
              : undefined
          }
          onChange={(e) => set('terceiro_id', e.target.value || null)}
          ajuda={
            deTerceiro
              ? 'Entra na fatura, mas não conta como gasto de vocês. Acompanhe o reembolso em Terceiros.'
              : undefined
          }
        >
          <option value="">Não, é nossa</option>
          {terceirosAtivos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </Select>
      )}

      {!lancamento && d.tipo === 'despesa' && (
        <Select label="Parcelas" value={numParcelas} onChange={(e) => setNumParcelas(Number(e.target.value))}>
          {Array.from({ length: 48 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n === 1 ? 'À vista' : `${n}x`}
            </option>
          ))}
        </Select>
      )}

      {d.tipo === 'despesa' && household && !gerado && (
        <Escolha<Escopo>
          legenda="De quem é essa despesa?"
          valor={d.escopo}
          onChange={(v) => set('escopo', v)}
          opcoes={[
            { valor: 'individual', titulo: 'Minha', descricao: 'Sai da minha parte. Só eu vejo.' },
            { valor: 'casal', titulo: 'Da casa', descricao: 'Sai do fundo comum. O casal vê.' },
          ]}
        />
      )}

      {d.tipo === 'receita' && !reembolso && (dizimoPrevisto > 0 || ofertaPrevista > 0) && (
        <Aviso tipo="info">
          Serão separados automaticamente
          {dizimoPrevisto > 0 && (
            <>
              {' '}
              <strong>{formatarBRL(dizimoPrevisto)}</strong> de dízimo
            </>
          )}
          {dizimoPrevisto > 0 && ofertaPrevista > 0 && ' e'}
          {ofertaPrevista > 0 && (
            <>
              {' '}
              <strong>{formatarBRL(ofertaPrevista)}</strong> de oferta
            </>
          )}
          .
        </Aviso>
      )}

      {perguntaDestino && d.valor_cents > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3">
          <Escolha<'orcamento' | 'cofrinho'>
            legenda={`O que fazer com o que sobra (${formatarBRL(liquidoExtra)})?`}
            valor={destinoExtra}
            onChange={setDestinoExtra}
            opcoes={[
              {
                valor: 'orcamento',
                titulo: 'Usar no orçamento do mês',
                descricao: 'Soma ao salário para pagar as despesas.',
              },
              {
                valor: 'cofrinho',
                titulo: 'Guardar em um cofrinho',
                descricao: 'Sai do orçamento do mês e vai para o cofrinho escolhido.',
              },
            ]}
          />
          {guardar &&
            (cofrinhos.length === 0 ? (
              <Aviso tipo="atencao">
                Você ainda não tem cofrinhos.{' '}
                <Link to="/contas" className="font-semibold underline">
                  Criar um cofrinho
                </Link>
              </Aviso>
            ) : (
              <>
                <Select label="Cofrinho" value={cofrinhoId} onChange={(e) => setCofrinhoId(e.target.value)}>
                  <option value="">Selecione…</option>
                  {cofrinhos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icone ? `${c.icone} ` : ''}
                      {c.nome}
                    </option>
                  ))}
                </Select>
                <MoneyInput
                  label="Quanto guardar"
                  valor={valorAGuardar}
                  onChange={setValorGuardar}
                  ajuda={
                    valorAGuardar < liquidoExtra
                      ? `O restante (${formatarBRL(liquidoExtra - valorAGuardar)}) fica no orçamento do mês.`
                      : 'Todo o valor líquido, depois do dízimo e da oferta.'
                  }
                />
                {!d.conta_id && (
                  <p className="text-sm text-amber-800">
                    Escolha em “Recebido em” a conta onde o dinheiro entrou: o valor sai dela para o cofrinho.
                  </p>
                )}
              </>
            ))}
        </div>
      )}

      {alocacoes.length > 0 && (
        <Aviso tipo="info">
          <PiggyBank className="mr-1 inline size-4" aria-hidden />
          {formatarBRL(alocacoes.reduce((s, a) => s + a.valor_cents, 0))} desta receita foi para{' '}
          {alocacoes.map((a) => contas.find((c) => c.id === a.conta_destino_id)?.nome ?? 'um cofrinho').join(', ')}.
          Para desfazer, exclua a transferência em Lançamentos (excluir a receita também a remove).
        </Aviso>
      )}

      {!lancamento && !parcelado && !deTerceiro && (
        <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            className="size-5 accent-brand-700"
            checked={repetir}
            onChange={(e) => setRepetir(e.target.checked)}
          />
          <Repeat className="size-4 text-slate-500" aria-hidden />
          Repetir todo mês (dia {Number(d.data.slice(8, 10))})
        </label>
      )}

      {!cartaoSelecionado && !parcelado && (
        <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            className="size-5 accent-brand-700"
            checked={d.pago}
            onChange={(e) => set('pago', e.target.checked)}
          />
          {d.tipo === 'receita' ? 'Já recebido' : 'Já pago'}
        </label>
      )}

      <Input
        label="Observação (opcional)"
        value={d.observacao ?? ''}
        onChange={(e) => set('observacao', e.target.value)}
      />

      {deOutroMembro && <p className="text-xs text-slate-500">Lançado pelo seu cônjuge.</p>}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}

      <div className="flex gap-3 pt-1">
        {lancamento && !gerado && !parcela && (
          <Button
            type="button"
            variante={confirmarExclusao ? 'perigo' : 'secundario'}
            carregando={excluir.isPending}
            onClick={() => (confirmarExclusao ? onExcluir() : setConfirmarExclusao(true))}
            aria-label="Excluir lançamento"
          >
            <Trash2 className="size-4" aria-hidden />
            {confirmarExclusao && 'Confirmar'}
          </Button>
        )}
        <Button
          type="submit"
          className="flex-1"
          carregando={salvar.isPending || criarParcelamento.isPending || salvandoRecorrencia}
        >
          {parcelado ? `Criar ${numParcelas} parcelas` : 'Salvar'}
        </Button>
      </div>
      {confirmarExclusao && d.tipo === 'receita' && (
        <p className="-mt-2 text-xs text-slate-500">
          O dízimo e a oferta gerados por esta receita também serão excluídos.
        </p>
      )}
    </form>
  )
}
