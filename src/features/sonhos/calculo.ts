import { progressoCofrinho, type ProgressoCofrinho } from '@/features/contas/cofrinho'
import type { Conta } from '@/types/database'

export type StatusSonho = 'sonhando' | 'guardando' | 'atrasado' | 'pronto' | 'realizado'

export const ROTULO_STATUS: Record<StatusSonho, string> = {
  sonhando: 'Começando',
  guardando: 'Guardando',
  atrasado: 'Atrasado',
  pronto: 'Pronto para realizar',
  realizado: 'Realizado',
}

export const PRIORIDADES = [
  { valor: 1, rotulo: 'Alta' },
  { valor: 2, rotulo: 'Média' },
  { valor: 3, rotulo: 'Baixa' },
] as const

export function statusDoSonho(c: Pick<Conta, 'concluido_em'>, saldo: number, p: ProgressoCofrinho): StatusSonho {
  if (c.concluido_em) return 'realizado'
  if (p.atingida) return 'pronto'
  if (p.atrasado) return 'atrasado'
  return saldo > 0 ? 'guardando' : 'sonhando'
}

const dd = (n: number) => String(n).padStart(2, '0')

/**
 * Simulador "posso guardar X por mês": em quantos meses (contando o atual)
 * a meta é atingida e a data correspondente (último dia daquele mês).
 */
export function simularPorMes(falta: number, porMes: number, hoje: string): { meses: number; data: string } | null {
  if (porMes <= 0) return null
  const meses = Math.max(1, Math.ceil(falta / porMes))
  const [a, m] = hoje.split('-').map(Number)
  const fim = new Date(a, m - 1 + meses, 0) // último dia do mês (atual + meses − 1)
  return { meses, data: `${fim.getFullYear()}-${dd(fim.getMonth() + 1)}-${dd(fim.getDate())}` }
}

/** Meses entre duas datas ISO (de criação até a realização), mínimo 1. */
export function mesesEntre(inicio: string, fim: string): number {
  const [a1, m1] = inicio.split('-').map(Number)
  const [a2, m2] = fim.split('-').map(Number)
  return Math.max(1, (a2 - a1) * 12 + (m2 - m1))
}

export interface PlanoSonhos {
  ativos: number
  totalMeta: number
  totalGuardado: number
  /** Soma do "quanto guardar por mês" dos sonhos com data. */
  porMes: number
  semData: number
}

export function planejarSonhos(sonhos: Conta[], saldo: (id: string) => number, hoje: string): PlanoSonhos {
  const ativos = sonhos.filter((s) => !s.concluido_em && !s.arquivada)
  return ativos.reduce(
    (acc, s) => {
      const p = progressoCofrinho(s, saldo(s.id), hoje)
      acc.totalMeta += s.meta_cents ?? 0
      acc.totalGuardado += Math.max(0, saldo(s.id))
      if (p.porMes) acc.porMes += p.porMes
      if (!s.data_meta && !p.atingida) acc.semData += 1
      return acc
    },
    { ativos: ativos.length, totalMeta: 0, totalGuardado: 0, porMes: 0, semData: 0 },
  )
}

/**
 * Como dividir o pagamento ao realizar: o que sai do cofrinho, o que falta
 * pagar de outra conta/cartão e o que sobra no cofrinho para devolver.
 */
export function dividirRealizacao(valor: number, saldo: number) {
  const doCofrinho = Math.max(0, Math.min(valor, saldo))
  return { doCofrinho, restante: valor - doCofrinho, sobra: Math.max(0, saldo - doCofrinho) }
}
