import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Gauge, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/auth-context'
import { Cabecalho } from '@/components/layout/AuthLayout'
import { Button } from '@/components/ui/Button'
import { Aviso, Card } from '@/components/ui/Card'
import { Carregando } from '@/components/ui/Carregando'
import { Escolha } from '@/components/ui/Escolha'
import { MoneyInput, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { useCategorias } from '@/features/lancamentos/api'
import { adicionarMeses, hojeISO, mesAtualISO, nomeDoMes } from '@/lib/datas'
import { formatarBRL } from '@/lib/money'
import { mensagemDeErro } from '@/lib/queries'
import { traduzirErro } from '@/lib/supabase'
import type { Escopo } from '@/types/database'
import {
  MESES_HISTORICO_ORCAMENTO,
  useExcluirOrcamento,
  useMovimentosOrcamento,
  useOrcamentos,
  useSalvarOrcamento,
} from './api'
import {
  calcularOrcamentos,
  gastosSemOrcamento,
  sugerirLimite,
  type LinhaOrcamento,
  type MovOrcamento,
  type Orcamento,
} from './calculo'
import { STATUS_ORCAMENTO } from './status'

type EstadoModal = { orcamento?: Orcamento; inicial?: { categoria_id: string; escopo: Escopo } } | null

export function PaginaOrcamento() {
  const { user, household } = useAuth()
  const [mes, setMes] = useState(mesAtualISO)
  const [modal, setModal] = useState<EstadoModal>(null)
  const orcamentos = useOrcamentos()
  const { movs, isPending, error } = useMovimentosOrcamento(mes)
  const { data: categorias = [] } = useCategorias()
  const nomeCategoria = useMemo(() => new Map(categorias.map((c) => [c.id, c.nome])), [categorias])
  const hoje = hojeISO()

  const lista = orcamentos.data ?? []
  const linhas = user ? calcularOrcamentos(lista, movs, user.id, mes, hoje) : []
  const escopos: Escopo[] = household ? ['casal', 'individual'] : ['individual']
  const semOrcamento = user ? gastosSemOrcamento(lista, movs, user.id, mes, escopos) : []
  const totalLimite = linhas.reduce((s, l) => s + l.orcamento.limite_cents, 0)
  const totalGasto = linhas.reduce((s, l) => s + l.gasto, 0)
  const nome = (id: string) => nomeCategoria.get(id) ?? 'Categoria'
  const ordenar = (ls: LinhaOrcamento[]) =>
    [...ls].sort(
      (a, b) =>
        b.proporcao - a.proporcao || nome(a.orcamento.categoria_id).localeCompare(nome(b.orcamento.categoria_id)),
    )

  const grupos = escopos
    .map((e) => ({
      escopo: e,
      titulo: !household ? null : e === 'casal' ? 'Da casa' : 'Meus',
      linhas: ordenar(linhas.filter((l) => l.orcamento.escopo === e)),
    }))
    .filter((g) => g.linhas.length > 0)

  return (
    <>
      <Cabecalho
        titulo="Orçamento"
        descricao="Limite mensal por categoria e quanto já foi gasto"
        acoes={
          <Button onClick={() => setModal({})}>
            <Plus className="size-4" aria-hidden /> <span className="hidden sm:inline">Novo limite</span>
          </Button>
        }
      />

      <div className="mb-4 flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-1.5">
        <button
          onClick={() => setMes((m) => adicionarMeses(m, -1))}
          className="rounded-xl p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Mês anterior"
        >
          <ChevronLeft className="size-5" />
        </button>
        <button
          onClick={() => setMes(mesAtualISO())}
          className="text-sm font-semibold text-slate-900"
          title="Voltar para o mês atual"
        >
          {nomeDoMes(mes)}
        </button>
        <button
          onClick={() => setMes((m) => adicionarMeses(m, 1))}
          className="rounded-xl p-2 text-slate-600 hover:bg-slate-100"
          aria-label="Próximo mês"
        >
          <ChevronRight className="size-5" />
        </button>
      </div>

      {(orcamentos.error || error) && <Aviso tipo="erro">Não foi possível carregar o orçamento.</Aviso>}

      {orcamentos.isPending || isPending ? (
        <Carregando />
      ) : lista.length === 0 ? (
        <Card className="mb-4 py-10 text-center">
          <Gauge className="mx-auto size-10 text-brand-600" aria-hidden />
          <p className="mt-3 font-medium text-slate-900">Nenhum limite definido</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            Defina quanto pode ir para mercado, lazer, combustível… O app avisa quando estiver chegando perto e sugere o
            valor pela média dos últimos meses.
          </p>
          <Button className="mt-4" onClick={() => setModal({})}>
            <Plus className="size-4" aria-hidden /> Definir primeiro limite
          </Button>
        </Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-2">
            <Total rotulo="Orçado" valor={totalLimite} />
            <Total rotulo="Gasto" valor={totalGasto} />
            <Total
              rotulo={totalLimite - totalGasto < 0 ? 'Passou' : 'Restante'}
              valor={Math.abs(totalLimite - totalGasto)}
            />
          </div>
          {grupos.map((g) => (
            <section key={g.escopo} className="mb-4">
              {g.titulo && (
                <h2 className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {g.titulo}
                  {g.escopo === 'casal' && (
                    <span className="font-normal normal-case"> · despesas da casa dos dois</span>
                  )}
                  {g.escopo === 'individual' && (
                    <span className="font-normal normal-case"> · só as suas despesas individuais</span>
                  )}
                </h2>
              )}
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {g.linhas.map((l) => (
                  <LinhaCategoria
                    key={l.orcamento.id}
                    linha={l}
                    nome={nome(l.orcamento.categoria_id)}
                    onEditar={() => setModal({ orcamento: l.orcamento })}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      {semOrcamento.length > 0 && (
        <Card className="mb-6 p-4">
          <h2 className="mb-1 text-sm font-semibold text-slate-900">Gastos sem limite definido</h2>
          <p className="mb-2 text-xs text-slate-500">
            Categorias com despesas em {nomeDoMes(mes).toLowerCase()} que ainda não têm orçamento.
          </p>
          <ul className="divide-y divide-slate-100 text-sm">
            {semOrcamento.map((s) => (
              <li key={`${s.escopo}-${s.categoria_id}`} className="flex items-center gap-3 py-2">
                <span className="flex-1 text-slate-700">
                  {nome(s.categoria_id)}
                  {household && (
                    <span className="text-xs text-slate-500"> · {s.escopo === 'casal' ? 'da casa' : 'minha'}</span>
                  )}
                </span>
                <span className="tabular-nums text-slate-900">{formatarBRL(s.gasto)}</span>
                <button
                  onClick={() => setModal({ inicial: { categoria_id: s.categoria_id, escopo: s.escopo } })}
                  className="text-xs font-semibold text-brand-700 hover:underline"
                >
                  Definir limite
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Modal
        aberto={modal !== null}
        onFechar={() => setModal(null)}
        titulo={modal?.orcamento ? 'Editar limite' : 'Novo limite'}
      >
        {modal && user && (
          <FormOrcamento
            orcamento={modal.orcamento}
            inicial={modal.inicial}
            existentes={lista}
            movs={movs}
            mes={mes}
            userId={user.id}
            onConcluir={() => setModal(null)}
          />
        )}
      </Modal>
    </>
  )
}

function Total({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{rotulo}</p>
      <p className="text-base font-semibold tabular-nums text-slate-900">{formatarBRL(valor)}</p>
    </div>
  )
}

function LinhaCategoria({ linha: l, nome, onEditar }: { linha: LinhaOrcamento; nome: string; onEditar: () => void }) {
  const st = STATUS_ORCAMENTO[l.status]
  const pct = Math.round(l.proporcao * 100)
  return (
    <li>
      <button onClick={onEditar} className="block w-full px-4 py-3 text-left hover:bg-slate-50">
        <span className="mb-1.5 flex items-center gap-2 text-sm">
          <st.Icone className="size-4 shrink-0" style={{ color: st.cor }} aria-label={st.texto} />
          <span className="flex-1 truncate font-medium text-slate-900">{nome}</span>
          <span className="shrink-0 tabular-nums text-slate-700">
            {formatarBRL(l.gasto)} <span className="text-slate-400">/ {formatarBRL(l.orcamento.limite_cents)}</span>
          </span>
        </span>
        <span
          className="block h-2 overflow-hidden rounded-full bg-slate-100"
          role="meter"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`${nome}: ${pct}% do limite`}
        >
          <span className="block h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: st.cor }} />
        </span>
        <span className="mt-1 flex justify-between gap-2 text-xs text-slate-500">
          <span>
            {l.restante >= 0 ? `Restam ${formatarBRL(l.restante)}` : `Passou ${formatarBRL(-l.restante)}`}
            {l.acimaDoRitmo && <span className="text-slate-700"> · gastando acima do ritmo do mês</span>}
          </span>
          <span className="tabular-nums">{pct}%</span>
        </span>
      </button>
    </li>
  )
}

function FormOrcamento({
  orcamento,
  inicial,
  existentes,
  movs,
  mes,
  userId,
  onConcluir,
}: {
  orcamento?: Orcamento
  inicial?: { categoria_id: string; escopo: Escopo }
  existentes: Orcamento[]
  movs: MovOrcamento[]
  mes: string
  userId: string
  onConcluir: () => void
}) {
  const { household } = useAuth()
  const { data: categorias = [] } = useCategorias()
  const salvar = useSalvarOrcamento()
  const excluir = useExcluirOrcamento()
  const [categoriaId, setCategoriaId] = useState(orcamento?.categoria_id ?? inicial?.categoria_id ?? '')
  const [escopo, setEscopo] = useState<Escopo>(
    orcamento?.escopo ?? inicial?.escopo ?? (household ? 'casal' : 'individual'),
  )
  const [limite, setLimite] = useState(orcamento?.limite_cents ?? 0)
  const [alerta, setAlerta] = useState(orcamento?.alerta_pct ?? 80)
  const [erro, setErro] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)

  // Dízimo e oferta são calculados sobre a renda: não faz sentido limitar.
  const usadas = new Set(
    existentes.filter((o) => o.escopo === escopo && o.id !== orcamento?.id).map((o) => o.categoria_id),
  )
  const opcoes = categorias.filter(
    (c) => c.tipo === 'despesa' && !(c.owner_id === null && ['Dízimo', 'Oferta'].includes(c.nome)) && !usadas.has(c.id),
  )
  const anteriores = Array.from({ length: MESES_HISTORICO_ORCAMENTO }, (_, i) => adicionarMeses(mes, -(i + 1)))
  const sugestao = categoriaId ? sugerirLimite(movs, escopo, categoriaId, userId, anteriores) : null

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!categoriaId) return setErro('Escolha a categoria.')
    if (usadas.has(categoriaId)) return setErro('Essa categoria já tem orçamento. Edite o existente.')
    if (limite <= 0) return setErro('Informe o limite mensal.')
    try {
      await salvar.mutateAsync({
        id: orcamento?.id,
        dados: {
          categoria_id: categoriaId,
          escopo: household ? escopo : 'individual',
          limite_cents: limite,
          alerta_pct: alerta,
        },
      })
      onConcluir()
    } catch (err) {
      setErro(traduzirErro(mensagemDeErro(err)))
    }
  }

  async function onExcluir() {
    if (!orcamento) return
    try {
      await excluir.mutateAsync(orcamento.id)
      onConcluir()
    } catch (err) {
      setErro(traduzirErro(mensagemDeErro(err)))
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      {household && (
        <Escolha<Escopo>
          legenda="De quem é esse limite?"
          valor={escopo}
          onChange={setEscopo}
          opcoes={[
            { valor: 'casal', titulo: 'Da casa', descricao: 'Conta as despesas da casa lançadas pelos dois.' },
            { valor: 'individual', titulo: 'Meu', descricao: 'Conta só as minhas despesas individuais. Só eu vejo.' },
          ]}
        />
      )}
      <Select
        label="Categoria"
        value={categoriaId}
        onChange={(e) => setCategoriaId(e.target.value)}
        bloqueio={orcamento ? 'Para trocar a categoria, exclua este limite e crie outro.' : undefined}
      >
        <option value="">Selecione…</option>
        {(orcamento ? categorias.filter((c) => c.id === categoriaId) : opcoes).map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </Select>
      <MoneyInput
        label="Limite por mês"
        valor={limite}
        onChange={setLimite}
        ajuda={
          sugestao ? (
            <>
              Média dos últimos meses: {formatarBRL(sugestao)}.{' '}
              <button
                type="button"
                className="font-semibold text-brand-700 hover:underline"
                onClick={() => setLimite(sugestao)}
              >
                Usar
              </button>
            </>
          ) : categoriaId ? (
            'Sem gastos nos últimos meses para sugerir um valor.'
          ) : undefined
        }
      />
      <Select label="Avisar quando chegar a" value={alerta} onChange={(e) => setAlerta(Number(e.target.value))}>
        {[50, 70, 80, 90, 100].map((p) => (
          <option key={p} value={p}>
            {p}% do limite
          </option>
        ))}
      </Select>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex gap-3 pt-1">
        {orcamento && (
          <Button
            type="button"
            variante={confirmar ? 'perigo' : 'secundario'}
            carregando={excluir.isPending}
            onClick={() => (confirmar ? onExcluir() : setConfirmar(true))}
            aria-label="Excluir limite"
          >
            <Trash2 className="size-4" aria-hidden />
            {confirmar && 'Confirmar'}
          </Button>
        )}
        <Button type="submit" className="flex-1" carregando={salvar.isPending}>
          Salvar
        </Button>
      </div>
    </form>
  )
}
