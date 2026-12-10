import { useState } from 'react'
import {
  AlertTriangle,
  ArrowDownToLine,
  CalendarClock,
  CheckCircle2,
  Home,
  PartyPopper,
  Pencil,
  Plus,
  Sparkles,
  Trophy,
} from 'lucide-react'
import { useAuth } from '@/auth/auth-context'
import { Cabecalho } from '@/components/layout/AuthLayout'
import { Button } from '@/components/ui/Button'
import { Aviso, Card } from '@/components/ui/Card'
import { Carregando } from '@/components/ui/Carregando'
import { Escolha } from '@/components/ui/Escolha'
import { Input, MoneyInput, Select } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { useCartoes } from '@/features/cartoes/api'
import { ehCofrinho, ICONES_COFRINHO, useContas, useSaldos, useSalvarConta } from '@/features/contas/api'
import { progressoCofrinho } from '@/features/contas/cofrinho'
import { FormMovimentoCofrinho } from '@/features/contas/FormMovimentoCofrinho'
import { useCategorias } from '@/features/lancamentos/api'
import { cn } from '@/lib/cn'
import { hojeISO, nomeDoMes } from '@/lib/datas'
import { formatarBRL } from '@/lib/money'
import { mensagemDeErro } from '@/lib/queries'
import { traduzirErro } from '@/lib/supabase'
import type { Conta, Escopo } from '@/types/database'
import { useRealizarSonho } from './api'
import {
  dividirRealizacao,
  mesesEntre,
  planejarSonhos,
  PRIORIDADES,
  ROTULO_STATUS,
  simularPorMes,
  statusDoSonho,
  type StatusSonho,
} from './calculo'

const ICONES_SONHO = [
  '✈️',
  '🏖️',
  '🚗',
  '🏠',
  '🛋️',
  '💍',
  '🎓',
  '💻',
  '📱',
  '🎸',
  '🐶',
  '👶',
  '⛪',
  '🎁',
  ...ICONES_COFRINHO,
]

// Status: cor reservada (dataviz) sempre com ícone + texto.
const ESTILO_STATUS: Record<StatusSonho, { cor: string; Icone: typeof CheckCircle2 }> = {
  sonhando: { cor: '#64748b', Icone: Sparkles },
  guardando: { cor: '#0f766e', Icone: ArrowDownToLine },
  atrasado: { cor: '#fab219', Icone: AlertTriangle },
  pronto: { cor: '#0ca30c', Icone: CheckCircle2 },
  realizado: { cor: '#0ca30c', Icone: Trophy },
}

type EstadoModal =
  { tipo: 'sonho'; sonho?: Conta } | { tipo: 'guardar'; sonho: Conta } | { tipo: 'realizar'; sonho: Conta } | null

export function PaginaSonhos() {
  const { household, profile } = useAuth()
  const { data: contas = [], isPending, error } = useContas()
  const { data: saldos } = useSaldos()
  const [modal, setModal] = useState<EstadoModal>(null)
  const hoje = hojeISO()
  const saldo = (id: string) => saldos?.get(id) ?? 0

  const sonhos = contas.filter((c) => c.sonho)
  const ativos = sonhos
    .filter((s) => !s.concluido_em && !s.arquivada)
    .sort((a, b) => a.prioridade - b.prioridade || (a.data_meta ?? '9999').localeCompare(b.data_meta ?? '9999'))
  const realizados = sonhos.filter((s) => s.concluido_em).sort((a, b) => b.concluido_em!.localeCompare(a.concluido_em!))
  const plano = planejarSonhos(sonhos, saldo, hoje)
  const renda = profile?.renda_mensal_cents ?? 0
  const pctRenda = renda > 0 ? Math.round((plano.porMes / renda) * 100) : null

  return (
    <>
      <Cabecalho
        titulo="Sonhos"
        descricao={household ? 'O que vocês querem conquistar juntos' : 'O que você quer conquistar'}
        acoes={
          <Button onClick={() => setModal({ tipo: 'sonho' })}>
            <Plus className="size-4" aria-hidden /> <span className="hidden sm:inline">Novo sonho</span>
          </Button>
        }
      />

      {error && <Aviso tipo="erro">Não foi possível carregar os sonhos.</Aviso>}

      {isPending ? (
        <Carregando />
      ) : (
        <>
          {ativos.length === 0 ? (
            <Card className="mb-4 py-10 text-center">
              <Sparkles className="mx-auto size-10 text-brand-600" aria-hidden />
              <p className="mt-3 font-medium text-slate-900">
                {realizados.length > 0 ? 'Nenhum sonho em andamento' : 'Qual é o próximo sonho?'}
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                Uma viagem, trocar de carro, um móvel novo… Defina quanto custa e até quando, e o app mostra quanto
                guardar por mês.
              </p>
              <Button className="mt-4" onClick={() => setModal({ tipo: 'sonho' })}>
                <Plus className="size-4" aria-hidden /> Cadastrar sonho
              </Button>
            </Card>
          ) : (
            <>
              {/* Planejamento: quanto os sonhos pedem por mês */}
              <Card className="mb-4 p-4">
                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div>
                    <p className="text-xs text-slate-500">Guardado</p>
                    <p className="font-semibold tabular-nums text-slate-900">{formatarBRL(plano.totalGuardado)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Total dos sonhos</p>
                    <p className="font-semibold tabular-nums text-slate-900">{formatarBRL(plano.totalMeta)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Guardar por mês</p>
                    <p className="font-semibold tabular-nums text-slate-900">{formatarBRL(plano.porMes)}</p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-500">
                  {plano.porMes > 0 && pctRenda !== null && (
                    <>
                      Para realizar tudo no prazo: {pctRenda}% da sua renda líquida.
                      {pctRenda > 30 && ' É bastante: vale rever prazos ou prioridades.'}{' '}
                    </>
                  )}
                  {plano.semData > 0 &&
                    `${plano.semData} ${plano.semData === 1 ? 'sonho sem data' : 'sonhos sem data'}: defina um prazo para entrar no cálculo.`}
                </p>
              </Card>

              <ul className="mb-6 grid gap-3 md:grid-cols-2">
                {ativos.map((s) => (
                  <CartaoSonho
                    key={s.id}
                    sonho={s}
                    saldo={saldo(s.id)}
                    casal={Boolean(household)}
                    onEditar={() => setModal({ tipo: 'sonho', sonho: s })}
                    onGuardar={() => setModal({ tipo: 'guardar', sonho: s })}
                    onRealizar={() => setModal({ tipo: 'realizar', sonho: s })}
                  />
                ))}
              </ul>
            </>
          )}

          {realizados.length > 0 && <MuralConquistas sonhos={realizados} />}
        </>
      )}

      <Modal
        aberto={modal !== null}
        onFechar={() => setModal(null)}
        titulo={
          modal?.tipo === 'guardar'
            ? `Guardar em ${modal.sonho.nome}`
            : modal?.tipo === 'realizar'
              ? 'Realizar sonho 🎉'
              : modal?.sonho
                ? 'Editar sonho'
                : 'Novo sonho'
        }
      >
        {modal?.tipo === 'sonho' && (
          <FormSonho
            sonho={modal.sonho}
            saldo={modal.sonho ? saldo(modal.sonho.id) : 0}
            onConcluir={() => setModal(null)}
          />
        )}
        {modal?.tipo === 'guardar' && (
          <FormMovimentoCofrinho
            cofrinho={modal.sonho}
            direcao="guardar"
            contas={contas.filter((c) => !c.arquivada && !c.concluido_em && c.id !== modal.sonho.id)}
            saldo={saldo}
            onConcluir={() => setModal(null)}
          />
        )}
        {modal?.tipo === 'realizar' && (
          <FormRealizar
            sonho={modal.sonho}
            saldo={saldo(modal.sonho.id)}
            contas={contas}
            onConcluir={() => setModal(null)}
          />
        )}
      </Modal>
    </>
  )
}

function CartaoSonho({
  sonho: s,
  saldo,
  casal,
  onEditar,
  onGuardar,
  onRealizar,
}: {
  sonho: Conta
  saldo: number
  casal: boolean
  onEditar: () => void
  onGuardar: () => void
  onRealizar: () => void
}) {
  const p = progressoCofrinho(s, saldo)
  const status = statusDoSonho(s, saldo, p)
  const est = ESTILO_STATUS[status]
  const prioridade = PRIORIDADES.find((x) => x.valor === s.prioridade)?.rotulo

  return (
    <li>
      <Card className="flex h-full flex-col p-4">
        <div className="flex items-start gap-3">
          <span
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-3xl"
            aria-hidden
          >
            {s.icone ?? '✨'}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 font-semibold text-slate-900">
              <span className="truncate">{s.nome}</span>
              {casal && s.escopo === 'casal' && (
                <Home className="size-3.5 shrink-0 text-slate-400" aria-label="Do casal" />
              )}
              <button
                onClick={onEditar}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
                aria-label={`Editar ${s.nome}`}
              >
                <Pencil className="size-3.5" />
              </button>
            </p>
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-medium">
                <est.Icone className="size-3.5" style={{ color: est.cor }} aria-hidden />
                {ROTULO_STATUS[status]}
              </span>
              {prioridade && <span className="text-slate-400">· prioridade {prioridade.toLowerCase()}</span>}
            </p>
            {s.descricao && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{s.descricao}</p>}
          </div>
        </div>

        {p.pct !== null && (
          <div className="mt-3">
            <div className="mb-1 flex justify-between text-sm">
              <span className="tabular-nums text-slate-900">
                <strong>{formatarBRL(saldo)}</strong>{' '}
                <span className="text-slate-500">de {formatarBRL(s.meta_cents!)}</span>
              </span>
              <span className="tabular-nums text-slate-600">{Math.floor(p.pct)}%</span>
            </div>
            <div
              className="h-2.5 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-valuenow={Math.floor(p.pct)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`${s.nome}: ${Math.floor(p.pct)}% guardado`}
            >
              <div
                className={cn('h-full rounded-full', p.atingida ? 'bg-emerald-600' : 'bg-brand-600')}
                style={{ width: `${p.pct}%` }}
              />
            </div>
          </div>
        )}

        <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-600">
          <CalendarClock className="size-3.5 shrink-0 text-slate-400" aria-hidden />
          {p.atingida
            ? 'Meta atingida! Já dá para realizar.'
            : s.data_meta
              ? p.atrasado
                ? `O prazo (${nomeDoMes(s.data_meta.slice(0, 7)).toLowerCase()}) passou. Faltam ${formatarBRL(p.falta)}.`
                : `Até ${nomeDoMes(s.data_meta.slice(0, 7)).toLowerCase()}: guardar ${formatarBRL(p.porMes ?? 0)}/mês`
              : 'Sem prazo definido'}
        </p>

        <div className="mt-auto flex gap-2 pt-3">
          <Button variante="secundario" className="h-9 flex-1" onClick={onGuardar}>
            <ArrowDownToLine className="size-4" aria-hidden /> Guardar
          </Button>
          <Button
            className="h-9 flex-1"
            variante={p.atingida ? 'primario' : 'secundario'}
            onClick={onRealizar}
            disabled={saldo <= 0 && !s.meta_cents}
            motivo="Guarde algum valor ou defina quanto o sonho custa."
          >
            <PartyPopper className="size-4" aria-hidden /> Realizar
          </Button>
        </div>
      </Card>
    </li>
  )
}

function MuralConquistas({ sonhos }: { sonhos: Conta[] }) {
  return (
    <section className="mb-6">
      <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-slate-900">
        <Trophy className="size-5 text-amber-500" aria-hidden /> Mural de conquistas
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sonhos.map((s) => {
          const meses = mesesEntre(s.created_at.slice(0, 10), s.concluido_em!)
          return (
            <li key={s.id}>
              <Card className="h-full bg-gradient-to-br from-amber-50 to-white p-4">
                <div className="flex items-center gap-3">
                  <span className="text-3xl" aria-hidden>
                    {s.icone ?? '🏆'}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{s.nome}</p>
                    <p className="text-xs text-slate-600">
                      Realizado em {nomeDoMes(s.concluido_em!.slice(0, 7)).toLowerCase()}
                      {` · ${meses} ${meses === 1 ? 'mês' : 'meses'} de planejamento`}
                    </p>
                  </div>
                </div>
                {s.conquista_valor_cents && (
                  <p className="mt-2 text-sm text-slate-700">
                    Custou <strong className="tabular-nums">{formatarBRL(s.conquista_valor_cents)}</strong>
                  </p>
                )}
                {s.conquista_nota && <p className="mt-1 text-sm italic text-slate-600">“{s.conquista_nota}”</p>}
              </Card>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function FormSonho({ sonho, saldo, onConcluir }: { sonho?: Conta; saldo: number; onConcluir: () => void }) {
  const { household, profile } = useAuth()
  const salvar = useSalvarConta()
  const hoje = hojeISO()
  const [nome, setNome] = useState(sonho?.nome ?? '')
  const [icone, setIcone] = useState(sonho?.icone ?? '✈️')
  const [descricao, setDescricao] = useState(sonho?.descricao ?? '')
  const [meta, setMeta] = useState(sonho?.meta_cents ?? 0)
  const [modo, setModo] = useState<'data' | 'mensal'>('data')
  const [dataMeta, setDataMeta] = useState(sonho?.data_meta ?? '')
  const [porMes, setPorMes] = useState(0)
  const [prioridade, setPrioridade] = useState(sonho?.prioridade ?? 2)
  const [escopo, setEscopo] = useState<Escopo>(sonho?.escopo ?? (household ? 'casal' : 'individual'))
  const [jaTenho, setJaTenho] = useState(0)
  const [arquivar, setArquivar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  const falta = Math.max(0, meta - saldo - (sonho ? 0 : jaTenho))
  const simulacao = modo === 'mensal' ? simularPorMes(falta, porMes, hoje) : null
  const dataFinal = modo === 'mensal' ? (simulacao?.data ?? '') : dataMeta
  const porMesFinal =
    meta > 0 && dataFinal
      ? progressoCofrinho({ meta_cents: meta, data_meta: dataFinal }, meta - falta, hoje).porMes
      : null
  const renda = profile?.renda_mensal_cents ?? 0

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    if (!nome.trim()) return setErro('Dê um nome ao sonho.')
    if (meta <= 0) return setErro('Quanto custa? Uma estimativa já ajuda.')
    if (modo === 'data' && dataMeta && dataMeta < hoje) return setErro('Escolha uma data no futuro.')
    if (arquivar && saldo > 0) return setErro('Retire o dinheiro do cofrinho antes de desistir do sonho.')
    try {
      await salvar.mutateAsync({
        id: sonho?.id,
        dados: {
          nome: nome.trim(),
          tipo: 'cofrinho',
          escopo: household ? escopo : 'individual',
          saldo_inicial_cents: sonho?.saldo_inicial_cents ?? jaTenho,
          arquivada: arquivar,
          meta_cents: meta,
          data_meta: dataFinal || null,
          icone,
          sonho: true,
          descricao: descricao.trim() || null,
          prioridade,
        },
      })
      onConcluir()
    } catch (err) {
      setErro(traduzirErro(mensagemDeErro(err)))
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <Input
        label="Qual é o sonho?"
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        placeholder="Ex.: Viagem para Gramado"
      />
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-slate-700">Ícone</legend>
        <div className="flex flex-wrap gap-1.5">
          {[...new Set(ICONES_SONHO)].map((ic) => (
            <button
              key={ic}
              type="button"
              onClick={() => setIcone(ic)}
              aria-pressed={icone === ic}
              className={cn(
                'flex size-10 items-center justify-center rounded-xl border text-xl',
                icone === ic ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white',
              )}
            >
              {ic}
            </button>
          ))}
        </div>
      </fieldset>
      <Input
        label="Por que esse sonho? (opcional)"
        value={descricao}
        onChange={(e) => setDescricao(e.target.value)}
        placeholder="Ex.: comemorar 10 anos de casados"
      />
      <MoneyInput label="Quanto custa (estimativa)" valor={meta} onChange={setMeta} />
      {!sonho && (
        <MoneyInput
          label="Já tem algum valor guardado? (opcional)"
          valor={jaTenho}
          onChange={setJaTenho}
          ajuda="Entra como saldo inicial do cofrinho deste sonho."
        />
      )}

      <div className="rounded-xl border border-slate-200 p-3">
        <Escolha<'data' | 'mensal'>
          legenda="Simular"
          valor={modo}
          onChange={setModo}
          opcoes={[
            { valor: 'data', titulo: 'Tenho uma data', descricao: 'Calcula quanto guardar por mês.' },
            { valor: 'mensal', titulo: 'Sei quanto posso guardar', descricao: 'Calcula quando o sonho fica pronto.' },
          ]}
        />
        <div className="mt-3">
          {modo === 'data' ? (
            <Input
              label="Até quando?"
              type="date"
              value={dataMeta}
              min={hoje}
              onChange={(e) => setDataMeta(e.target.value)}
            />
          ) : (
            <MoneyInput label="Quanto consigo guardar por mês" valor={porMes} onChange={setPorMes} />
          )}
        </div>
        {meta > 0 && (
          <p className="mt-3 rounded-lg bg-brand-50 px-3 py-2 text-sm text-slate-800">
            {falta === 0 ? (
              'Você já tem o valor do sonho! 🎉'
            ) : modo === 'mensal' && simulacao ? (
              <>
                Guardando {formatarBRL(porMes)}/mês, o sonho fica pronto em{' '}
                <strong>
                  {simulacao.meses} {simulacao.meses === 1 ? 'mês' : 'meses'}
                </strong>{' '}
                ({nomeDoMes(simulacao.data.slice(0, 7)).toLowerCase()}).
              </>
            ) : porMesFinal ? (
              <>
                Guardar <strong>{formatarBRL(porMesFinal)}/mês</strong> até{' '}
                {nomeDoMes(dataFinal.slice(0, 7)).toLowerCase()}.
              </>
            ) : (
              `Faltam ${formatarBRL(falta)}. Informe ${modo === 'data' ? 'uma data' : 'quanto pode guardar'} para simular.`
            )}
            {falta > 0 && renda > 0 && (porMesFinal ?? 0) > 0 && (
              <span className="block text-xs text-slate-600">
                Equivale a {Math.round(((porMesFinal ?? 0) / renda) * 100)}% da sua renda líquida.
              </span>
            )}
          </p>
        )}
      </div>

      <Select label="Prioridade" value={prioridade} onChange={(e) => setPrioridade(Number(e.target.value))}>
        {PRIORIDADES.map((p) => (
          <option key={p.valor} value={p.valor}>
            {p.rotulo}
          </option>
        ))}
      </Select>
      {household && (
        <Escolha<Escopo>
          legenda="De quem é o sonho?"
          valor={escopo}
          onChange={setEscopo}
          opcoes={[
            { valor: 'casal', titulo: 'Do casal', descricao: 'Os dois veem e guardam juntos.' },
            { valor: 'individual', titulo: 'Só meu', descricao: 'Só você vê.' },
          ]}
        />
      )}
      {sonho && (
        <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            className="size-5 accent-brand-700"
            checked={arquivar}
            onChange={(e) => setArquivar(e.target.checked)}
          />
          Desistir deste sonho (arquivar)
        </label>
      )}
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Button type="submit" carregando={salvar.isPending}>
        {sonho ? 'Salvar' : 'Cadastrar sonho'}
      </Button>
    </form>
  )
}

function FormRealizar({
  sonho,
  saldo,
  contas,
  onConcluir,
}: {
  sonho: Conta
  saldo: number
  contas: Conta[]
  onConcluir: () => void
}) {
  const { data: categorias = [] } = useCategorias()
  const { data: cartoes = [] } = useCartoes()
  const realizar = useRealizarSonho()
  const comuns = contas.filter((c) => !ehCofrinho(c) && !c.arquivada)
  const categoriaPadrao =
    categorias.find((c) => c.owner_id === null && c.nome === 'Lazer')?.id ??
    categorias.find((c) => c.owner_id === null && c.nome === 'Outras despesas')?.id ??
    ''
  const [valor, setValor] = useState(Math.max(saldo, sonho.meta_cents ?? 0))
  const [data, setData] = useState(hojeISO)
  const [categoria, setCategoria] = useState<string | null>(null)
  const [restanteDe, setRestanteDe] = useState(comuns[0] ? `conta:${comuns[0].id}` : '')
  const [sobraPara, setSobraPara] = useState(comuns[0]?.id ?? '')
  const [nota, setNota] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const { doCofrinho, restante, sobra } = dividirRealizacao(valor, saldo)
  const categoriaEscolhida = categoria ?? categoriaPadrao

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    if (valor <= 0) return setErro('Informe quanto custou.')
    if (!categoriaEscolhida) return setErro('Escolha uma categoria.')
    if (restante > 0 && !restanteDe) return setErro('Escolha de onde sai o valor que falta.')
    if (sobra > 0 && !sobraPara) return setErro('Escolha para qual conta vai a sobra.')
    try {
      await realizar.mutateAsync({
        sonho,
        saldo,
        valor_cents: valor,
        data,
        categoria_id: categoriaEscolhida,
        restante_de: restanteDe,
        sobra_para: sobra > 0 ? sobraPara : null,
        sobra_para_casal: contas.find((c) => c.id === sobraPara)?.escopo === 'casal',
        nota: nota.trim() || null,
      })
      onConcluir()
    } catch (err) {
      setErro(traduzirErro(mensagemDeErro(err)))
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <p className="text-sm text-slate-700">
        <span className="mr-1 text-xl" aria-hidden>
          {sonho.icone ?? '✨'}
        </span>
        <strong>{sonho.nome}</strong> · guardado: <span className="tabular-nums">{formatarBRL(saldo)}</span>
      </p>
      <MoneyInput label="Quanto custou" valor={valor} onChange={setValor} />
      <Input label="Data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
      <Select
        label="Categoria da despesa"
        value={categoriaEscolhida}
        onChange={(e) => setCategoria(e.target.value || null)}
      >
        <option value="">Selecione…</option>
        {categorias
          .filter((c) => c.tipo === 'despesa' && !['Dízimo', 'Oferta'].includes(c.nome))
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
      </Select>

      <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
        {doCofrinho > 0 && (
          <p>
            Sai do cofrinho: <strong className="tabular-nums">{formatarBRL(doCofrinho)}</strong>
          </p>
        )}
        {restante > 0 && (
          <p>
            Falta pagar: <strong className="tabular-nums">{formatarBRL(restante)}</strong>
          </p>
        )}
        {sobra > 0 && (
          <p>
            Sobra no cofrinho: <strong className="tabular-nums">{formatarBRL(sobra)}</strong>
          </p>
        )}
      </div>

      {restante > 0 && (
        <Select label="O valor que falta sai de" value={restanteDe} onChange={(e) => setRestanteDe(e.target.value)}>
          <option value="">Selecione…</option>
          {comuns.length > 0 && (
            <optgroup label="Contas">
              {comuns.map((c) => (
                <option key={c.id} value={`conta:${c.id}`}>
                  {c.nome}
                </option>
              ))}
            </optgroup>
          )}
          {cartoes.filter((c) => !c.arquivado).length > 0 && (
            <optgroup label="Cartões de crédito">
              {cartoes
                .filter((c) => !c.arquivado)
                .map((c) => (
                  <option key={c.id} value={`cartao:${c.id}`}>
                    {c.nome}
                  </option>
                ))}
            </optgroup>
          )}
        </Select>
      )}
      {sobra > 0 && (
        <Select
          label="A sobra vai para"
          value={sobraPara}
          onChange={(e) => setSobraPara(e.target.value)}
          ajuda="O cofrinho do sonho sai das listas, então o que sobrou volta para uma conta."
        >
          <option value="">Selecione…</option>
          {contas
            .filter((c) => !c.arquivada && !c.concluido_em && c.id !== sonho.id)
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.icone ? `${c.icone} ` : ''}
                {c.nome}
              </option>
            ))}
        </Select>
      )}
      <Input
        label="Uma lembrança para o mural (opcional)"
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        placeholder="Ex.: a melhor viagem das nossas vidas!"
      />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Button type="submit" carregando={realizar.isPending}>
        <PartyPopper className="size-4" aria-hidden /> Realizei!
      </Button>
      <p className="-mt-2 text-xs text-slate-500">
        A compra entra em Lançamentos como despesa e o sonho vai para o mural de conquistas.
      </p>
    </form>
  )
}
