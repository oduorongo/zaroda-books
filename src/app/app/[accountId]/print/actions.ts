"use server";

import { revalidatePath } from "next/cache";
import { recordPrint } from "@/server/print-runs";

export async function markPrinted(accountId: string, months: string[], parts: string[]) {
  await recordPrint(accountId, months, parts);
  revalidatePath(`/app/${accountId}/print`);
}
