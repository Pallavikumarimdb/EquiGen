# Database Migrations, Backup & Disaster Recovery Guide

EquiGen runs on **PostgreSQL** (Neon in cloud/production, PostgreSQL 16+ in CI/local) via **Prisma 7** (`prisma.config.ts` + `@prisma/adapter-pg`).

---

## 1. Connection Strings (`DATABASE_URL` vs `DIRECT_URL`)

| Variable | Purpose | Recommended Endpoint |
| --- | --- | --- |
| `DATABASE_URL` | Runtime Next.js API & SSR connection pool (`src/lib/db.ts`) | Pooled endpoint (`-pooler` on Neon / PgBouncer) |
| `DIRECT_URL` | Prisma CLI migrations (`migrate deploy`, `migrate status`) & logical backups/restores | Unpooled direct PostgreSQL endpoint |

> **Automatic Neon Pooler Handling**: If `DIRECT_URL` is omitted, both `prisma.config.ts` and `src/lib/db/backupRestore.ts` automatically strip `-pooler.` and `channel_binding` from a Neon URL so advisory locks and DDL never stall.

---

## 2. Production Prisma Migrations

Never run `prisma db push` against production. All schema changes must be tracked in `prisma/migrations/`.

### Check Migration Status
```bash
pnpm db:migrate:status
```

### Create a New Migration (Development)
```bash
pnpm db:migrate:dev --name describe_your_change
```

### Apply Migrations (Production / CI)
```bash
pnpm db:migrate:deploy
```

### Baseline Recovery (Already-Pushed Existing Database)
If an environment was previously initialized with `prisma db push` and `_prisma_migrations` is empty, mark the baseline migration as applied without re-executing `CREATE TABLE`:
```bash
pnpm exec prisma migrate resolve --applied 20261112000000_production_baseline
pnpm db:migrate:status
```

---

## 3. Encrypted Logical Backups (`pnpm db:backup`)

EquiGen includes a zero-binary-dependency backup engine (`src/lib/db/backupRestore.ts`) that:
- Reads inside a `REPEATABLE READ READ ONLY` snapshot transaction.
- Exports tables in **foreign-key topological order** (parents before children).
- Captures applied `_prisma_migrations` and PostgreSQL serial sequence positions (`last_value`).
- Computes per-table and bundle-level **SHA-256** checksums + a sidecar `.manifest.json`.
- Supports **AES-256-GCM authenticated encryption** (`BACKUP_ENCRYPTION_KEY` or `ENCRYPTION_KEY`).
- Automatically prunes old snapshots via `--keep <N>` (default: `14`).

### Full Database Backup (Encrypted)
```bash
pnpm db:backup -- --encrypt --keep 14
```

### Tenant-Scoped Backup (Single Organization Export)
```bash
pnpm db:backup -- --org-id <ORG_ID> --encrypt
```

### Verify Backup Integrity Offline (No DB Mutation)
```bash
pnpm db:verify-backup backups/<filename>.equigen-backup.enc
```

---

## 4. Transactional Restore & Disaster Recovery (`pnpm db:restore`)

Every restore validates the AES-256-GCM auth tag (if encrypted), sidecar `.manifest.json` digest, per-table SHA-256 checksums, and overall bundle checksum **before** touching the database. All writes run inside a single `BEGIN ... COMMIT` transaction with automatic `ROLLBACK` on failure.

### Step 1: Always Dry-Run First
```bash
pnpm db:restore -- --file backups/<filename>.equigen-backup.enc --dry-run
```

### Step 2A: Non-Destructive Recovery (`--mode upsert`)
Restores missing rows (`ON CONFLICT DO NOTHING`) and re-syncs sequences without wiping existing data. Ideal for recovering deleted tenant records:
```bash
pnpm db:restore -- --file backups/<filename>.equigen-backup.enc --mode upsert
```

### Step 2B: Full Disaster Recovery (`--mode replace`)
Truncates target tables in reverse-FK order (`RESTART IDENTITY CASCADE`) and reloads the full verified snapshot. Requires `--confirm` and **cannot** be combined with `--org-id`:
```bash
pnpm db:restore -- --file backups/<filename>.equigen-backup.enc --mode replace --confirm
```

> **Neon Point-in-Time Recovery (PITR)**: In addition to EquiGen's portable application-level backups, configure Neon's continuous WAL history retention for instant branch-based PITR at the storage layer.

---

## 5. Verification Tests

- **Unit & Integrity Suite**: `pnpm vitest run tests/unit/db/backup-restore-and-migrations.test.ts`
- **Live PostgreSQL E2E Backup/Restore Suite**: `pnpm exec playwright test tests/e2e/db-backup-restore.spec.ts`

