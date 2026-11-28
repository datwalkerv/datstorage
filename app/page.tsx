"use client";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FileBrowser } from "@/components/files/file-browser";

function Files() {
  // Folders are addressed as /?f=<id> because a static export can't pre-render unknown dynamic routes.
  const folderId = useSearchParams().get("f");
  return <FileBrowser scope="folder" folderId={folderId} />;
}

export default function Page() {
  return (
    <Suspense>
      <Files />
    </Suspense>
  );
}
