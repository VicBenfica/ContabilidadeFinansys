import { Component, OnInit, inject, input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { EmpresasService } from '../../services/empresas.service';

@Component({
  selector: 'app-topbar',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './topbar.html',
  styleUrl: './topbar.css'
})
export class Topbar implements OnInit {
  readonly empresa = input<string>('');
  menuEmpresasAberto = false;

  readonly authService: AuthService = inject(AuthService);
  readonly empresas: EmpresasService = inject(EmpresasService);

  ngOnInit(): void {
    if (this.authService.getToken() && !this.authService.usuarioAtual()) {
      this.authService.buscarPerfil().subscribe({
        error: () => this.authService.logout()
      });
    }

    if (this.authService.getToken() && this.empresas.lista().length === 0) {
      this.empresas.listar().subscribe();
    }
  }

  selecionarEmpresa(id: number): void {
    this.empresas.selecionar(id);
    this.menuEmpresasAberto = false;
  }

  sair(): void {
    this.authService.logout();
  }
}