# TODO

Progresso e próximos passos da plataforma. Atualizado a cada card (regra do `CLAUDE.md`).

## Progresso atual
- **Sprint S1 · Acesso e observabilidade:** 7 de 8 cards entregues; NOS-20 em andamento.

## Feito (S1)
- [x] NOS-12 · pgTAP no CI
- [x] NOS-13 · Sessão com publishable key e proxy (#34)
- [x] NOS-14 · `profiles`, papéis e seed (#35)
- [x] NOS-15 · Login por magic link e logout (#36)
- [x] NOS-16 · Acesso por área (#38)
- [x] NOS-17 · Layout base do console e do portal (#39)
- [x] NOS-19 · Sentry: erros, traces e logs (#42), com erro de produção confirmado no Sentry
- [x] Adoção dos plugins `nos-core` e `perfil-nextjs-supabase` (#40)

## Em andamento
- [ ] NOS-20 · Métricas OpenTelemetry no Grafana Cloud (`feat/s1-otel-metrics`)
  - [x] `metrics.ts` com os 4 instrumentos, env obrigatório em produção, integração na action, na rota de confirmação e nos layouts
  - [ ] Prova no preview: os 4 instrumentos chegam ao Grafana, inclusive em função curta
  - [ ] Dashboard "Nós · Produto" e alerta no Grafana (card manual)
  - [ ] Cardinalidade abaixo de 100 séries

## Próximos passos
- [ ] Fechamento da S1: conferir o alerta de erro novo do Sentry no e-mail
- [ ] S2: login com Google (NOS-18), e2e com Playwright para o agente `qa`, SMTP próprio antes do primeiro convite
- [ ] Usuário no escopo do Sentry no navegador (sugestão da revisão do #42, fora do NOS-19)
- [ ] Monitoramento de IA no Sentry junto com a primeira feature de IA (backlog)
