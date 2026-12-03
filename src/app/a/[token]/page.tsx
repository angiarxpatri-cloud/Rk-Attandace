"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";

export default function AssetCodePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const [message, setMessage] = useState("");
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <PageHeader eyebrow="Assets" title="Asset code" description="This code contains only an asset reference. Sign in to open the record you are allowed to see." />
      <Card className="mt-6 space-y-3 p-5">
        {message ? <p className="text-sm text-rose-600">{message}</p> : null}
        <Button type="button" onClick={async () => {
          try {
            const result = await api<{ href: string }>(`/api/assets/qr/${params.token}`);
            router.push(result.href);
          } catch (error) {
            setMessage(error instanceof Error ? error.message : "Sign in is required.");
          }
        }}>Open asset</Button>
        <a className="block text-sm text-brand" href="/login">Sign in</a>
      </Card>
    </main>
  );
}
