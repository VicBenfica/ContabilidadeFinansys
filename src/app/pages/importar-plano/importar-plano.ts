import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  PlanoContasService,
  TipoConta,
  NaturezaConta
} from '../../shared/services/plano-contas.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { Card } from '../../shared/components/card/card';

export interface ItemPreviaPlano {
  codigo: string;
  nome: string;
  grupo: string;
  tipo: TipoConta;
  natureza: NaturezaConta;
  saldoInicial: number;
  valida: boolean;
  status: string;
  erro?: string;
}

@Component({
  selector: 'app-importar-plano',
  standalone: true,
  imports: [CommonModule, RouterLink, Card],
  templateUrl: './importar-plano.html',
  styleUrl: './importar-plano.css'
})
export class ImportarPlano {
  private readonly planoService: PlanoContasService = inject(PlanoContasService);
  readonly empresasService: EmpresasService = inject(EmpresasService);
  private readonly router: Router = inject(Router);

  mensagemArquivo = '';
  previa: ItemPreviaPlano[] = [];
  importando = false;
  erro = '';

  get contasValidas(): ItemPreviaPlano[] {
    return this.previa.filter((item) => item.valida);
  }

  aoSelecionarCsv(event: Event): void {
    this.erro = '';
    const input = event.target as HTMLInputElement;
    const arquivo = input.files?.[0];
    if (!arquivo) return;

    this.mensagemArquivo = `Arquivo selecionado: ${arquivo.name}`;

    const leitor = new FileReader();
    leitor.onload = () => {
      this.processarCsv(String(leitor.result ?? ''));
    };
    leitor.onerror = () => {
      this.mensagemArquivo = 'Não foi possível ler o arquivo CSV.';
    };
    leitor.readAsText(arquivo, 'UTF-8');
  }

  usarExemploCsv(): void {
    this.erro = '';
    this.mensagemArquivo = 'Modelo de exemplo carregado (6 contas).';

    const exemplo = [
      'codigo;nome;grupo;tipo;natureza;saldoInicial',
      '1;Ativo;Ativo;Sintética;Devedora;0',
      '1.1;Ativo Circulante;Ativo;Sintética;Devedora;0',
      '1.1.01;Caixa Geral;Ativo;Analítica;Devedora;5000',
      '1.1.02;Bancos Conta Movimento;Ativo;Analítica;Devedora;12000',
      '2;Passivo;Passivo;Sintética;Credora;0',
      '3.1.01;Capital Social Subscrito;Patrimônio Líquido;Analítica;Credora;17000'
    ].join('\n');

    this.processarCsv(exemplo);
  }

  private processarCsv(conteudo: string): void {
    const linhas = conteudo
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (linhas.length === 0) {
      this.previa = [];
      this.mensagemArquivo = 'O arquivo CSV está vazio.';
      return;
    }

    const separador = linhas[0].includes(';') ? ';' : ',';
    const primeiraLinha = linhas[0].toLowerCase();
    const inicio = primeiraLinha.includes('codigo') || primeiraLinha.includes('código') ? 1 : 0;

    const itens: ItemPreviaPlano[] = [];

    for (let i = inicio; i < linhas.length; i++) {
      const cols = linhas[i].split(separador).map((c) => c.trim().replace(/^"|"$/g, ''));
      const codigo = cols[0] ?? '';
      const nome = cols[1] ?? '';

      const temColunaGrupo = cols.length >= 6;
      const grupo = temColunaGrupo ? (cols[2] || this.inferirGrupo(codigo)) : this.inferirGrupo(codigo);
      const tipoStr = (temColunaGrupo ? cols[3] : cols[2]) ?? '';
      const naturezaStr = (temColunaGrupo ? cols[4] : cols[3]) ?? '';
      const saldoStr = (temColunaGrupo ? cols[5] : cols[4]) ?? '0';

      const tipo: TipoConta = tipoStr.toLowerCase().startsWith('sint')
        ? 'Sintética'
        : tipoStr.toLowerCase().startsWith('anal')
          ? 'Analítica'
          : codigo.split('.').length >= 3
            ? 'Analítica'
            : 'Sintética';

      const natureza: NaturezaConta = naturezaStr.toLowerCase().startsWith('cred')
        ? 'Credora'
        : naturezaStr.toLowerCase().startsWith('dev')
          ? 'Devedora'
          : codigo.startsWith('2') || codigo.startsWith('3') || codigo.startsWith('4')
            ? 'Credora'
            : 'Devedora';

      const saldoInicial = Number(saldoStr.replace(',', '.')) || 0;
      const valida = codigo.length > 0 && nome.length > 0;

      itens.push({
        codigo,
        nome,
        grupo,
        tipo,
        natureza,
        saldoInicial,
        valida,
        status: valida ? 'Válida' : 'Código ou nome ausente',
        erro: valida ? undefined : 'Código ou nome ausente'
      });
    }

    this.previa = itens;
  }

  confirmarImportacao(): void {
    this.erro = '';
    const empresa = this.empresasService.selecionada();
    if (!empresa?.id) {
      this.erro = 'Selecione uma empresa ativa antes de importar.';
      return;
    }

    const validas = this.contasValidas;
    if (validas.length === 0) return;

    this.importando = true;
    this.planoService.importarEmLote(validas, empresa.id).subscribe({
      next: () => {
        this.importando = false;
        this.router.navigate(['/plano-contas']);
      },
      error: (err: HttpErrorResponse) => {
        this.importando = false;
        this.erro = err.error?.erro || 'Erro ao importar contas para a API.';
      }
    });
  }

  private inferirGrupo(codigo: string): string {
    const raiz = codigo.split('.')[0];
    switch (raiz) {
      case '1': return 'Ativo';
      case '2': return 'Passivo';
      case '3': return 'Patrimônio Líquido';
      case '4': return 'Receitas';
      case '5': return 'Despesas';
      default: return 'Ativo';
    }
  }
}