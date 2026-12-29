import { databaseClient } from "./connection.mjs";

const runtime = databaseClient("public");
try {
  await runtime.publishedBoarding.findFirst({ select: { code: true } });
} finally {
  await runtime.$disconnect();
}

const admin = databaseClient("admin");
try {
  await admin.user.findFirst({ select: { isAdmin: true } });
  await admin.route.count();
} finally {
  await admin.$disconnect();
}
