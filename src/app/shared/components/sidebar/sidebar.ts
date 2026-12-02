import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.css',
})
export class Sidebar {
  readonly auth = inject(AuthService);
  readonly itens: { nome: string; icone: string; rota: string | null }[] = [
    { nome: 'Visão geral', icone: '▦', rota: '/home' },
    { nome: 'Plano de contas', icone: '▤', rota: '/plano-contas' },
    { nome: 'Livro Diário', icone: '≡', rota: '/livro-diario' },
    { nome: 'Livro Razão', icone: '◫', rota: '/livro-razao' },
    { nome: 'Relatórios', icone: '▧', rota: '/relatorios' },
    { nome: 'Estoque', icone: '◇', rota: '/estoque' },
    { nome: 'Ativos imobilizados', icone: '▣', rota: '/ativos-imobilizados' },
  ];
}