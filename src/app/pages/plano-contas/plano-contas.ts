import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { PlanoContasService, ContaContabil } from '../../shared/services/plano-contas.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { Card } from '../../shared/components/card/card';

@Component({
  selector: 'app-plano-contas',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, Card],
  templateUrl: './plano-contas.html',
  styleUrl: './plano-contas.css'
})
export class PlanoContas implements OnInit {
  readonly planoService: PlanoContasService = inject(PlanoContasService);
  readonly empresasService: EmpresasService = inject(EmpresasService);

  readonly grupos = ['Ativo', 'Passivo', 'Patrimônio Líquido', 'Receitas', 'Despesas'];

  filtros = {
    busca: '',
    grupo: '',
    tipo: ''
  };

  mensagem = '';
  erro = '';
  editandoCodigo: string | null = null;
  novoSaldoInicial = 0;
  salvando = false;

  get contasFiltradas(): ContaContabil[] {
    const busca = this.filtros.busca.trim().toLowerCase();
    const grupo = this.filtros.grupo;
    const tipo = this.filtros.tipo;

    return this.planoService.contas().filter((c) => {
      const bateBusca =
        !busca ||
        c.codigo.toLowerCase().includes(busca) ||
        c.nome.toLowerCase().includes(busca);
      const bateGrupo = !grupo || c.grupo === grupo;
      const bateTipo = !tipo || c.tipo === tipo;
      return bateBusca && bateGrupo && bateTipo;
    });
  }

  ngOnInit(): void {
    const empresa = this.empresasService.selecionada();
    if (empresa?.id) {
      this.planoService.listar(empresa.id).subscribe({
        error: (err: HttpErrorResponse) => {
          this.erro = err.error?.erro || 'Não foi possível carregar o plano de contas.';
        }
      });
    }
  }

  aplicarFiltros(): void {
    // O getter contasFiltradas já reflete os filtros reativamente
  }

  iniciarEdicaoSaldo(conta: ContaContabil): void {
    this.erro = '';
    this.mensagem = '';
    this.editandoCodigo = conta.codigo;
    this.novoSaldoInicial = conta.saldoInicial;
  }

  cancelarEdicao(): void {
    this.editandoCodigo = null;
  }

  salvarSaldoInicial(conta: ContaContabil): void {
    this.erro = '';
    this.mensagem = '';
    this.salvando = true;

    this.planoService.atualizar(conta.codigo, {
      nome: conta.nome,
      grupo: conta.grupo,
      tipo: conta.tipo,
      natureza: conta.natureza,
      saldoInicial: Number(this.novoSaldoInicial) || 0
    }).subscribe({
      next: () => {
        this.salvando = false;
        this.editandoCodigo = null;
        this.mensagem = `Saldo inicial da conta ${conta.codigo} atualizado com sucesso.`;
      },
      error: (err: HttpErrorResponse) => {
        this.salvando = false;
        this.erro = err.error?.erro || 'Erro ao atualizar o saldo inicial da conta.';
      }
    });
  }

  excluirConta(conta: ContaContabil): void {
    this.erro = '';
    this.mensagem = '';

    this.planoService.excluir(conta.codigo).subscribe({
      next: () => {
        this.mensagem = `Conta ${conta.codigo} (${conta.nome}) excluída com sucesso.`;
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 422) {
          this.erro =
            err.error?.erro ||
            `Não é possível excluir a conta ${conta.codigo}: ela já possui lançamentos contábeis ou contas filhas vinculadas.`;
        } else {
          this.erro = err.error?.erro || 'Erro ao excluir a conta.';
        }
      }
    });
  }
}