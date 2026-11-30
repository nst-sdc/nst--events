import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAdypuEmail, resolveAdypuBatchId } from '../../src/modules/auth/academic-parser';

test('Academic Parser Strictness', async (t) => {
  await t.test('parses valid e25 format', () => {
    const result = parseAdypuEmail('e25b070564@adypu.edu.in');
    assert.deepEqual(result, {
      prefix: 'e',
      admissionYear: 2025,
    });
  });

  await t.test('parses valid uppercase format (normalized)', () => {
    const result = parseAdypuEmail('E25B070564@ADYPU.EDU.IN');
    assert.deepEqual(result, {
      prefix: 'e',
      admissionYear: 2025,
    });
  });

  await t.test('parses valid format with different prefix', () => {
    const result = parseAdypuEmail('m24a123@adypu.edu.in');
    assert.deepEqual(result, {
      prefix: 'm',
      admissionYear: 2024,
    });
  });

  await t.test('rejects ambiguous missing prefix', () => {
    const result = parseAdypuEmail('25b070564@adypu.edu.in');
    assert.equal(result, null);
  });

  await t.test('rejects arbitrary generic prefix xyz', () => {
    const result = parseAdypuEmail('xyz25b070564@adypu.edu.in');
    assert.equal(result, null);
  });
});

test('resolveAdypuBatchId', async (t) => {
  await t.test('resolves e25/e26 emails by admissionYear', async () => {
    let capturedWhere: any;
    const tx = {
      academicBatch: {
        findMany: async ({ where }: any) => {
          capturedWhere = where;
          return [{ id: 'batch-2025' }];
        },
      },
    };
    const batchId = await resolveAdypuBatchId(tx, 'e25b070564@adypu.edu.in');
    assert.equal(batchId, 'batch-2025');
    assert.deepEqual(capturedWhere, { admissionYear: 2025 });
  });

  await t.test('falls back to 2024-2028 BTECH-AIML for @adypu.edu.in emails without cohort prefix', async () => {
    let capturedWhere: any;
    const tx = {
      academicBatch: {
        findMany: async ({ where }: any) => {
          capturedWhere = where;
          return [{ id: 'batch-2024-aiml' }];
        },
      },
    };
    const batchId = await resolveAdypuBatchId(tx, 'soham.dhande@adypu.edu.in');
    assert.equal(batchId, 'batch-2024-aiml');
    assert.deepEqual(capturedWhere, {
      admissionYear: 2024,
      graduationYear: 2028,
      program: { code: 'BTECH-AIML' },
    });
  });

  await t.test('returns null for non-adypu emails', async () => {
    const tx = {
      academicBatch: {
        findMany: async () => [{ id: 'should-not-match' }],
      },
    };
    const batchId = await resolveAdypuBatchId(tx, 'faculty@newtonschool.co');
    assert.equal(batchId, null);
  });
});
