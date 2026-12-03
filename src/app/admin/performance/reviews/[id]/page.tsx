"use client";

import { useParams } from "next/navigation";
import { PerformanceNav } from "@/components/performance-nav";
import { PerformanceReview } from "@/components/performance-review";

export default function AdminReviewPage() {
  const params = useParams<{ id: string }>();
  return (
    <div className="space-y-4">
      <PerformanceNav />
      <PerformanceReview id={params.id} back="/admin/performance/reviews" />
    </div>
  );
}
