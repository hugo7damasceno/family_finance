import { useState } from 'react'
import { AlertTriangle, Download, Trash2 } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/Button'
import { Aviso, Card } from '@/components/ui/Card'
import { Input } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { hojeISO } from '@/lib/datas'
import { mensagemDeErro } from '@/lib/queries'
import { supabase, traduzirErro } from '@/lib/supabase'

/** Frase que precisa ser digitada (conferida também no banco). */
const FRASE = 'APAGAR MEUS DADOS'

const TABELAS = [
  'lancamentos',
  'contas',
  'cartoes',
  'pagamentos_fatura',
  'parcelamentos',
  'recorrencias',
  'terceiros',
  'orcamentos',
  'categorias',
] as const

/** Gera um arquivo JSON com tudo o que o usuário criou (antes de apagar). */
async function baixarCopia(userId: string) {
  const copia: Record<string, unknown> = { gerado_em: new Date().toISOString() }
  for (const t of TABELAS) {
    const { data, error } = await supabase.from(t).select('*').eq('owner_id', userId)
    if (error) throw error
    copia[t] = data
  }
  const { data: listas, error } = await supabase
    .from('listas_compras')
    .select('*, itens:itens_lista(*)')
    .eq('owner_id', userId)
  if (error) throw error
  copia.listas_compras = listas

  const url = URL.createObjectURL(new Blob([JSON.stringify(copia, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `family-finance-meus-dados-${hojeISO()}.json`
  a.click()
  URL.revokeObjectURL(url)
}

/** Zona de perigo das Configurações: apaga os dados financeiros do usuário. */
export function LimparDados() {
  const [aberto, setAberto] = useState(false)
  const [concluido, setConcluido] = useState(false)

  return (
    <Card className="border-red-200 lg:col-span-2">
      <h2 className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
        <AlertTriangle className="size-5 text-red-600" aria-hidden /> Limpar meus dados
      </h2>
      <p className="mb-3 text-sm text-slate-600">
        Apaga todos os lançamentos, contas, cofrinhos, cartões, parcelamentos, recorrências, terceiros, listas de
        compras e orçamentos que você criou, para começar do zero. Seu login, seu questionário e a conta conjunta
        continuam.
      </p>
      {concluido && (
        <Aviso tipo="sucesso" className="mb-3">
          Pronto: seus dados foram apagados.
        </Aviso>
      )}
      <Button
        variante="secundario"
        className="border-red-300 text-red-700 hover:bg-red-50"
        onClick={() => setAberto(true)}
      >
        <Trash2 className="size-4" aria-hidden /> Limpar meus dados…
      </Button>
      <Modal aberto={aberto} onFechar={() => setAberto(false)} titulo="Limpar meus dados">
        {aberto && (
          <Fluxo
            onCancelar={() => setAberto(false)}
            onConcluir={() => {
              setAberto(false)
              setConcluido(true)
            }}
          />
        )}
      </Modal>
    </Card>
  )
}

/** Duas etapas: (1) entender e baixar a cópia; (2) digitar a frase e a senha. */
function Fluxo({ onCancelar, onConcluir }: { onCancelar: () => void; onConcluir: () => void }) {
  const { user, household } = useAuth()
  const qc = useQueryClient()
  const [etapa, setEtapa] = useState<1 | 2>(1)
  const [entendi, setEntendi] = useState(false)
  const [baixando, setBaixando] = useState(false)
  const [baixou, setBaixou] = useState(false)
  const [frase, setFrase] = useState('')
  const [senha, setSenha] = useState('')
  const [apagando, setApagando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const fraseOk = frase.trim().toUpperCase() === FRASE

  async function onBaixar() {
    if (!user) return
    setErro(null)
    setBaixando(true)
    try {
      await baixarCopia(user.id)
      setBaixou(true)
    } catch (err) {
      setErro(`Não foi possível gerar a cópia: ${traduzirErro(mensagemDeErro(err))}`)
    } finally {
      setBaixando(false)
    }
  }

  async function onApagar(e: React.FormEvent) {
    e.preventDefault()
    if (!user?.email || !fraseOk || !senha) return
    setErro(null)
    setApagando(true)
    try {
      // 2ª validação: confirma a identidade com a senha antes de apagar.
      const { error: eSenha } = await supabase.auth.signInWithPassword({ email: user.email, password: senha })
      if (eSenha) throw new Error('Senha incorreta.')
      const { error } = await supabase.rpc('limpar_meus_dados', { p_confirmacao: FRASE })
      if (error) throw error
      try {
        Object.keys(localStorage)
          .filter((k) => k.startsWith('ff:compras:'))
          .forEach((k) => localStorage.removeItem(k))
      } catch {
        // armazenamento indisponível
      }
      await qc.invalidateQueries()
      onConcluir()
    } catch (err) {
      setErro(traduzirErro(mensagemDeErro(err)))
    } finally {
      setApagando(false)
    }
  }

  if (etapa === 1) {
    return (
      <div className="flex flex-col gap-4 text-sm text-slate-700">
        <p className="font-medium text-slate-900">Etapa 1 de 2 · O que vai acontecer</p>
        <div>
          <p className="mb-1 font-semibold text-red-700">Será apagado, sem como desfazer:</p>
          <ul className="list-disc space-y-0.5 pl-5">
            <li>lançamentos (receitas, despesas, transferências, dízimo e ofertas gerados);</li>
            <li>contas, cofrinhos, cartões e pagamentos de fatura;</li>
            <li>parcelamentos e lançamentos recorrentes;</li>
            <li>terceiros, listas de compras, orçamentos e categorias que você criou.</li>
          </ul>
        </div>
        <div>
          <p className="mb-1 font-semibold text-slate-900">Continua:</p>
          <p>seu login, seu perfil e questionário{household ? ' e a conta conjunta' : ''}.</p>
        </div>
        {household && (
          <Aviso tipo="atencao">
            Itens “da casa” que <strong>você</strong> criou (contas, cartões, despesas, listas) também somem para o seu
            cônjuge. O que ele criou não é apagado.
          </Aviso>
        )}
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="mb-2">Recomendado: baixe uma cópia antes de apagar.</p>
          <Button type="button" variante="secundario" onClick={onBaixar} carregando={baixando}>
            <Download className="size-4" aria-hidden />{' '}
            {baixou ? 'Cópia baixada ✓ (baixar de novo)' : 'Baixar cópia dos meus dados'}
          </Button>
        </div>
        <label className="flex items-start gap-3 font-medium">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-red-600"
            checked={entendi}
            onChange={(e) => setEntendi(e.target.checked)}
          />
          Entendo que os dados apagados não podem ser recuperados.
        </label>
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        <div className="flex gap-3">
          <Button type="button" variante="secundario" className="flex-1" onClick={onCancelar}>
            Cancelar
          </Button>
          <Button
            type="button"
            variante="perigo"
            className="flex-1"
            disabled={!entendi}
            motivo="Marque que entendeu que não dá para desfazer."
            onClick={() => setEtapa(2)}
          >
            Continuar
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={onApagar} className="flex flex-col gap-4 text-sm text-slate-700" noValidate>
      <p className="font-medium text-slate-900">Etapa 2 de 2 · Confirme</p>
      <Input
        label={`Digite ${FRASE}`}
        value={frase}
        onChange={(e) => setFrase(e.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        placeholder={FRASE}
      />
      <Input
        label="Sua senha"
        type="password"
        value={senha}
        onChange={(e) => setSenha(e.target.value)}
        autoComplete="current-password"
      />
      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      <div className="flex gap-3">
        <Button type="button" variante="secundario" className="flex-1" onClick={() => setEtapa(1)}>
          Voltar
        </Button>
        <Button
          type="submit"
          variante="perigo"
          className="flex-1"
          carregando={apagando}
          disabled={!fraseOk || !senha}
          motivo={!fraseOk ? `Digite exatamente ${FRASE}.` : 'Informe sua senha.'}
        >
          <Trash2 className="size-4" aria-hidden /> Apagar definitivamente
        </Button>
      </div>
    </form>
  )
}
