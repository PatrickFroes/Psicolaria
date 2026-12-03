# Psicolaria — Plataforma de Psicologia + Aftercare Contínuo

Monorepo TypeScript completo (**Web + Android + API NestJS + PostgreSQL**) estruturado com **Security-by-Design**, **LGPD (Dados Sensíveis)** e conformidade **CFP** para apresentação na **Hotmilk** e evolução em larga escala.

---

## Arquitetura do Monorepo

- `packages/shared` (`@psicolaria/shared`): Enums, schemas `Zod` estritos (`.strict()`), catálogo de especialidades, **Tradutor de Abordagens** e definições de **Fichas Interativas (TCC / Gatilhos / Roda da Vida)**.
- `apps/api` (`@psicolaria/api`): **NestJS 11 + Prisma 6 + PostgreSQL 16 + Socket.IO + Google Calendar/Meet API**:
  - **Segurança:** *Deny-by-Default* (`JwtAuthGuard`), RBAC + ABAC (vínculo `CareRelationship`), `Argon2id`, rotação de Refresh Token com detecção de reuso (revoga família inteira), criptografia em nível de aplicação **`AES-256-GCM`** (notas clínicas, chat, anamnese, fichas, CPF e tokens Google), *Rate Limiting*, `Helmet`, `AuditLog` sem PII e retenção legal CFP (5 anos).
  - **Integrações:** Cadastro tradicional (`nome`, `e-mail`, `data de nascimento`, `senha`) + **Google OAuth 2.0 com PKCE** + **Google Agenda** (unidirecional para paciente / bidirecional com `FreeBusy` para psicólogo) + **Google Meet** automático + fallback **`.ics`** + **Modelo Fiscal Automático** (Recibo PDF + Espelho Receita Saúde PF + pronto para NFS-e PJ).
- `apps/web` (`@psicolaria/web`): **Next.js 15 + Tailwind CSS 4** (Landing + Tradutor de Abordagens + Busca de Psicólogos CRP + Agendamento + Painel Paciente + Painel Psicólogo + Painel Admin CRP/Auditoria).
- `apps/mobile` (`@psicolaria/mobile`): **React Native + Expo (Android)** com `expo-secure-store` (Android Keystore), bloqueio opcional por **Biometria**, **Kit de Acalmar (Respiração 4-7-8 + CVV 188)**, Aftercare, Sessões + Google Meet e Chat criptografado.

---

## Como Rodar Localmente

### 1. Subir Banco de Dados (Docker)
```bash
npm run db:up
```
*(PostgreSQL na porta `5435` e Redis na porta `6385` para não conflitar com outros containers locais.)*

### 2. Popular Dados Realistas de Demonstração (Seed)
```bash
npm --workspace=@psicolaria/api run prisma:push
npm run db:seed
```

### 3. Rodar Testes Automatizados de Segurança & Isolamento (E2E)
```bash
npm run test:e2e
```

### 4. Iniciar a API (porta 3333) e a Web (porta 3000)
Em terminais separados:
```bash
npm run dev:api
npm run dev:web
```
Acesse a Web em: `http://localhost:3000`

### 5. Rodar o App Android (Expo Go ou APK)
```bash
npm --workspace=@psicolaria/mobile run start
```
- Escaneie o QR Code no aplicativo **Expo Go** no seu celular Android (crie `apps/mobile/.env` com `EXPO_PUBLIC_API_URL=http://<IP_DA_SUA_REDE>:3333/api/v1`).
- Para gerar um `.apk` instalável na nuvem: `cd apps/mobile && npx eas build -p android --profile preview`.

---

## Contas de Demonstração (Hotmilk)

| Perfil | E-mail | Senha | Destaque para o Pitch |
| :--- | :--- | :--- | :--- |
| **Paciente** | `mariana@paciente.com` | `Paciente@123` | Aftercare com Ficha TCC, Diário de Humor, Chat, Google Meet, Contrato e Recibo PDF |
| **Psicóloga** | `ana.mendes@psicolaria.com.br` | `Psicologo@123` | Estúdio de Aftercare, Templates, Notas Privadas AES-256, Código Convite `PSI-DRAANA`, Recibos |
| **Admin** | `admin@psicolaria.com.br` | `Admin@1234` | Aprovar CRP pendente da Dra. Fernanda ao vivo + Trilha de Auditoria LGPD |

---

## Como Ativar o Google OAuth + Google Agenda + Google Meet (5 minutos, gratuito)

1. Acesse [console.cloud.google.com](https://console.cloud.google.com) e crie um projeto `Psicolaria`.
2. Em **APIs e Serviços → Biblioteca**, ative a **Google Calendar API**.
3. Em **Tela de permissão OAuth (OAuth Consent Screen)**:
   - Tipo: **Externo**, status: **Teste (Testing)** (gratuito, até 100 usuários de teste, sem espera de revisão).
   - Em **Usuários de teste**, adicione os e-mails Gmail que você usará na demonstração.
4. Em **Credenciais → Criar Credenciais → ID do cliente OAuth (Aplicativo da Web)**, cadastre as URIs de redirecionamento autorizadas:
   - `http://localhost:3333/api/v1/auth/google/callback`
   - `http://localhost:3333/api/v1/integrations/google-calendar/callback`
5. Copie o **Client ID** e o **Client Secret** para `apps/api/.env` (`GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`) e reinicie `npm run dev:api`.
