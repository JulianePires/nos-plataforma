# Backlog fora da sprint atual

Itens levantados nas sprints que pertencem a sprints futuras. Cada um tem origem e destino; nada fica solto. Ao planejar a sprint de destino, o item vira requisito de um card ou é descartado aqui com o motivo.

| Item | Origem | Destino | Onde entra |
| --- | --- | --- | --- |
| Rever Vercel Authentication para abrir produção ao público, com domínio próprio | NOS-1 parte 2 (ADR 0004) | S6 | Card de domínio e plano Pro |
| Playwright no CI | NOS-4 | S6 | Card de E2E |
| Voltar a um TypeScript só quando o typescript-eslint suportar o tsgo | ADR 0005 | S2 (planejamento) | Checado em 11/11/2026: o typescript-eslint ainda exige `typescript <6.1`. Alternativa a avaliar: oxlint com `oxlint-tsgolint`, que roda sobre o TS 7.0.2 e cobre 59 das 61 regras type-aware. Checar de novo no planejamento da S2 |
| Medir contraste AA do tema claro (texto branco sobre `#2f5fd6`, badges) quando os valores finais forem definidos | Review do NOS-6 | S? (PDF) | Card do PDF; estender `packages/seixu/src/tokens.test.ts` ao tema claro |
| SMTP próprio no Supabase (Resend, Brevo ou similar): o SMTP padrão só entrega para o time do projeto e tem limite de 2 e-mails por hora | Planejamento da S1 | S2 | Antes do card de convite de cliente; ligar no `nos-prod` e citar no ADR 0010 |
| Equipe lendo perfis de clientes (função `is_staff()` ou equivalente para RLS) | NOS-14 | S2 | Card de `project_members` |
| Login com Google para a equipe | NOS-18 | S2 | Spec `docs/specs/S1/07-google-login.md`; movido da S1 para abrir espaço para o NOS-19 e o NOS-20 |
| Aviso de limite de envio no login sem revelar quem é usuário (hoje todo erro do `signInWithOtp` vira a mensagem neutra, porque o limite de frequência por usuário só atinge e-mails cadastrados) | NOS-15 | S2 | Junto do SMTP próprio; avaliar captcha ou limite por IP no app |
| CI roda `bun run lint` antes do `next typegen`, então os helpers globais gerados (`PageProps`, `LayoutProps`, `RouteContext`) viram tipo de erro no ESLint type-aware; hoje as páginas tipam as props à mão | NOS-15 | S1 | Rodar `next typegen` antes do lint no workflow `ci` ou no script `lint` do `apps/web` |
| Refazer a checagem de acesso dentro das queries e Server Actions do console e do portal: o layout não roda de novo em navegação client-side dentro do grupo nem em Server Action, então sessão expirada ou papel alterado só são vistos no próximo hard navigation (a RLS continua valendo) | NOS-16 | S2 | Primeiro card com dados no console ou no portal |
| Usuário autenticado sem linha em `profiles` (ou com erro de leitura) é tratado como deslogado e fica preso em `/login` sem explicação; logar o caso e mostrar uma mensagem | NOS-16 | S2 | Junto da observabilidade ou do card de convite |
| Landing da Nós em `/` (serviços, processo, cases, contato que vira solicitação) com entrada para cliente e equipe; substitui a raiz provisória do NOS-16 | Pedido da Ju (12/11) | S6 | Card no Notion; textos e fotos são um card de negócio na S5 |
| Sentry e Grafana Cloud como operadores na política de privacidade | ADR 0011 | S6 | Card de termos de uso e LGPD |
| Portal lista projetos em execução e executados; `project_links.kind` (production, domain, infra, repository, documentation, design, staging) e `internal` para painéis sensíveis | Pedido da Ju (12/11) | S3 | Cards de links e de visão geral do portal |
| Tabela `sprints` por projeto, `backlog_items.sprint_id` e visão das sprints no portal | Pedido da Ju (12/11) | S4 | Card de backlog |
| Descontos no motor de preço (cupom e crédito de fidelidade) com teto e piso de margem | Pedido da Ju (12/11) | S8 | Card do `packages/pricing` |
| Onda 2B · contrato e aditivos com aceite eletrônico, carrinho e declaração de pagamento verificada pela equipe (S13–S14), fidelidade (desconto só em manutenção e adicional), solicitações. O pagamento automático de parcelas pela InfinitePay saiu do escopo; as parcelas continuam, pagas pelo carrinho e verificadas pela equipe (decisão de 12/11) | Pedido da Ju (12/11) | S12–S16 | Ver o documento de arquitetura, seção "Portal financeiro, contrato e fidelidade" |
| Integração automática InfinitePay (webhook + `payment_check`) como pré-verificação | Decisão da Ju (12/11) | Onda 4, se o volume justificar | Card no Notion; gatilho: mais de 15 pagamentos por cartão por mês |
| Preparar o e2e para o agente `qa` do nos-core: `@playwright/test` + `@axe-core/playwright` em `apps/web`, `playwright.config.ts` com `webServer`, script `test:e2e` (raiz e `apps/web`). Hoje `comandos.e2e` aponta para um script que não existe | Migração para o nos-ai-kit (02/12) | S2 | Card de chore `chore/s2-e2e`, junto com "Playwright no CI"; roteiro em `nos-ai-kit/exemplos/nos-plataforma/MIGRACAO.md`, seção 4 |
| Página de padrões de repositório exibe o nos-ai-kit: fluxo, agentes (analista, tester, qa, revisor), perfis de stack e como aplicar num repo | Pedido da Ju (01/12) | A definir | `/nos-core:discovery` primeiro: ainda não há REQ para a área de padrões |
| Erros do navegador em preview não chegam ao Sentry: a Vercel Authentication responde 302 no `/monitoring`, porque o SDK envia sem cookie. Avaliar uma exceção de proteção para `/monitoring` ou o envio direto ao Sentry só em preview | Prova do NOS-19 (08/12) | A definir | ADR 0011, seção Consequências |
