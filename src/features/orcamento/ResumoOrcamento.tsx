import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, ChevronRight } from 'lucide-react'
import { useAuth } from '@/auth/auth-context'
import { Card } from '@/components/ui/Card'
import { useCategorias } from '@/features/lancamentos/api'
import { hojeISO, mesAtualISO } from '@/lib/datas'
import { formatarBRL } from '@/lib/money'
import { useMovimentosOrcamento, useOrcamentos } from './api'
import { calcularOrcamentos } from './calculo'
import { STATUS_ORCAMENTO } from './status'

/** Painel inicial: categorias perto ou acima do limite. Some quando não há orçamento definido. */
export function ResumoOrcamento() {
  const { user } = useAuth()
  const mes = mesAtualISO()
  const { data: orcamentos = [] } = useOrcamentos()
  const { movs } = useMovimentosOrcamento(mes)
  const { data: categorias = [] } = useCategorias()
  const nome = useMemo(() => new Map(categorias.map((c) => [c.id, c.nome])), [categorias])

  if (!user || orcamentos.length === 0) return null
  const linhas = calcularOrcamentos(orcamentos, movs, user.id, mes, hojeISO())
  const atencao = linhas.filter((l) => l.status !== 'ok').sort((a, b) => b.proporcao - a.proporcao)

  return (
    <Card className="mb-4 p-4">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="font-semibold text-slate-900">Orçamento do mês</h2>
        <Link to="/orcamento" className="flex items-center text-sm font-medium text-brand-700 hover:underline">
          Ver todos <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      {atencao.length === 0 ? (
        <p className="flex items-center gap-1.5 text-sm text-slate-700">
          <CheckCircle2 className="size-4" style={{ color: STATUS_ORCAMENTO.ok.cor }} aria-hidden />
          Todas as {linhas.length} categorias dentro do limite.
        </p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {atencao.slice(0, 4).map((l) => {
            const st = STATUS_ORCAMENTO[l.status]
            return (
              <li key={l.orcamento.id} className="flex items-center gap-2">
                <st.Icone className="size-4 shrink-0" style={{ color: st.cor }} aria-label={st.texto} />
                <span className="flex-1 truncate text-slate-700">
                  {nome.get(l.orcamento.categoria_id) ?? 'Categoria'}
                </span>
                <span className="tabular-nums text-slate-900">
                  {Math.round(l.proporcao * 100)}%
                  <span className="text-slate-500">
                    {' '}
                    · {l.restante >= 0 ? `restam ${formatarBRL(l.restante)}` : `passou ${formatarBRL(-l.restante)}`}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
