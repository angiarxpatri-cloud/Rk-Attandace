"use client";

import Link from "next/link";
import { useState } from "react";
import { useApiData } from "@/components/use-api";
import { Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import type { Announcement } from "@/types";

const CATEGORIES = ["", "general", "hr", "holiday", "policy", "important", "it", "training"];

export default function EmployeeAnnouncementsPage() {
  const { data, error, loading } = useApiData<{ items: Announcement[] }>("/api/announcements");
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const items = (data?.items ?? []).filter((item) => {
    if (category && item.category !== category) return false;
    const haystack = `${item.title} ${item.body}`.toLowerCase();
    return !query || haystack.includes(query.toLowerCase());
  });

  return (
    <div className="space-y-6">
      <PageHeader eyebrow="Company" title="Announcements" description="Only published notes for your department or for you appear here." />
      <Card className="grid gap-3 p-4 sm:grid-cols-2">
        <Field label="Search"><Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title or message" /></Field>
        <Field label="Category"><Select value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORIES.map((item) => <option key={item || "all"} value={item}>{item || "All"}</option>)}</Select></Field>
      </Card>
      <div className="grid gap-4">
        {loading ? <p className="text-sm text-muted">Loading…</p> : error ? <Card><EmptyState title="Unavailable" body={error} /></Card> : items.length === 0 ? <Card><EmptyState title="No announcements" body="When HR publishes something for you, it will show here." /></Card> : items.map((item) => (
          <Link key={item.id} href={`/employee/announcements/${item.id}`}>
            <Card className="p-5">
              <p className="text-xs uppercase tracking-wide text-brand">{item.pinned ? "Pinned · " : ""}{item.priority === "high" ? "Important · " : ""}{item.category}{item.read ? "" : " · Unread"}</p>
              <h2 className="mt-1 text-lg font-semibold">{item.title}</h2>
              <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-muted">{item.body}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
