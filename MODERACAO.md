# Gestão de usuários e moderação — Abastece+

## Atualização do projeto existente

1. Encerre o servidor Node e o Vite. Faça uma cópia da pasta atual, do arquivo .env e um backup do PostgreSQL (consulte o README).
2. Extraia esta versão e copie os arquivos por cima do projeto existente, mantendo seu .env original e o mesmo projeto/volume do Docker Compose. Este ZIP não inclui credenciais nem bancos de dados reais.
3. Na pasta do projeto, execute `npm ci`, `docker compose up -d db`, `npm run server`. O servidor aplica automaticamente a migration 005, que preserva contas e dados existentes. Em outro terminal execute `npm run dev`. Não execute `docker compose down -v`: isso pode apagar o banco.
4. Entre em /admin com a sua conta administrativa existente. A nova aba Usuários fica ao lado da visão geral. Abra Gerenciar usuários ou selecione o autor de um report/publicação.

## Ações disponíveis

- **Advertir:** registra uma advertência com motivo; a conta continua funcionando.
- **Suspender:** bloqueia o acesso às funcionalidades por 1 a 365 dias. O fim do prazo libera a conta automaticamente, sem precisar de tarefa agendada. Também pode ser encerrada manualmente.
- **Banir:** bloqueia por tempo indeterminado, até que um administrador desbana a conta.
- **Desbanir / Encerrar suspensão / Regularizar:** libera o acesso e mantém o histórico da ação.
- **Excluir definitivamente:** remove o cadastro e os dados vinculados no banco ativo (sessões, preferências, abastecimentos, viagens, contatos de recuperação, reports, publicações de preços e histórico de moderação). Exige motivo, nome exato do usuário e a senha do administrador. Não pode ser revertida pelo painel.

A lista apresenta o total de contas e as quantidades por situação, busca por nome de usuário ou UUID, situação, data de cadastro, tipo da conta, verificação do e-mail sem revelar seu endereço, contagem de reports, publicações e advertências. A página de detalhes inclui o histórico de até 100 ações recentes, seus operadores e links para contribuições filtradas pelo ID. A lista e o registro de exclusões são paginados. A identificação é da conta, não da pessoa física; não há rastreamento de dispositivo, IP, GPS nem impedimento de que alguém crie outra conta. Todos os registros de administração exigem uma conta com papel administrativo, concedido pelo procedimento existente.

## O que o usuário vê

Em Minha conta, o cartão Estado da conta informa situação atual, motivo, prazo (se houver) e histórico. A advertência não impede acesso. Suspensão e banimento encerram as sessões anteriores: ao entrar novamente com as credenciais, o usuário encontra uma tela restrita de Minha conta, onde consegue ver o motivo, consultar histórico, exportar os próprios dados, excluir a própria conta ou sair, mas nenhuma outra funcionalidade. O aplicativo verifica a sessão periodicamente e ao voltar ao foco; as APIs verificam a situação no servidor, não apenas no frontend. Solicitações já iniciadas antes de uma ação podem terminar. Alterar ou recuperar a senha não remove uma restrição.

## Segurança e tratamento de dados

- Contas administrativas são protegidas contra punições e exclusão por outro operador no painel; a concessão/revogação de papéis administrativos continua no CLI existente.
- Motivos são obrigatórios (5 a 500 caracteres). Escreva motivos objetivos; não inclua senhas, informações sensíveis ou dados pessoais de terceiros. Os motivos das punições e regularizações são visíveis ao titular.
- A exclusão administrativa conserva somente um recibo operacional separado com o UUID da conta apagada, operador, motivo e data. Ele não retém automaticamente o nome ou os contatos do usuário removido. Backups feitos antes da exclusão não são apagados pelo sistema.
- Não há envio automático de e-mail ou SMS de punição. A interface de recuperação por e-mail existente foi mantida. 
- Não use o painel como prova de identidade civil: contas usam apelidos e o e-mail é opcional.

## Testes

`npm run lint`, `npm run build`, `npm test` (inclui tests/moderation.test.js). Para o teste visual e funcional de ponta a ponta, use `npm run test:moderation:browser` com Chromium disponível, ou configure CHROMIUM_PATH com o executável local.
