"use client";

import { useParams } from "next/navigation";
import { PerformanceReview } from "@/components/performance-review";

export default function EmployeeReviewPage() {
  const params = useParams<{ id: string }>();
  return <PerformanceReview id={params.id} back="/employee/performance" />;
}
