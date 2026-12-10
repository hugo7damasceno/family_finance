import type { Escopo } from '@/types/database'

export interface Orcamento {
  id: string
  owner_id: string
  household_id: string | null
  escopo: Escopo
  categoria_id: string
  limite_cents: number
  alerta_pct: number
  created_at: string
}

/** O mínimo de um lançamento que o cálculo precisa (compatível com Movimento do dashboard). */
export interface MovOrcamento {
  tipo: string
  valor_cents: number
  categoria_id: string | null
  escopo: Escopo
  owner_id: string
  terceiro_id: string | null
  /** Mês de competência 'AAAA-MM' (cartão: mês da fatura). */
  mes: string
}

export type StatusOrcamento = 'ok' | 'alerta' | 'estourado'

export interface LinhaOrcamento {
  orcamento: Orcamento
  gasto: number
  /** gasto / limite (0–∞). */
  proporcao: number
  status: StatusOrcamento
  /** Positivo: quanto ainda pode gastar; negativo: quanto passou. */
  restante: number
  /** Mês em andamento e gasto acima do esperado para o dia (só quando ainda não está em alerta). */
  acimaDoRitmo: boolean
}

/**
 * Despesas que contam num orçamento:
 *  - da casa (casal): despesas da casa, de qualquer um dos dois;
 *  - meu (individual): minhas despesas individuais.
 * Compras de terceiros não contam (não são gasto da família).
 */
export function contaNoOrcamento(m: MovOrcamento, escopo: Escopo, categoriaId: string, userId: string): boolean {
  if (m.tipo !== 'despesa' || m.terceiro_id || m.categoria_id !== categoriaId) return false
  return escopo === 'casal' ? m.escopo === 'casal' : m.escopo === 'individual' && m.owner_id === userId
}

export function gastoNoMes(movs: MovOrcamento[], escopo: Escopo, categoriaId: string, userId: string, mes: string) {
  return movs
    .filter((m) => m.mes === mes && contaNoOrcamento(m, escopo, categoriaId, userId))
    .reduce((s, m) => s + m.valor_cents, 0)
}

/** Fração do mês já decorrida (1 para meses passados, 0 para futuros). */
export function fracaoDoMes(mes: string, hoje: string): number {
  const atual = hoje.slice(0, 7)
  if (mes < atual) return 1
  if (mes > atual) return 0
  const [a, m] = mes.split('-').map(Number)
  const dias = new Date(a, m, 0).getDate()
  return Number(hoje.slice(8, 10)) / dias
}

export function calcularOrcamentos(
  orcamentos: Orcamento[],
  movs: MovOrcamento[],
  userId: string,
  mes: string,
  hoje: string,
): LinhaOrcamento[] {
  const fracao = fracaoDoMes(mes, hoje)
  return orcamentos.map((o) => {
    const gasto = gastoNoMes(movs, o.escopo, o.categoria_id, userId, mes)
    const proporcao = gasto / o.limite_cents
    const status: StatusOrcamento = proporcao > 1 ? 'estourado' : proporcao * 100 >= o.alerta_pct ? 'alerta' : 'ok'
    // Margem de 10% para não acusar ritmo alto por uma compra grande no começo do mês.
    const acimaDoRitmo = status === 'ok' && fracao > 0 && fracao < 1 && gasto > o.limite_cents * fracao * 1.1
    return { orcamento: o, gasto, proporcao, status, restante: o.limite_cents - gasto, acimaDoRitmo }
  })
}

/**
 * Sugestão de limite: média dos meses anteriores com gasto na categoria,
 * arredondada para cima em R$ 10. null quando não há histórico.
 */
export function sugerirLimite(
  movs: MovOrcamento[],
  escopo: Escopo,
  categoriaId: string,
  userId: string,
  mesesAnteriores: string[],
): number | null {
  const gastos = mesesAnteriores.map((m) => gastoNoMes(movs, escopo, categoriaId, userId, m)).filter((v) => v > 0)
  if (gastos.length === 0) return null
  const media = gastos.reduce((s, v) => s + v, 0) / gastos.length
  return Math.ceil(media / 1000) * 1000
}

/** Categorias com gasto no mês e sem orçamento no escopo correspondente. */
export function gastosSemOrcamento(
  orcamentos: Orcamento[],
  movs: MovOrcamento[],
  userId: string,
  mes: string,
  escopos: Escopo[],
): { escopo: Escopo; categoria_id: string; gasto: number }[] {
  const resultado: { escopo: Escopo; categoria_id: string; gasto: number }[] = []
  for (const escopo of escopos) {
    const comOrcamento = new Set(orcamentos.filter((o) => o.escopo === escopo).map((o) => o.categoria_id))
    const porCategoria = new Map<string, number>()
    for (const m of movs) {
      if (m.mes !== mes || !m.categoria_id || comOrcamento.has(m.categoria_id)) continue
      if (!contaNoOrcamento(m, escopo, m.categoria_id, userId)) continue
      porCategoria.set(m.categoria_id, (porCategoria.get(m.categoria_id) ?? 0) + m.valor_cents)
    }
    for (const [categoria_id, gasto] of porCategoria) resultado.push({ escopo, categoria_id, gasto })
  }
  return resultado.sort((a, b) => b.gasto - a.gasto)
}
