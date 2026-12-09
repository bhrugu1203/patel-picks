import { Suspense } from "react";
import { Transactions } from "@/components/transactions/Transactions";
import { Skeleton } from "@/components/ui";

export default function TransactionsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[600px]" />}>
      <Transactions />
    </Suspense>
  );
}
