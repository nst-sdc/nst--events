import { PrismaClient } from '@nst/database';
import { resolveAdypuBatchId } from '../src/modules/auth/academic-parser';

const prisma = new PrismaClient();

async function main() {
  console.log('Starting backfill for academic profiles...');

  // Get all users who do NOT have an academic profile
  const usersWithoutProfile = await prisma.user.findMany({
    where: {
      academicProfile: null,
      deletedAt: null,
    },
    select: {
      id: true,
      email: true,
    },
  });

  console.log(`Found ${usersWithoutProfile.length} users without an academic profile.`);

  let successCount = 0;
  let skippedCount = 0;
  let ambiguousCount = 0;
  let unparseableCount = 0;

  for (const user of usersWithoutProfile) {
    const resolvedBatchId = await resolveAdypuBatchId(prisma, user.email);

    if (!resolvedBatchId) {
      unparseableCount++;
      console.log(`[SKIPPED] ${user.email} did not resolve to an unambiguous batch.`);
      continue;
    }

    try {
      await prisma.userAcademicProfile.create({
        data: {
          userId: user.id,
          batchId: resolvedBatchId,
          assignmentSource: 'INSTITUTIONAL_EMAIL_INFERENCE',
        },
      });
      successCount++;
    } catch (err: any) {
      // Handle race conditions where they might have logged in and created one
      if (err.code === 'P2002') {
        skippedCount++;
      } else {
        console.error(`Error assigning ${user.email}:`, err);
      }
    }
  }

  console.log('\n--- BACKFILL COMPLETE ---');
  console.log(`Successfully assigned: ${successCount}`);
  console.log(`Skipped (concurrent creation): ${skippedCount}`);
  console.log(`Ambiguous (multiple batches): ${ambiguousCount}`);
  console.log(`Unparseable / No matching batch: ${unparseableCount}`);
}

main()
  .catch((e) => {
    console.error('Backfill script failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
