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
- [ ] NOS-20 · Métricas OpenTelemetry no Grafana Cloud (`feat/s1-otel-metrics`, PR #43 com 20/20 arquivos, CI verde, comentários do Sourcery resolvidos)
  - [x] `metrics.ts` com os 4 instrumentos, env obrigatório em produção, integração na action, na rota de confirmação e nos layouts
  - [x] Revisão: provider em `globalThis` (o build duplica o módulo), `result: error` no magic link, https obrigatório em produção
  - [x] Diagnóstico nos logs da Vercel: `[metrics] enabled|disabled` e `[metrics] OTLP export failed: <motivo>`
  - [ ] **Você:** corrigir `OTEL_EXPORTER_OTLP_HEADERS` (e o endpoint, se a região não bater) na Vercel, em Preview e Production. O preview de 08/12 responde `OTLP export failed: Unauthorized`. Valor certo: Grafana Cloud → stack → OpenTelemetry → Configure → gerar token com `metrics:write` → `Authorization=Basic <base64 de "instanceID:token">`, sem aspas
  - [ ] Redeploy do preview do #43, disparar os eventos e conferir os logs (`get_runtime_logs`, retenção de 1 h no Hobby)
  - [ ] Corrigir registro duplicado: `[metrics] enabled` aparece 2x na mesma requisição; o `registerMetrics` deve sair cedo se o provider já existe em `globalThis` (TDD). Só mexe em `metrics.ts` e `metrics.test.ts`, que já estão no PR
  - [ ] Prova no Grafana (Explore, Prometheus, `job="nos-plataforma"`): os 4 instrumentos, função curta em até 2 min, `count({__name__=~"nos_.*"})` abaixo de 100
  - [ ] Dashboard "Nós · Produto" e alerta no Grafana (card manual)
  - [ ] Merge do #43 (squash) e apagar a branch, quando pedido

## Próximos passos
- [ ] Fechamento da S1: conferir o alerta de erro novo do Sentry no e-mail
- [ ] S2: login com Google (NOS-18), e2e com Playwright para o agente `qa`, SMTP próprio antes do primeiro convite
- [ ] Usuário no escopo do Sentry no navegador (sugestão da revisão do #42, fora do NOS-19)
- [ ] Monitoramento de IA no Sentry junto com a primeira feature de IA (backlog)
