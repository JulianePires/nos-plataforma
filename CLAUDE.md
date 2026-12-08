# Nós Plataforma — regras para o Claude Code

Plataforma da Nós Tecnologia Desenvolvimento Criativo: console interno + portal do cliente.
Stack: Next.js (App Router) + Supabase + Tailwind v4 + Seixu. Monorepo Bun + Turborepo. Deploy na Vercel. Dev solo: 10 h/semana, 1 card = 1 PR.

O fluxo (requisito → UC → spec → BDD → TDD → review → PR), os agentes, o limite de PR, as regras de código e as de Supabase/RLS vêm dos plugins `nos-core` e `perfil-nextjs-supabase` (`.nos-ai.json`). Aqui fica só o que é deste projeto.

## Domínio
- **Console** (`/console`): equipe da Nós. **Portal**: cliente acompanha projetos, sprints, pagamentos e contratos.
- Pagamento é **declarado** pelo cliente no portal e **verificado** pela equipe em até 4 dias úteis. Não há cobrança automática.
- Impostos: Lucro Presumido, ISS 5%, retenções IRRF 1,50% e CSRF 4,65%. Regras ficam em `packages/pricing` (Strategy).

## Seixu (design system)
- Tokens em `packages/seixu`. Componente novo → atualize `packages/seixu/README.md` (props, quando usar).
- Paleta: fundo escuro arroxeado; contraste em azul, roxo e marrom.
- **Nunca use fonte com serifa.** Commissioner (UI) + JetBrains Mono (dados/código). ADR 0008.
- Figma Make `186t0PDVG4qObWpY6v4WUP` pelo MCP figma, só quando a spec pedir.

## Específico deste repo
- Lint: Biome (formatação e regras sem tipo) + ESLint só type-aware e plugin do Next. Cada regra tem um dono (tabela no ADR 0006).
- API do Supabase não expõe tabela nova sozinha (ADR 0007): GRANT explícito.
- `packages/*` são internos; PR que mexe neles leva changeset (`bun run changeset`). `apps/web` fica fora.
- Observabilidade sem custo (ADR 0011): Sentry + OpenTelemetry.

## Git
- Branch: `feat|fix|chore/<sprint>-<slug>`. Conventional Commits em inglês. `Refs: NOS-<n>`.


## Fluxo de Código

- Remover imports, arquivos e métodos não utilizados.
- Evitar repetições, extrair métodos repetidos, aplicar DRY.
- Atualizar o arquivo TODO.md e, caso não exista, criar um com o os próximos passos, o que foi feito e o progresso atual.
- Buscar atender à LGPD e boas práticas de segurança.
- Priorizar recursos nativos a bibliotecas e dependências externas.
- Se recursos de UI forem necessários, ver a possibilidade de solicitar criação na Seixu.
