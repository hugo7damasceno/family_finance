import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react'
import type { StatusOrcamento } from './calculo'

// Cores de status reservadas (skill dataviz): sempre acompanhadas de ícone e texto.
export const STATUS_ORCAMENTO: Record<StatusOrcamento, { cor: string; Icone: typeof CheckCircle2; texto: string }> = {
  ok: { cor: '#0ca30c', Icone: CheckCircle2, texto: 'Dentro do limite' },
  alerta: { cor: '#fab219', Icone: AlertTriangle, texto: 'Perto do limite' },
  estourado: { cor: '#d03b3b', Icone: XCircle, texto: 'Passou do limite' },
}
