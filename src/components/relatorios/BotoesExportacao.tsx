import { useState } from 'react'
import { Icone } from '../Icones'
import {
  exportarRelatorio,
  type DadosExportacaoRelatorio,
  type FormatoExportacaoRelatorio,
} from '../../domain/exportacaoRelatorios'

export interface BotoesExportacaoProps {
  montarDados: () => DadosExportacaoRelatorio
  desabilitado?: boolean
  onSucesso?: (mensagem: string) => void
  onErro?: (mensagem: string) => void
}

export function BotoesExportacao({
  montarDados,
  desabilitado = false,
  onSucesso,
  onErro,
}: BotoesExportacaoProps) {
  const [exportando, setExportando] = useState<FormatoExportacaoRelatorio | null>(null)

  async function acionar(formato: FormatoExportacaoRelatorio) {
    if (desabilitado || exportando) return
    setExportando(formato)
    try {
      const nome = await exportarRelatorio(formato, montarDados())
      onSucesso?.(`Arquivo ${nome} exportado.`)
    } catch (e) {
      onErro?.(e instanceof Error ? e.message : 'Não foi possível exportar o relatório.')
    } finally {
      setExportando(null)
    }
  }

  return (
    <div className="relatorio-acoes-export nao-imprimir">
      <button
        type="button"
        className="btn btn-secundario btn-compacto"
        disabled={desabilitado || exportando !== null}
        onClick={() => void acionar('xlsx')}
      >
        <Icone nome="planilha" size={15} />
        {exportando === 'xlsx' ? 'Exportando...' : 'Exportar XLSX'}
      </button>
      <button
        type="button"
        className="btn btn-secundario btn-compacto"
        disabled={desabilitado || exportando !== null}
        onClick={() => void acionar('csv')}
      >
        <Icone nome="download" size={15} />
        {exportando === 'csv' ? 'Exportando...' : 'Exportar CSV'}
      </button>
    </div>
  )
}
