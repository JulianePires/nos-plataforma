# 0011 · Observabilidade sem custo

**Status:** Aceita · **Data:** 2026-11-12

## Contexto
O app vai para produção sem nenhuma visão de erros, traces ou métricas. Dev solo, sem orçamento: a solução não pode cobrar nem exigir cartão. Dados pessoais de clientes não podem sair do app (LGPD).

## Decisão
- A instrumentação do código usa a API do OpenTelemetry (`@opentelemetry/api`) para spans e métricas próprias, o que mantém o código livre de fornecedor.
- O Sentry (plano Developer, gratuito) recebe erros, traces e logs. O SDK do Sentry para Next.js já roda sobre OpenTelemetry e captura os spans criados pela API.
- O Grafana Cloud (plano Free) recebe as métricas via OTLP e guarda dashboards e alertas (NOS-20).
- **Sem custo:** nenhuma das duas contas tem cartão cadastrado. Quando a cota acaba, os dados novos são descartados até o próximo mês, sem cobrança. Amostragem de traces em 10% em produção (100% em preview).
- **Cotas de referência (nov/2026):**
  - Sentry Developer: 1 usuário, 5 mil erros, 5 milhões de spans, 5 GB de logs, 50 replays, 1 monitor de uptime, 1 cron e 30 dias de histórico.
  - Grafana Cloud Free: 10 mil séries de métricas, 50 GB de logs, 50 GB de traces, 14 dias de retenção e 3 usuários.
- **Privacidade:** sem PII. Sentry e Grafana entram como operadores na política de privacidade.

## Alternativas descartadas
- Vercel Drains: só no plano Pro.
- Datadog e New Relic: cota gratuita curta ou cobrança por host.
- Grafana para tudo: perde o agrupamento de erros, os source maps e o replay do Sentry.

## Consequências
- **Sem DSN, o Sentry não inicializa:** o dev local e o CI sobem sem Sentry. O `NEXT_PUBLIC_SENTRY_DSN` é obrigatório só quando `VERCEL_ENV=production`, e a validação do env falha citando a variável.
- **Envio pelo túnel (só produção):** em produção, os eventos do navegador vão por `tunnelRoute: "/monitoring"`, na mesma origem, para não serem bloqueados por adblock. O `matcher` do `proxy.ts` exclui `/monitoring`.
- **Release e source maps:** a release é detectada pelo plugin do Sentry a partir do commit da Vercel. Os source maps só sobem no build da Vercel (com `SENTRY_AUTH_TOKEN`) e são apagados do bundle público depois do upload.
- **Usuário só pelo id:** o usuário entra no escopo só pelo `id` do Supabase (`sendDefaultPii: false`). O `beforeSend` mantém só o `id`, descarta os headers `Cookie` e `Authorization` e remove `token_hash` (magic link), `code` (OAuth), `access_token` e `refresh_token` de URLs (query e fragmento), referer, breadcrumbs, mensagens e exceções; nos logs, mascara os mesmos nomes em texto, JSON e atributos. As URLs que o próprio SDK coleta (como o `request_path` do `captureRequestError`) passam por `dataCollection.urlQueryParams` com os mesmos parâmetros na lista de bloqueio.
- **IP no Sentry:** mesmo com o SDK pedindo `infer_ip: "never"`, o evento do navegador chegou com o IP do cliente (prova do NOS-19). Por isso o projeto no Sentry fica com "Prevent Storing of IP Addresses" ligado (Settings → Security & Privacy). Essa é uma configuração fora do repositório e precisa ser conferida em cada projeto novo.
- **Preview sem túnel:** o SDK envia pelo túnel sem cookie (`credentials: "omit"`). Com a Vercel Authentication ligada, o `/monitoring` responde 302 para o SSO da Vercel e o navegador bloqueia por CORS. Por isso o túnel só é ligado quando `VERCEL_ENV=production`; em preview o envio vai direto ao Sentry, e um adblock no navegador de quem testa pode bloqueá-lo.
- **Replay:** só quando há erro, com todo texto e input mascarados.
- **Logs:** `console.warn` e `console.error` do servidor viram logs no Sentry.
- **Métricas em serverless (NOS-20):** cada instância da função soma os próprios contadores, então as métricas são acumuladas (padrão do OTel) com um `service.instance.id` aleatório por processo, para o Grafana não misturar séries de instâncias diferentes. Cada cold start abre novas séries; para caber no plano gratuito, o histograma `nos.server_action.duration` tem só 6 faixas (50, 100, 250, 500, 1000 e 2500 ms). O `MeterProvider` não é registrado na API global: o Sentry usa outra cópia do `@opentelemetry/api`, e a API recusa registro de versões diferentes. Depois de cada requisição instrumentada, `after(forceFlush)` envia os pontos antes de a instância congelar. O build empacota o `metrics.ts` duas vezes (instrumentation e app), cada cópia com estado próprio; por isso o provider fica em `globalThis` (`Symbol.for("nos.metrics")`), compartilhado pelas duas.
- **Cota esgotada:** perde dados do resto do mês. Aceitável no volume atual; reavaliar se a cota acabar com frequência.

## Fonte
- https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/
- https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/build/
- https://sentry.io/pricing/
- https://grafana.com/pricing/
