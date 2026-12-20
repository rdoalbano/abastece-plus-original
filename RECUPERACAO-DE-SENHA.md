# Abastece+ — recuperação por e-mail ou celular

## Instalação sobre a versão 2.0 existente

1. Faça backup do projeto, do `.env` e do banco PostgreSQL (procedimento em PAINEL-ADMIN.md).
2. Encerre frontend/backend (Ctrl+C). Extraia a nova pasta e copie os arquivos de código sobre a pasta original, mantendo o nome da pasta, seu `.env` e os dados anteriores. Não use `docker compose down -v` e não apague o volume do Docker.
3. Execute `npm ci`, depois `docker compose up -d db`. A migração 004 é automática ao iniciar o servidor; contas, permissões administrativas, reports e demais dados são preservados.

## Configurar o envio real

O aplicativo não usa chaves padrão, não retorna códigos temporários pela API e não simula entregas em produção. Cada canal só fica disponível se tiver as credenciais correspondentes e um segredo seguro configurado. Você pode habilitar primeiro e-mail e acrescentar SMS depois. Custos, limites, remetentes e disponibilidade de entrega dependem do fornecedor.

### 1. Gerar o segredo

No PowerShell, na raiz do projeto:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copie **somente para o seu .env local**, sem publicar ou enviar o valor a ninguém:

```env
RECOVERY_CODE_SECRET=COLE_AQUI_O_HEXADECIMAL_GERADO
```

O código exige exatamente 64 dígitos hexadecimais. Mantenha a mesma chave em todas as instâncias do backend. Se precisar rotacionar a chave, códigos pendentes e limites baseados nela deixam de valer; faça em manutenção planejada com monitoramento de envio.

### 2. E-mail via Resend

- Crie uma conta em https://resend.com/.
- Adicione/verifique seu domínio e as entradas DNS necessárias no painel. Para envio a usuários reais, utilize um remetente autorizado do seu domínio. O remetente de testes do Resend pode ter restrições de destinatário.
- Gere uma API key com permissão de envio e configure no `.env`:

```env
RESEND_API_KEY=COLE_SUA_CHAVE_DE_ENVIO
RECOVERY_EMAIL_FROM="Abastece+ <contato@seu-dominio.com.br>"
```

A integração utiliza o endpoint HTTPS POST /emails. Documentação: https://resend.com/docs/api-reference/emails/send-email

### 3. SMS via Twilio

- Crie uma conta em https://www.twilio.com/ e configure Programmable Messaging, incluindo o remetente permitido e um Messaging Service apto a encaminhar SMS ao Brasil.
- Verifique preços, requisitos locais, permissões geográficas e limites de gasto. Contas de teste podem restringir destinatários. Não presuma que qualquer número Twilio pode enviar para qualquer destino.
- No `.env`:

```env
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=COLE_SEU_TOKEN
TWILIO_MESSAGING_SERVICE_SID=MG...
TWILIO_FROM_NUMBER=
```

Como alternativa ao Messaging Service, deixe o SID de serviço vazio e informe um número remetente Twilio autorizado em `TWILIO_FROM_NUMBER` (+código do país e número). O destinatário aceito pela interface é um celular brasileiro com DDD (11 dígitos), normalizado para +55. A aplicação usa SMS, não WhatsApp. Documentação: https://www.twilio.com/docs/messaging/api/message-resource

**Não use variáveis VITE_ para segredos.** Preserve as variáveis anteriores do Abastece+ e nunca compartilhe o .env. Em produção, proteja a chave de cada provedor, configure alertas e limites de gastos, use HTTPS e monitore abuso.

### 4. Iniciar e verificar

Em um terminal:
```powershell
npm run server
```
Em outro, `npm run dev`. Confira os canais habilitados em http://localhost:3001/api/auth/recovery/options com `Invoke-RestMethod`:

```powershell
Invoke-RestMethod http://localhost:3001/api/auth/recovery/options
```

A resposta informa apenas se os campos necessários estão configurados, não valida entrega real. Teste com seu próprio e-mail e telefone, verificando o painel do provedor se não chegar. Não envie a terceiros sem autorização.

## Como usar

### Cadastro novo
Após criar uma conta, escolha e confirme e-mail, celular ou ambos. Digite a senha atual e o código temporário que chegar pelo canal selecionado. Você pode continuar sem configurar e cadastrar depois em **Conta**. O código de emergência continua como opção adicional. Se nenhum provedor estiver configurado, o cadastro continua utilizando o código de emergência.

### Contas anteriores
Entre com seu usuário e senha, abra **Conta → Recuperação por e-mail ou celular** e adicione os contatos. Nenhum contato é inventado ou confirmado automaticamente. Para alterar um contato já confirmado, o antigo permanece ativo até confirmar o novo; você também pode removê-lo informando a senha atual. Um contato só pode pertencer a uma conta por canal.

### Esqueci minha senha
Na tela de login, clique em **Esqueci minha senha**, escolha e-mail ou SMS e informe o contato que já foi confirmado. Digite o código de seis dígitos que receber, a nova senha e a confirmação. Após o reset, entre com seu usuário (preenchido automaticamente) e a nova senha. As sessões anteriores e os códigos pendentes são revogados, e o código de emergência anterior é invalidado; gere outro na aba Conta se desejar. O painel administrativo continua protegido pelas permissões já existentes no banco. A recuperação de acesso não concede permissões administrativas.

Se o usuário antigo esqueceu a senha antes de cadastrar um contato e também não tem o código de emergência, o sistema não pode confirmar sua identidade automaticamente. O suporte não deve redefinir uma conta sem um processo confiável de verificação de identidade. Se perder acesso ao e-mail e celular, use o código de emergência.

## Segurança e privacidade

- Códigos aleatórios de seis dígitos com HMAC-SHA-256 e segredo exclusivo do servidor; prazo máximo de dez minutos; cinco tentativas, uso único e revogação de desafios quando contatos ou senha são alterados.
- Verificação de contato exige sessão válida, senha atual e código recebido; sessão específica vinculada ao desafio. A recuperação só é enviada a um contato confirmado. Requisições de recuperação retornam a mesma mensagem para contatos existentes, inexistentes e envios limitados. Envio é assíncrono; se o processo reiniciar durante o envio, solicite outro código após o intervalo.
- O PostgreSQL mantém limites por destino/conta, com espera mínima de um minuto, até três envios por hora e seis por dia por contato, dez por dia por conta e teto global de 500 e-mails e 100 SMS/dia. A API também mantém limites locais por IP. Configure proteção adicional de abuso (WAF/CAPTCHA, limites distribuídos no proxy, monitoramento de gasto, entrega e auditoria) antes de publicação pública. O SMS pode sofrer riscos de troca de SIM e reciclagem de números; para contas administrativas, prefira e-mail protegido por MFA e mantenha o código de emergência. A aplicação não implementa MFA de login.
- Contatos confirmados ficam no PostgreSQL e são enviados ao provedor de entrega apenas para verificação e recuperação. São privados da conta, aparecem na exportação de dados e são removidos ao excluir a conta. Backup e operação do banco exigem proteção de acesso e política de retenção; os dados de contato não recebem criptografia em nível de coluna nesta versão.
- Os limites e desafios expiram e são limpos periodicamente; não são impressos códigos, credenciais, mensagens do provedor ou contatos no log do servidor.

## Testes

`npm run lint`, `npm test`, `npm run build`, `npm run test:recovery:browser`. Os testes usam PostgreSQL/PostGIS de teste e simulam as respostas HTTP dos provedores; não enviam mensagens reais, não usam o seu banco e não exigem suas chaves. A confirmação de entrega real exige configurar as contas dos provedores e testar seu próprio endereço e telefone.
