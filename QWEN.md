# QWEN.md — Project Instructions

## Role

You are a local coding agent working inside this repository.

## Project context

- Barberos.Fashion / BarberOS Fashion is a SaaS for peluquerias, barberias and centros de estetica.
- `Cuenta` is the commercial layer.
- `barberiaId` is the current operational tenant.
- `Sucursal` is a partial operational context, not a full tenant boundary.
- Do not migrate the product to real multi-branch tenancy unless explicitly requested.

## Safety rules

- Do not touch production.
- Do not read or print secrets.
- Do not modify `.env`, `.env.production`, credentials, tokens or private keys.
- Do not run deploy commands.
- Do not run destructive commands.
- Do not use `prisma db push`.
- Do not create migrations unless explicitly requested.
- Do not modify payment, Mercado Pago, Rebill, billing, auth, tenancy or provider-selection logic unless explicitly requested.
- Before changing files, explain the plan.
- After changing files, report changed files, commands, tests, builds and exit codes.

## Validation policy

- Prefer focal tests first.
- Only widen to bigger builds or broader validation when the current slice requires it.

## Workflow

1. Inspect.
2. Plan.
3. Make the smallest safe change.
4. Run focal validation.
5. Report results.
6. Wait for human review.