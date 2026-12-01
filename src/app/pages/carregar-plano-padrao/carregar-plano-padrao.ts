import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { PlanoContasService } from '../../shared/services/plano-contas.service';
import { EmpresasService } from '../../shared/services/empresas.service';
import { Card } from '../../shared/components/card/card';

@Component({
  selector: 'app-carregar-plano-padrao',
  standalone: true,
  imports: [CommonModule, RouterLink, Card],
  templateUrl: './carregar-plano-padrao.html',
  styleUrl: './carregar-plano-padrao.css'
})
export class CarregarPlanoPadrao {
  private readonly planoService: PlanoContasService = inject(PlanoContasService);
  readonly empresasService: EmpresasService = inject(EmpresasService);
  private readonly router: Router = inject(Router);

  aplicando = false;
  erro = '';

  aplicarPlano(): void {
    this.erro = '';

    const empresa = this.empresasService.selecionada();
    if (!empresa?.id) {
      this.erro = 'Selecione uma empresa ativa antes de carregar o plano padrão.';
      return;
    }

    this.aplicando = true;

    this.planoService.carregarPlanoPadrao(empresa.id).subscribe({
      next: () => {
        this.aplicando = false;
        this.router.navigate(['/plano-contas']);
      },
      error: (err: HttpErrorResponse) => {
        this.aplicando = false;
        this.erro = err.error?.erro || 'Erro ao carregar o plano de contas padrão.';
      }
    });
  }
}