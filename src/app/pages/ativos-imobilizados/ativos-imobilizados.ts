import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Card } from '../../shared/components/card/card';
import { EmpresasService } from '../../shared/services/empresas.service';

import {
  AtivosService,
  type AtivoImobilizadoApi,
  type ResultadoDepreciacaoApi,
} from '../../shared/services/ativos.service';
import { PlanoContasService } from '../../shared/services/plano-contas.service';

@Component({
  selector: 'app-ativos-imobilizados',
  standalone: true,
  imports: [Card, FormsModule, RouterLink],
  templateUrl: './ativos-imobilizados.html',
  styleUrl: './ativos-imobilizados.css',
})
export class AtivosImobilizados {
  private readonly empresasService = inject(EmpresasService);
  private readonly planoService = inject(PlanoContasService);
  readonly ativosService = inject(AtivosService);

  readonly empresa = this.empresasService.selecionada;

  private readonly moeda = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

  readonly hojeIso = new Date().toISOString().slice(0, 10);
  readonly competenciaAtual = `${String(new Date().getMonth() + 1).padStart(2, '0')}/${new Date().getFullYear()}`;

  // Filtros da listagem
  busca = '';
  filtroStatus: '' | 'ATIVO' | 'BAIXADO' = '';

  // Feedbacks globais
  mensagemSucesso = signal('');
  mensagemErro = signal('');
  ultimoResultadoDepreciacao = signal<ResultadoDepreciacaoApi | null>(null);

  // Modal: Novo Ativo
  modalCadastroAberto = signal(false);
  salvandoCadastro = signal(false);
  erroCadastro = signal('');
  formCadastro = this.criarFormCadastroInicial();

  // Modal: Depreciação Mensal
  modalDepreciacaoAberto = signal(false);
  processandoDepreciacao = signal(false);
  erroDepreciacao = signal('');
  formDepreciacao = {
    data: this.hojeIso,
    competencia: this.competenciaAtual,
    historico: '',
  };

  // Modal: Baixa de Ativo
  ativoParaBaixa = signal<AtivoImobilizadoApi | null>(null);
  processandoBaixa = signal(false);
  erroBaixa = signal('');
  formBaixa = {
    dataBaixa: this.hojeIso,
    contaContrapartidaBaixaCodigo: '3.2.03',
    historico: '',
  };

  readonly contasAnaliticas = computed(() =>
    this.planoService.contas().filter((c) => c.tipo === 'Analítica'),
  );

  readonly contasImobilizado = computed(() =>
    this.contasAnaliticas().filter(
      (c) => c.codigo.startsWith('1.2') && !c.nome.toLowerCase().includes('depreciação'),
    ),
  );

  readonly contasDepreciacaoAcumulada = computed(() =>
    this.contasAnaliticas().filter(
      (c) => c.codigo.startsWith('1.2') && c.nome.toLowerCase().includes('depreciação'),
    ),
  );

  readonly contasDespesa = computed(() =>
    this.contasAnaliticas().filter((c) => c.codigo.startsWith('3')),
  );

  readonly contasDisponibilidades = computed(() =>
    this.contasAnaliticas().filter((c) => c.codigo.startsWith('1.1') || c.codigo.startsWith('2.1')),
  );

  readonly totais = computed(() => {
    const ativos = this.ativosService.ativos().filter((a) => a.status === 'ATIVO');
    const totalAquisicao = ativos.reduce((acc, a) => acc + a.valorAquisicao, 0);
    const totalDepreciado = ativos.reduce((acc, a) => acc + a.depreciacaoAcumulada, 0);
    const totalLiquido = ativos.reduce((acc, a) => acc + a.valorContabilLiquido, 0);

    return {
      quantidadeAtivos: ativos.length,
      totalAquisicao,
      totalDepreciado,
      totalLiquido,
    };
  });

  constructor() {
    effect(() => {
      const emp = this.empresa();
      if (!emp?.id) return;

      this.ativosService.listar(emp.id).subscribe({
        error: (err) => this.mensagemErro.set(this.extrairErro(err, 'Erro ao carregar ativos.')),
      });

      if (this.planoService.contas().length === 0) {
        this.planoService.listar(emp.id).subscribe();
      }
    });
  }

  get ativosFiltrados(): AtivoImobilizadoApi[] {
    const termo = this.busca.trim().toLowerCase();
    return this.ativosService.ativos().filter((a) => {
      if (this.filtroStatus && a.status !== this.filtroStatus) return false;
      if (!termo) return true;
      return (
        a.codigo.toLowerCase().includes(termo) ||
        a.nome.toLowerCase().includes(termo) ||
        (a.descricao ?? '').toLowerCase().includes(termo)
      );
    });
  }

  formatarMoeda(valor: number): string {
    return this.moeda.format(valor);
  }

  formatarData(data: string | null | undefined): string {
    if (!data) return '—';
    const [ano, mes, dia] = data.slice(0, 10).split('-');
    return dia && mes && ano ? `${dia}/${mes}/${ano}` : data;
  }

  // --- CADASTRO ---
  private criarFormCadastroInicial() {
    return {
      codigo: '',
      nome: '',
      descricao: '',
      dataAquisicao: this.hojeIso,
      valorAquisicao: null as number | null,
      valorResidual: 0,
      vidaUtilMeses: 60,
      contaImobilizadoCodigo: '1.2.02',
      contaDepreciacaoAcumuladaCodigo: '1.2.03',
      contaDespesaDepreciacaoCodigo: '3.2.03',
      gerarLancamentoAquisicao: true,
      contaContrapartidaCodigo: '1.1.02',
      documento: '',
    };
  }

  abrirModalCadastro(): void {
    this.formCadastro = this.criarFormCadastroInicial();
    this.erroCadastro.set('');
    this.modalCadastroAberto.set(true);
  }

  fecharModalCadastro(): void {
    if (!this.salvandoCadastro()) {
      this.modalCadastroAberto.set(false);
    }
  }

  salvarAtivo(): void {
    const emp = this.empresa();
    if (!emp?.id || this.salvandoCadastro()) return;

    const valorAquisicao = Number(this.formCadastro.valorAquisicao ?? 0);
    const valorResidual = Number(this.formCadastro.valorResidual ?? 0);
    const vidaUtilMeses = Number(this.formCadastro.vidaUtilMeses ?? 0);

    if (!this.formCadastro.codigo.trim() || !this.formCadastro.nome.trim()) {
      this.erroCadastro.set('Informe o código e o nome do ativo.');
      return;
    }
    if (valorAquisicao <= 0) {
      this.erroCadastro.set('O valor de aquisição deve ser maior que zero.');
      return;
    }
    if (valorResidual < 0 || valorResidual >= valorAquisicao) {
      this.erroCadastro.set('O valor residual deve ser maior ou igual a zero e menor que o valor de aquisição.');
      return;
    }
    if (vidaUtilMeses <= 0) {
      this.erroCadastro.set('A vida útil em meses deve ser maior que zero.');
      return;
    }

    this.salvandoCadastro.set(true);
    this.erroCadastro.set('');

    this.ativosService
      .criar(
        {
          codigo: this.formCadastro.codigo.trim(),
          nome: this.formCadastro.nome.trim(),
          descricao: this.formCadastro.descricao.trim() || null,
          dataAquisicao: this.formCadastro.dataAquisicao,
          valorAquisicao,
          valorResidual,
          vidaUtilMeses,
          contaImobilizadoCodigo: this.formCadastro.contaImobilizadoCodigo,
          contaDepreciacaoAcumuladaCodigo: this.formCadastro.contaDepreciacaoAcumuladaCodigo,
          contaDespesaDepreciacaoCodigo: this.formCadastro.contaDespesaDepreciacaoCodigo,
          gerarLancamentoAquisicao: this.formCadastro.gerarLancamentoAquisicao,
          contaContrapartidaCodigo: this.formCadastro.contaContrapartidaCodigo,
          documento: this.formCadastro.documento.trim() || null,
        },
        emp.id,
      )
      .subscribe({
        next: (ativo) => {
          this.salvandoCadastro.set(false);
          this.modalCadastroAberto.set(false);
          this.mensagemErro.set('');
          this.mensagemSucesso.set(
            `Ativo "${ativo.codigo} - ${ativo.nome}" cadastrado com sucesso` +
              (ativo.lancamentoAquisicaoId
                ? ` (lançamento #${ativo.lancamentoAquisicaoId} gerado no Livro Diário).`
                : '.'),
          );
        },
        error: (err) => {
          this.salvandoCadastro.set(false);
          this.erroCadastro.set(this.extrairErro(err, 'Não foi possível cadastrar o ativo.'));
        },
      });
  }

  // --- DEPRECIAÇÃO MENSAL ---
  abrirModalDepreciacao(): void {
    this.formDepreciacao = {
      data: this.hojeIso,
      competencia: this.competenciaAtual,
      historico: '',
    };
    this.erroDepreciacao.set('');
    this.modalDepreciacaoAberto.set(true);
  }

  fecharModalDepreciacao(): void {
    if (!this.processandoDepreciacao()) {
      this.modalDepreciacaoAberto.set(false);
    }
  }

  executarDepreciacao(): void {
    const emp = this.empresa();
    if (!emp?.id || this.processandoDepreciacao()) return;

    if (!this.formDepreciacao.data) {
      this.erroDepreciacao.set('Informe a data do lançamento de depreciação.');
      return;
    }

    this.processandoDepreciacao.set(true);
    this.erroDepreciacao.set('');

    this.ativosService
      .depreciar(
        {
          data: this.formDepreciacao.data,
          competencia: this.formDepreciacao.competencia.trim() || null,
          historico: this.formDepreciacao.historico.trim() || null,
        },
        emp.id,
      )
      .subscribe({
        next: (resultado) => {
          this.processandoDepreciacao.set(false);
          this.modalDepreciacaoAberto.set(false);
          this.ultimoResultadoDepreciacao.set(resultado);
          this.mensagemErro.set('');
          this.mensagemSucesso.set(
            `Depreciação apurada para ${resultado.quantidadeAtivosDepreciados} ativo(s) no total de ${this.formatarMoeda(resultado.valorTotalDepreciado)} (lançamento #${resultado.lancamentoId}).`,
          );
          this.ativosService.listar(emp.id).subscribe();
        },
        error: (err) => {
          this.processandoDepreciacao.set(false);
          this.erroDepreciacao.set(
            this.extrairErro(err, 'Não foi possível executar a depreciação mensal.'),
          );
        },
      });
  }

  // --- BAIXA DE ATIVO ---
  abrirModalBaixa(ativo: AtivoImobilizadoApi): void {
    this.ativoParaBaixa.set(ativo);
    this.formBaixa = {
      dataBaixa: this.hojeIso,
      contaContrapartidaBaixaCodigo: '3.2.03',
      historico: '',
    };
    this.erroBaixa.set('');
  }

  fecharModalBaixa(): void {
    if (!this.processandoBaixa()) {
      this.ativoParaBaixa.set(null);
    }
  }

  confirmarBaixa(): void {
    const emp = this.empresa();
    const ativo = this.ativoParaBaixa();
    if (!emp?.id || !ativo || this.processandoBaixa()) return;

    if (!this.formBaixa.dataBaixa) {
      this.erroBaixa.set('Informe a data da baixa do ativo.');
      return;
    }

    this.processandoBaixa.set(true);
    this.erroBaixa.set('');

    this.ativosService
      .baixar(
        ativo.id,
        {
          dataBaixa: this.formBaixa.dataBaixa,
          contaContrapartidaBaixaCodigo: this.formBaixa.contaContrapartidaBaixaCodigo,
          historico: this.formBaixa.historico.trim() || null,
        },
        emp.id,
      )
      .subscribe({
        next: (baixado) => {
          this.processandoBaixa.set(false);
          this.ativoParaBaixa.set(null);
          this.mensagemErro.set('');
          this.mensagemSucesso.set(
            `Baixa do ativo "${baixado.codigo} - ${baixado.nome}" registrada com estorno da depreciação acumulada` +
              (baixado.lancamentoBaixaId ? ` (lançamento #${baixado.lancamentoBaixaId}).` : '.'),
          );
        },
        error: (err) => {
          this.processandoBaixa.set(false);
          this.erroBaixa.set(this.extrairErro(err, 'Não foi possível realizar a baixa do ativo.'));
        },
      });
  }

  private extrairErro(err: any, fallback: string): string {
    return (
      err?.error?.message ||
      err?.error?.erro ||
      err?.message ||
      fallback
    );
  }
}