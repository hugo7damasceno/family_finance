import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth-context'
import { invalidarFinanceiro } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import type { Conta, Escopo } from '@/types/database'
import { dividirRealizacao } from './calculo'

export interface DadosRealizacao {
  sonho: Conta
  saldo: number
  valor_cents: number
  data: string
  categoria_id: string | null
  /** Quando o sonho custou mais que o guardado: de onde sai o restante ('conta:<id>' ou 'cartao:<id>'). */
  restante_de: string
  /** Quando sobrou dinheiro no cofrinho: conta que recebe a sobra. */
  sobra_para: string | null
  /** A conta que recebe a sobra é do casal? (a transferência só é do casal se as duas contas forem) */
  sobra_para_casal: boolean
  nota: string | null
}

/**
 * Realiza o sonho:
 *  1. despesa paga com o dinheiro do cofrinho (até o saldo);
 *  2. se custou mais, despesa do restante na conta/cartão escolhido;
 *  3. se sobrou, transfere a sobra para outra conta (o cofrinho sai das listas);
 *  4. marca como conquista (data, valor e lembrança).
 */
export function useRealizarSonho() {
  const qc = useQueryClient()
  const { user, profile } = useAuth()
  return useMutation({
    mutationFn: async (d: DadosRealizacao) => {
      const { doCofrinho, restante, sobra } = dividirRealizacao(d.valor_cents, d.saldo)
      const escopo: Escopo = profile?.household_id && d.sonho.escopo === 'casal' ? 'casal' : 'individual'
      const base = {
        owner_id: user!.id,
        household_id: profile?.household_id ?? null,
        escopo,
        tipo: 'despesa' as const,
        data: d.data,
        categoria_id: d.categoria_id,
      }
      const descricao = `${d.sonho.icone ? `${d.sonho.icone} ` : ''}${d.sonho.nome} (sonho realizado)`

      if (doCofrinho > 0) {
        const { error } = await supabase
          .from('lancamentos')
          .insert({ ...base, descricao, valor_cents: doCofrinho, conta_id: d.sonho.id, pago: true })
        if (error) throw error
      }
      if (restante > 0) {
        const [tipo, id] = d.restante_de.split(':')
        const { error } = await supabase.from('lancamentos').insert({
          ...base,
          descricao: doCofrinho > 0 ? `${descricao} — complemento` : descricao,
          valor_cents: restante,
          conta_id: tipo === 'conta' ? id : null,
          cartao_id: tipo === 'cartao' ? id : null,
          pago: tipo !== 'cartao',
        })
        if (error) throw error
      }
      if (sobra > 0 && d.sobra_para) {
        const { error } = await supabase.from('lancamentos').insert({
          ...base,
          escopo: escopo === 'casal' && d.sobra_para_casal ? 'casal' : 'individual',
          tipo: 'transferencia',
          categoria_id: null,
          descricao: `Sobra do sonho ${d.sonho.nome}`,
          valor_cents: sobra,
          conta_id: d.sonho.id,
          conta_destino_id: d.sobra_para,
          pago: true,
        })
        if (error) throw error
      }
      const { error } = await supabase
        .from('contas')
        .update({ concluido_em: d.data, conquista_valor_cents: d.valor_cents, conquista_nota: d.nota })
        .eq('id', d.sonho.id)
      if (error) throw error
    },
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: ['contas'] })
      await invalidarFinanceiro(qc)
    },
  })
}
