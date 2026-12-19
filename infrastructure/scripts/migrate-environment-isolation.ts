/**
 * Phase 2 Environment Isolation Migration Script
 *
 * Safely classifies legacy records without an `environment` field into:
 *   - PRODUCTION (when verifiable production provenance exists, e.g. OAUTH_GMAIL_SYNC / ANDROID_COMPANION_DEVICE)
 *   - SANDBOX (when SANDBOX_SIMULATION provenance exists)
 *   - LEGACY_UNCLASSIFIED (when historical origin is ambiguous — NEVER silently promoted to PRODUCTION)
 *
 * Also performs safe, zero-downtime index transitions (creating new compound indexes
 * before dropping legacy non-environment unique indexes).
 *
 * Usage:
 *   Dry run (default):
 *     npx tsx infrastructure/scripts/migrate-environment-isolation.ts
 *   Execute migration (after taking Atlas backup):
 *     npx tsx infrastructure/scripts/migrate-environment-isolation.ts --execute --confirm=CONFIRM_ENV_MIGRATION
 */

import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

export interface MigrationCollectionReport {
  collection: string;
  totalScanned: number;
  alreadyClassified: number;
  classifiedProduction: number;
  classifiedSandbox: number;
  classifiedLegacyAmbiguous: number;
  modifiedCount: number;
}

export interface MigrationReport {
  dryRun: boolean;
  executedAt: string;
  collections: MigrationCollectionReport[];
  indexesCreated: string[];
  indexesDropped: string[];
  plannedIndexOperations: string[];
  warnings: string[];
}

export interface IndexDefinitionSpec {
  name: string;
  key: Record<string, number>;
  unique?: boolean;
  sparse?: boolean;
  partialFilterExpression?: Record<string, any> | null;
}

export interface ActualIndexDoc {
  name: string;
  key: Record<string, any>;
  unique?: boolean;
  sparse?: boolean;
  partialFilterExpression?: Record<string, any> | null;
}

function stableIndexValue(value: any): string {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return `[${value.map(stableIndexValue).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableIndexValue(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Strictly validates that an actual MongoDB index matches the expected definition:
 * name, key fields, key order, unique flag, sparse flag, and partialFilterExpression.
 */
export function verifyIndexDefinition(
  actual: ActualIndexDoc | undefined,
  expected: IndexDefinitionSpec
): { valid: boolean; mismatches: string[] } {
  const mismatches: string[] = [];
  if (!actual) {
    return { valid: false, mismatches: [`index '${expected.name}' is missing`] };
  }
  if (actual.name !== expected.name) {
    mismatches.push(`name mismatch (expected '${expected.name}', got '${actual.name}')`);
  }

  // Key fields AND exact key order must match
  const expectedKeyEntries = Object.entries(expected.key);
  const actualKeyEntries = Object.entries(actual.key || {});
  if (JSON.stringify(actualKeyEntries) !== JSON.stringify(expectedKeyEntries)) {
    mismatches.push(
      `key/order mismatch (expected ${JSON.stringify(expectedKeyEntries)}, got ${JSON.stringify(actualKeyEntries)})`
    );
  }

  const expectedUnique = Boolean(expected.unique);
  const actualUnique = Boolean(actual.unique);
  if (actualUnique !== expectedUnique) {
    mismatches.push(`unique mismatch (expected ${expectedUnique}, got ${actualUnique})`);
  }

  const expectedSparse = Boolean(expected.sparse);
  const actualSparse = Boolean(actual.sparse);
  if (actualSparse !== expectedSparse) {
    mismatches.push(`sparse mismatch (expected ${expectedSparse}, got ${actualSparse})`);
  }

  const expectedPfe = expected.partialFilterExpression ? stableIndexValue(expected.partialFilterExpression) : 'null';
  const actualPfe = actual.partialFilterExpression ? stableIndexValue(actual.partialFilterExpression) : 'null';
  if (actualPfe !== expectedPfe) {
    mismatches.push(`partialFilterExpression mismatch (expected ${expectedPfe}, got ${actualPfe})`);
  }

  return { valid: mismatches.length === 0, mismatches };
}

export interface MigrationDbLike {
  collection(name: string): {
    find(query: Record<string, any>): { toArray(): Promise<any[]> };
    updateMany(filter: Record<string, any>, update: Record<string, any>): Promise<{ modifiedCount?: number }>;
    indexes?(): Promise<ActualIndexDoc[]>;
    createIndex?(keys: Record<string, number>, options?: Record<string, any>): Promise<string>;
    dropIndex?(name: string): Promise<any>;
  };
}

const TRUSTED_PRODUCTION_PROVENANCE = new Set([
  'OAUTH_GMAIL_SYNC',
  'OAUTH_OUTLOOK_SYNC',
  'ANDROID_COMPANION_DEVICE'
]);

const UNCLASSIFIED_FILTER = {
  $or: [{ environment: { $exists: false } }, { environment: null }, { environment: '' }]
};

const ENVIRONMENT_SCOPED_COLLECTIONS = [
  'payment_requests',
  'payment_links',
  'payment_evidences',
  'evidence_ingestion_attempts',
  'payment_evidence_associations',
  'webhook_endpoints',
  'webhook_events',
  'webhook_deliveries',
  'reconciliation_cases',
  'background_jobs',
  'outbox_events'
];

export async function runEnvironmentMigration(
  db: MigrationDbLike,
  options: { execute?: boolean; confirmToken?: string } = {}
): Promise<MigrationReport> {
  const dryRun = !options.execute;
  if (!dryRun && options.confirmToken !== 'CONFIRM_ENV_MIGRATION') {
    throw new Error(
      'Execution aborted: --confirm=CONFIRM_ENV_MIGRATION is required alongside --execute.'
    );
  }

  const reports: MigrationCollectionReport[] = [];
  const indexesCreated: string[] = [];
  const indexesDropped: string[] = [];
  const plannedIndexOperations: string[] = [];
  const warnings: string[] = [];

  for (const colName of ENVIRONMENT_SCOPED_COLLECTIONS) {
    const col = db.collection(colName);
    const docs = await col.find({}).toArray();

    let alreadyClassified = 0;
    let classifiedProduction = 0;
    let classifiedSandbox = 0;
    let classifiedLegacyAmbiguous = 0;

    for (const doc of docs) {
      if (doc.environment === 'SANDBOX' || doc.environment === 'PRODUCTION' || doc.environment === 'LEGACY_UNCLASSIFIED') {
        alreadyClassified++;
        continue;
      }

      if (colName === 'payment_evidences') {
        if (TRUSTED_PRODUCTION_PROVENANCE.has(doc.provenance)) {
          classifiedProduction++;
        } else if (doc.provenance === 'SANDBOX_SIMULATION') {
          classifiedSandbox++;
        } else {
          classifiedLegacyAmbiguous++;
        }
      } else {
        // Without explicit environment metadata, historical records cannot be assumed to be strictly PRODUCTION or SANDBOX
        classifiedLegacyAmbiguous++;
      }
    }

    let modifiedCount = 0;
    if (!dryRun) {
      if (colName === 'payment_evidences') {
        const prodRes = await col.updateMany(
          {
            ...UNCLASSIFIED_FILTER,
            provenance: { $in: Array.from(TRUSTED_PRODUCTION_PROVENANCE) }
          },
          { $set: { environment: 'PRODUCTION' } }
        );
        const sbxRes = await col.updateMany(
          { ...UNCLASSIFIED_FILTER, provenance: 'SANDBOX_SIMULATION' },
          { $set: { environment: 'SANDBOX' } }
        );
        const legRes = await col.updateMany(UNCLASSIFIED_FILTER, {
          $set: { environment: 'LEGACY_UNCLASSIFIED' }
        });
        modifiedCount =
          (prodRes.modifiedCount || 0) +
          (sbxRes.modifiedCount || 0) +
          (legRes.modifiedCount || 0);
      } else {
        const legRes = await col.updateMany(UNCLASSIFIED_FILTER, {
          $set: { environment: 'LEGACY_UNCLASSIFIED' }
        });
        modifiedCount = legRes.modifiedCount || 0;
      }
    }

    reports.push({
      collection: colName,
      totalScanned: docs.length,
      alreadyClassified,
      classifiedProduction,
      classifiedSandbox,
      classifiedLegacyAmbiguous,
      modifiedCount
    });
  }

  // Safe index transition: create new compound indexes BEFORE dropping legacy unique indexes
  const indexTransitions: Array<{
    collection: string;
    newKey: Record<string, number>;
    newOptions: Record<string, any>;
    legacyIndexName: string | null;
  }> = [
    {
      collection: 'payment_requests',
      newKey: { merchantId: 1, environment: 1, orderId: 1 },
      newOptions: { unique: true, name: 'merchantId_1_environment_1_orderId_1' },
      legacyIndexName: 'merchantId_1_orderId_1'
    },
    {
      collection: 'payment_requests',
      newKey: { merchantId: 1, environment: 1, idempotencyKey: 1 },
      newOptions: {
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: 'string' } },
        name: 'merchantId_1_environment_1_idempotencyKey_1'
      },
      legacyIndexName: 'merchantId_1_idempotencyKey_1'
    },
    {
      collection: 'payment_requests',
      newKey: { merchantId: 1, environment: 1, purpose: 1 },
      newOptions: {
        unique: true,
        partialFilterExpression: {
          purpose: 'LIVE_WORKFLOW_VERIFICATION',
          status: { $in: ['PENDING', 'PARTIAL_SUCCESS'] }
        },
        name: 'merchantId_1_environment_1_purpose_1'
      },
      legacyIndexName: null
    },
    {
      collection: 'payment_evidences',
      newKey: { merchantId: 1, environment: 1, deduplicationHash: 1 },
      newOptions: { unique: true, name: 'merchantId_1_environment_1_deduplicationHash_1' },
      legacyIndexName: 'merchantId_1_deduplicationHash_1'
    },
    {
      collection: 'payment_evidence_associations',
      newKey: { merchantId: 1, environment: 1, evidenceId: 1 },
      newOptions: { unique: true, name: 'merchantId_1_environment_1_evidenceId_1' },
      legacyIndexName: 'merchantId_1_evidenceId_1'
    }
  ];

  for (const step of indexTransitions) {
    const col = db.collection(step.collection);
    const existing = col.indexes ? await col.indexes() : [];
    const existingNew = existing.find((idx) => idx.name === step.newOptions.name);
    const hasNew = Boolean(existingNew);
    const hasLegacy = step.legacyIndexName ? existing.some((idx) => idx.name === step.legacyIndexName) : false;

    const expectedSpec: IndexDefinitionSpec = {
      name: step.newOptions.name,
      key: step.newKey,
      unique: Boolean(step.newOptions.unique),
      sparse: Boolean(step.newOptions.sparse),
      partialFilterExpression: step.newOptions.partialFilterExpression || null
    };

    if (existingNew) {
      const check = verifyIndexDefinition(existingNew, expectedSpec);
      if (!check.valid) {
        const msg = `Index definition mismatch on ${step.collection}.${step.newOptions.name}: ${check.mismatches.join('; ')}. Aborting index transition and preserving legacy index${step.legacyIndexName ? ` ${step.legacyIndexName}` : ''}.`;
        warnings.push(msg);
        if (!dryRun) {
          throw new Error(msg);
        }
        continue;
      }
    }

    if (!hasNew) {
      plannedIndexOperations.push(`CREATE ${step.collection}.${step.newOptions.name}`);
    }
    if (hasLegacy && step.legacyIndexName) {
      plannedIndexOperations.push(`DROP ${step.collection}.${step.legacyIndexName} (after verifying replacement)`);
    }

    if (!dryRun) {
      if (!hasNew && col.createIndex) {
        await col.createIndex(step.newKey, step.newOptions);
        indexesCreated.push(`${step.collection}.${step.newOptions.name}`);
      }
      if (col.indexes) {
        const afterCreate = await col.indexes();
        const actualReplacement = afterCreate.find((idx) => idx.name === step.newOptions.name);
        const verifyRes = verifyIndexDefinition(actualReplacement, expectedSpec);
        if (!verifyRes.valid) {
          const msg = `Replacement index verification failed on ${step.collection}.${step.newOptions.name}: ${verifyRes.mismatches.join('; ')}. Preserving legacy index${step.legacyIndexName ? ` ${step.legacyIndexName}` : ''}.`;
          warnings.push(msg);
          throw new Error(msg);
        }
        if (hasLegacy && step.legacyIndexName && col.dropIndex) {
          await col.dropIndex(step.legacyIndexName);
          indexesDropped.push(`${step.collection}.${step.legacyIndexName}`);
        }
      } else if (hasLegacy && step.legacyIndexName && col.dropIndex) {
        const msg = `Refused to drop ${step.collection}.${step.legacyIndexName} because col.indexes() is unavailable to verify replacement ${step.newOptions.name}.`;
        warnings.push(msg);
        throw new Error(msg);
      }
    }
  }

  return {
    dryRun,
    executedAt: new Date().toISOString(),
    collections: reports,
    indexesCreated,
    indexesDropped,
    plannedIndexOperations,
    warnings
  };
}

async function main() {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
  const args = process.argv.slice(2);
  const execute = args.includes('--execute');
  const confirmArg = args.find((a) => a.startsWith('--confirm='));
  const confirmToken = confirmArg ? confirmArg.split('=')[1] : undefined;

  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI is required');
  }

  // Redact credentials from logs
  console.log(`[Migration] Connecting to MongoDB (${execute ? 'EXECUTE' : 'DRY-RUN'} mode)...`);
  await mongoose.connect(mongoUri, { autoIndex: false });

  try {
    const db = mongoose.connection.db;
    if (!db) throw new Error('MongoDB connection db handle unavailable');
    const report = await runEnvironmentMigration(db as unknown as MigrationDbLike, {
      execute,
      confirmToken
    });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await mongoose.disconnect();
  }
}

const isCli = process.argv[1]?.includes('migrate-environment-isolation');
if (isCli) {
  main().catch((err) => {
    console.error('[Migration] Failed:', err.message);
    process.exit(1);
  });
}
