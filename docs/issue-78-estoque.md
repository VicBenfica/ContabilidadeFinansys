# Issue #78 — Integração de estoque

Implementação frontend baseada no código local de `../FinansysBanckend`, consultado em 01/12/2026. Nenhuma alteração no backend, banco, `.env` ou API publicada. Nenhum commit, push ou merge.

## Contratos confirmados

Base: `/api/empresas/:empresaId/estoque`. Fontes: `src/app.ts`, `routes/estoque.routes.ts`, `controllers/estoque.controller.ts`, `models/estoque.model.ts`, `services/estoque.service.ts` e `repositories/estoque.repository.ts` do backend.

| Método e caminho | Corpo / retorno |
| --- | --- |
| GET `/produtos` | Array direto: id, empresaId, codigo, nome, unidade, quantidadeAtual, custoMedio, valorTotalEstoque, criadoEm. |
| POST `/produtos` | codigo, nome, unidade; quantidadeInicial e custoInicial opcionais. Retorna produto, status 201. A tela envia ambos os saldos iniciais zerados para que a entrada seja contabilizada pelo endpoint de compra. |
| GET `/movimentacoes` | Array direto: id, empresaId, produtoId, produtoCodigo, produtoNome, lancamentoId, tipo (ENTRADA/SAIDA), data, quantidade, custoUnitario, valorTotal, precoVendaUnitario, valorVendaTotal, documento, observacao, criadoEm. Não aceita filtros no controller; filtros de produto e datas são locais. |
| POST `/entradas` | produtoId ou produtoCodigo, data, quantidade, custoUnitario, contaEstoqueCodigo, contaContrapartidaCodigo, documento e observacao opcionais. Retorna movimentação, status 201. |
| POST `/saidas` | produtoId ou produtoCodigo, data, quantidade, precoVendaUnitario opcional/nulo, contaEstoqueCodigo, contaCmvCodigo, contaRecebimentoCodigo, contaReceitaCodigo, documento e observacao opcionais. A tela de venda sempre envia preço unitário para gerar receita além do CMV. Retorna movimentação, status 201. |

Valor unitário enviado = valor total / quantidade. O servidor arredonda os totais monetários para centavos e calcula custo médio/CMV. A prévia do formulário usa o saldo consultado; a resposta e a recarga do servidor são definitivas. `valorTotal` da saída representa CMV, não receita. `lancamentoId` é usado no link para o diário; não se inventa número sequencial distinto desse ID.

As contas selecionáveis são analíticas, consultadas no plano da empresa ativa, sem depender dos códigos padrão do backend. A modalidade à vista/curto/longo prazo orienta a escolha da conta, mas não é campo da API. Apenas uma modalidade pode receber o valor integral. Histórico é enviado como `observacao`.

Erros seguem `shared/errors/errorHandler.ts`: `mensagem`, `status`, `timestamp`, e `detalhes` (issues do Zod para 422). O frontend preserva dados do formulário, mostra a mensagem e os detalhes de validação e não repete POST automaticamente. Bloqueia cliques duplicados enquanto o envio está pendente e depois de confirmado. Falha na recarga do diário é informada separadamente de sucesso na gravação.

## Pendências do backend

- **Transação:** `registrarEntrada` e `registrarSaida` criam lançamento, atualizam produto e inserem movimento em chamadas independentes. Falha intermediária pode deixar lançamento sem movimento ou saldo alterado sem histórico. É necessário implementar transação atômica/rotina no banco com rollback. Timeout/500 não prova que nada foi gravado; conferir estoque e diário antes de reenviar. O frontend não tenta compensar com outro lançamento.
- **Concorrência e idempotência:** leitura do saldo seguida de atualização absoluta permite perda de atualização e vendas concorrentes acima do saldo. Não há bloqueio, versão de saldo, atualização condicional nem chave idempotente. Bloqueio de botão cobre a instância do formulário, não outras abas, usuários ou reenvio após timeout. Resolver no servidor/banco.
- **Autorização:** as rotas de estoque são montadas em `app.ts` sem `authMiddleware`; `EstoqueService` apenas confirma a existência da empresa e resolve produto por empresa, sem validar vínculo entre usuário e empresa. Implementar autenticação e autorização por empresa no backend e verificar políticas do banco. Seleção de empresa no frontend não constitui controle de acesso.
- **Pagamentos mistos:** entrada aceita uma conta de contrapartida; saída aceita uma conta de recebimento. Não existe lista de parcelas ou distribuição entre contas. A interface bloqueia valores divididos entre modalidades. Suporte integral depende de novo contrato e operação transacional; não se fragmenta uma venda/compra em múltiplos POSTs.
- **Saldo histórico:** o retorno não inclui saldo após movimento; data de operação pode ser retroativa e cadastro pode ter saldo inicial sem movimento. A coluna existente exibe “—” e explica a ausência; somar movimentos não garante saldo correto.
- **Classificação de contas:** o backend valida conta existente e analítica, mas não impõe grupos adequados para estoque/receita/CMV/contrapartida. A escolha contábil é explícita; regras adicionais dependem do plano adotado pela empresa.

## Validação reproduzível

```powershell
npm.cmd run test:estoque
npm.cmd run build
git diff --check
```

`test:estoque` usa Chrome Headless e `tsconfig.estoque.spec.json`. HTTP é interceptado por `HttpTestingController`; componentes usam doubles locais. Não há chamadas à API publicada. A suíte cobre contratos, 422, carregamento/erro/vazio, atualização do estoque e diário, cancelamento de leituras antigas, troca de empresa, filtros, cadastro zerado, contas analíticas, preço unitário, CMV, saldo insuficiente, valores inválidos, pagamentos mistos e duplicidade.

Resultado final: **31 testes aprovados**, **build de produção aprovado** e **`git diff --check` sem erros**. Build e testes foram executados fora do sandbox após o compilador encontrar acesso negado aos diretórios no ambiente restrito.

O comando de testes com `tsconfig.spec.json` geral encontra um erro preexistente: `src/app/pages/estorno-lancamento/estorno-lancamento.spec.ts` importa `EstornoLivroDiario`, que não é exportado. A configuração específica permite validar esta entrega sem alterar o módulo de estorno. O build mantém o aviso preexistente de dependência CommonJS `exceljs`.

## Arquivos

- Serviço HTTP/estado: `src/app/shared/services/estoque.service.ts`.
- Formulários compartilhados: `src/app/shared/services/operacao-estoque.ts`.
- Proteção contra resposta de empresa anterior: `src/app/shared/services/lancamentos.service.ts`.
- TS, HTML e specs de `estoque`, `novo-produto`, `registrar-compra`, `registrar-venda`, `movimentacoes-estoque` em `src/app/pages/` (CSS preservado).
- Testes HTTP e suporte: `src/app/shared/services/estoque.service.spec.ts`, `estoque-test.helpers.spec.ts`.
- Execução: `package.json`, `tsconfig.estoque.spec.json`.
