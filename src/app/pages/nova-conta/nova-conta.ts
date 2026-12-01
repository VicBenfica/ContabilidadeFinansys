import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  PlanoContasService,
  TipoConta,
  NaturezaConta
} from '../../shared/services/plano-contas.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { Card } from '../../shared/components/card/card';

@Component({
  selector: 'app-nova-conta',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, Card],
  templateUrl: './nova-conta.html',
  styleUrl: './nova-conta.css'
})
export class NovaConta implements OnInit {
  private readonly planoService: PlanoContasService = inject(PlanoContasService);
  readonly empresasService: EmpresasService = inject(EmpresasService);
  private readonly router: Router = inject(Router);
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  readonly grupos = ['Ativo', 'Passivo', 'Patrimônio Líquido', 'Receitas', 'Despesas'];

  codigoEmEdicao: string | null = null;
  erroCodigo = '';
  salvando = false;

  form = {
    codigo: '',
    nome: '',
    grupo: 'Ativo',
    tipo: 'Analítica' as TipoConta,
    contaSuperior: '',
    natureza: 'Devedora' as NaturezaConta,
    saldoInicial: 0
  };

  get contasSuperiores(): Array<{ codigo: string; label: string }> {
    return this.planoService
      .contas()
      .filter((c) => c.tipo === 'Sintética')
      .map((c) => ({
        codigo: c.codigo,
        label: `${c.codigo} — ${c.nome}`
      }));
  }

  get podeSalvar(): boolean {
    return (
      !this.salvando &&
      this.form.codigo.trim().length > 0 &&
      this.form.nome.trim().length > 0
    );
  }

  ngOnInit(): void {
    const codigoParam = this.route.snapshot.paramMap.get('codigo') || this.route.snapshot.queryParamMap.get('codigo');
    if (codigoParam) {
      this.codigoEmEdicao = codigoParam;
      const existente = this.planoService.contas().find((c) => c.codigo === codigoParam);
      if (existente) {
        this.form = {
          codigo: existente.codigo,
          nome: existente.nome,
          grupo: existente.grupo,
          tipo: existente.tipo,
          contaSuperior: existente.contaSuperior ?? '',
          natureza: existente.natureza,
          saldoInicial: existente.saldoInicial
        };
      }
    }
  }

  aoMudarGrupo(): void {
    if (this.form.grupo === 'Ativo' || this.form.grupo === 'Despesas') {
      this.form.natureza = 'Devedora';
    } else {
      this.form.natureza = 'Credora';
    }
  }

  salvarConta(): void {
    this.erroCodigo = '';

    if (!this.empresasService.selecionada()?.id) {
      this.erroCodigo = 'Selecione uma empresa ativa antes de salvar a conta.';
      return;
    }

    if (!this.form.codigo.trim() || !this.form.nome.trim()) {
      this.erroCodigo = 'Informe o código e o nome da conta.';
      return;
    }

    this.salvando = true;

    const dados = {
      codigo: this.form.codigo.trim(),
      nome: this.form.nome.trim(),
      grupo: this.form.grupo,
      tipo: this.form.tipo,
      natureza: this.form.natureza,
      saldoInicial: this.form.tipo === 'Analítica' ? Number(this.form.saldoInicial) || 0 : 0,
      contaSuperior: this.form.contaSuperior || null
    };

    const req$ = this.codigoEmEdicao
      ? this.planoService.atualizar(this.codigoEmEdicao, dados)
      : this.planoService.criar(dados);

    req$.subscribe({
      next: () => {
        this.salvando = false;
        this.router.navigate(['/plano-contas']);
      },
      error: (err: HttpErrorResponse) => {
        this.salvando = false;
        const detalhe = err.error?.detalhes?.[0]?.message;
        this.erroCodigo =
          detalhe ||
          err.error?.mensagem ||
          err.error?.erro ||
          'Não foi possível salvar a conta contábil.';
      }
    });
  }
}