import { databaseClient } from "./connection.mjs";

const runtime = databaseClient(true);
try {
  await runtime.publishedBoarding.findFirst({ select: { code: true } });
} finally {
  await runtime.$disconnect();
}
