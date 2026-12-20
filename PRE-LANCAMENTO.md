# Checklist de pré-lançamento — Abastece+ 2.0

Esta lista é para a futura publicação pública; não representa tarefas já contratadas/executadas.

- [ ] Node 24.x atualizado, npm ci, lint, build, testes; validar dependências com auditoria atual.
- [ ] PostgreSQL + PostGIS em volume persistente, conexão TLS verificada em host remoto, usuário com mínimo privilégio, backup cifrado e restauração testada.
- [ ] Separar credenciais de migrador, banco, ambiente de teste e produção. Não publicar .env, tokens, SQLite original, dumps ou dados em Git.
- [ ] Configurar HTTPS real, NODE_ENV=production e APP_ORIGIN=https://dominio; servir o build pelo Express atrás de proxy confiável. TRUST_PROXY=1 só se houver exatamente um proxy confiável imediatamente à frente e o Express não estiver acessível diretamente.
- [ ] Testar cookies e CSP sob HTTPS, revogação de sessões, alteração e recuperação de senha, exclusão, isolamento entre contas, importação SQLite e backup.
- [ ] Definir limite de solicitações distribuído (Redis ou gateway), proteção contra abuso, senha comprometida/bloqueada e monitoramento; as proteções atuais em memória funcionam em uma instância.
- [ ] Testar ORS/Pelias/Overpass/CombustívelAPI com rede e chaves válidas, cotas, termos e cobertura. O provedor de geocodificação pode alterar endpoints; acompanhar documentação. Para uso comercial/alto tráfego, usar serviço de tiles e de pontos de interesse apropriado à carga.
- [ ] Publicar política de privacidade e contato do operador, explicando endereços e consultas externas, rascunhos temporários de rota, histórico privado salvo voluntariamente, GPS, preços comunitários e retenção de backups. Revisão da legislação aplicável.
- [ ] Definir moderação da comunidade, denúncia de preços incorretos, spam e processo para avaliar reports. Preços comunitários não são preços oficiais verificados; OSM/Overpass não retorna preços.
- [ ] Verificar acessibilidade, GPS em celular real, performance sob carga e recuperação de falhas; auditar segurança antes do lançamento.
- [ ] Configurar e testar entrega Resend/Twilio, contatos confirmados, limites de gastos e prevenção de abuso; avaliar MFA de login e recuperação assistida. Consulte RECUPERACAO-DE-SENHA.md.
