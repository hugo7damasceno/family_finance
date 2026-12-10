import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth-context'
import { competencia, useMovimentos } from '@/features/dashboard/api'
import { adicionarMeses } from '@/lib/datas'
import { supabase } from '@/lib/supabase'
import type { Escopo } from '@/types/database'
import type { MovOrcamento, Orcamento } from './calculo'

export function useOrcamentos() {
  return useQuery({
    queryKey: ['orcamentos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('orcamentos').select('*').order('created_at')
      if (error) throw error
      return data as Orcamento[]
    },
  })
}

export const MESES_HISTORICO_ORCAMENTO = 3

/** Despesas do mês e dos 3 anteriores (para sugestões), já com o mês de competência. */
export function useMovimentosOrcamento(mes: string) {
  const q = useMovimentos(adicionarMeses(mes, -MESES_HISTORICO_ORCAMENTO), mes)
  const movs: MovOrcamento[] = (q.data ?? []).map((m) => ({
    tipo: m.tipo,
    valor_cents: m.valor_cents,
    categoria_id: m.categoria_id,
    escopo: m.escopo,
    owner_id: m.owner_id,
    terceiro_id: m.terceiro_id,
    mes: competencia(m),
  }))
  return { ...q, movs }
}

export interface DadosOrcamento {
  categoria_id: string
  escopo: Escopo
  limite_cents: number
  alerta_pct: number
}

export function useSalvarOrcamento() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()
  return useMutation({
    mutationFn: async ({ id, dados }: { id?: string; dados: DadosOrcamento }) => {
      const registro = { ...dados, household_id: profile?.household_id ?? null }
      const { error } = id
        ? await supabase.from('orcamentos').update(registro).eq('id', id)
        : await supabase.from('orcamentos').insert({ ...registro, owner_id: user!.id })
      if (error) {
        if (error.code === '23505') throw new Error('Essa categoria já tem orçamento. Edite o existente.')
        throw error
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orcamentos'] }),
  })
}

export function useExcluirOrcamento() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('orcamentos').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orcamentos'] }),
  })
}
