import { useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Aviso } from '@/components/ui/Card'
import { Input, MoneyInput, Select } from '@/components/ui/Field'
import { hojeISO } from '@/lib/datas'
import { formatarBRL } from '@/lib/money'
import { mensagemDeErro } from '@/lib/queries'
import { traduzirErro } from '@/lib/supabase'
import type { Conta } from '@/types/database'
import { ehCofrinho, useTransferir } from './api'
import { progressoCofrinho } from './cofrinho'

/** Guardar no cofrinho ou retirar dele (transferência entre contas). Usado em Contas e em Sonhos. */
export function FormMovimentoCofrinho({
  cofrinho,
  direcao,
  contas,
  saldo,
  onConcluir,
}: {
  cofrinho: Conta
  direcao: 'guardar' | 'retirar'
  contas: Conta[]
  saldo: (id: string) => number
  onConcluir: () => void
}) {
  const transferir = useTransferir()
  const p = progressoCofrinho(cofrinho, saldo(cofrinho.id))
  const comuns = contas.filter((c) => !ehCofrinho(c))
  const [outraId, setOutraId] = useState((comuns[0] ?? contas[0])?.id ?? '')
  const [valor, setValor] = useState(direcao === 'guardar' ? (p.porMes ?? 0) : 0)
  const [data, setData] = useState(hojeISO)
  const [erro, setErro] = useState<string | null>(null)
  const outra = contas.find((c) => c.id === outraId)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!outra) return setErro('Cadastre uma conta para movimentar o cofrinho.')
    if (valor <= 0) return setErro('Informe o valor.')
    if (direcao === 'retirar' && valor > saldo(cofrinho.id)) return setErro('O valor é maior que o saldo do cofrinho.')
    const [origem, destino] = direcao === 'guardar' ? [outra, cofrinho] : [cofrinho, outra]
    try {
      await transferir.mutateAsync({
        conta_id: origem.id,
        conta_destino_id: destino.id,
        valor_cents: valor,
        data,
        descricao: direcao === 'guardar' ? `Guardado em ${cofrinho.nome}` : `Retirado de ${cofrinho.nome}`,
        escopo: origem.escopo === 'casal' && destino.escopo === 'casal' ? 'casal' : 'individual',
      })
      onConcluir()
    } catch (err) {
      setErro(traduzirErro(mensagemDeErro(err)))
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <p className="text-sm text-slate-600">
        Saldo do cofrinho: <strong className="tabular-nums text-slate-900">{formatarBRL(saldo(cofrinho.id))}</strong>
      </p>
      <MoneyInput
        label={direcao === 'guardar' ? 'Quanto guardar' : 'Quanto retirar'}
        valor={valor}
        onChange={setValor}
        ajuda={
          direcao === 'guardar' && p.porMes
            ? `Sugestão para bater a meta no prazo: ${formatarBRL(p.porMes)}`
            : undefined
        }
      />
      <Select
        label={direcao === 'guardar' ? 'Sai da conta' : 'Vai para a conta'}
        value={outraId}
        onChange={(e) => setOutraId(e.target.value)}
        ajuda={outra ? `Saldo: ${formatarBRL(saldo(outra.id))}` : undefined}
      >
        {comuns.length > 0 && (
          <optgroup label="Contas">
            {comuns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </optgroup>
        )}
        {contas.some(ehCofrinho) && (
          <optgroup label="Outros cofrinhos">
            {contas.filter(ehCofrinho).map((c) => (
              <option key={c.id} value={c.id}>
                {c.icone ? `${c.icone} ` : ''}
                {c.nome}
              </option>
            ))}
          </optgroup>
        )}
      </Select>
      <Input label="Data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
      <p className="text-xs text-slate-500">Movimentar cofrinhos não conta como receita nem despesa.</p>
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <Button type="submit" carregando={transferir.isPending}>
        {direcao === 'guardar' ? (
          <ArrowDownToLine className="size-4" aria-hidden />
        ) : (
          <ArrowUpFromLine className="size-4" aria-hidden />
        )}
        {direcao === 'guardar' ? 'Guardar' : 'Retirar'}
      </Button>
    </form>
  )
}
