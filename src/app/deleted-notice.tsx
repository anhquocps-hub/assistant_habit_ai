"use client";
import { useSearchParams } from "next/navigation";
import { webCopy } from "@/copy/web";

export function DeletedNotice() {
  const params = useSearchParams();
  if (params.get("deleted") !== "1") return null;
  return (
    <p className="ok-msg" role="status" style={{ marginBottom: 12 }}>
      {webCopy.landing.deleted}
    </p>
  );
}
