"use client";

import { useState, useEffect } from "react";
import { fetchLibrary, fetchTemplates } from "@/lib/api";
import { ContentCard } from "@/components/library/ContentCard";
import { Library, Loader2, RefreshCw } from "lucide-react";

const TEMPLATE_KINDS = [
  "content_type",
  "tone",
  "target_audience",
  "brand_voice",
  "visual_guidelines",
  "improvement_goals",
];

type Template = {
  id: string;
  kind: string;
  name: string;
  template: string;
  evaluation_rubrics?: string[] | null;
  excerpts?: string[] | null;
};

type ContentEntry = {
  id: string;
  mode: string;
  topic?: string | null;
  input_content?: string | null;
  generated_content?: string | null;
  explanation?: string | null;
  evaluation_results?: unknown[] | null;
  template_ids?: Record<string, string | string[]> | null;
  image_paths?: string[] | null;
  pinned?: boolean;
  iteration_count?: number | null;
  created_at?: string | null;
};

export default function LibraryPage() {
  const [items, setItems] = useState<ContentEntry[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [hasMore, setHasMore] = useState(true);

  const loadData = async (pageNum: number, overwrite = false) => {
    setIsLoading(true);
    try {
      const data = await fetchLibrary(pageNum, 12);
      if (data.length < 12) setHasMore(false);
      
      setItems(prev => overwrite ? data : [...prev, ...data]);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    fetchLibrary(1, 12)
      .then((data) => {
        if (cancelled) return;
        if (data.length < 12) setHasMore(false);
        setItems(data);
      })
      .catch(console.error)
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    Promise.all(TEMPLATE_KINDS.map((kind) => fetchTemplates(kind)))
      .then((groups) => setTemplates(groups.flat()))
      .catch(console.error);
  }, []);

  const handleUpdate = () => {
    // Soft reload to keep pagination but refresh data
    setPage(1);
    setHasMore(true);
    loadData(1, true);
  };

  const loadMore = () => {
    const next = page + 1;
    setPage(next);
    loadData(next, false);
  };

  return (
    <div className="h-full max-w-7xl mx-auto flex flex-col p-6 md:p-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border bg-muted/30 px-3 py-1 text-xs font-medium text-muted-foreground">
            <Library className="h-3.5 w-3.5" />
            <span>{items.length} loaded item{items.length === 1 ? "" : "s"}</span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight">Content Library</h1>
          <p className="text-muted-foreground mt-2 max-w-2xl">
            View, manage, and reuse your generated content.
          </p>
        </div>
        <button 
          onClick={handleUpdate}
          className="inline-flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted"
        >
          <RefreshCw className="h-4 w-4" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {items.length === 0 && !isLoading ? (
          <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed bg-muted/30 px-6 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border bg-background">
              <Library className="h-5 w-5 text-muted-foreground" />
            </div>
            <h2 className="text-base font-semibold">No loaded content yet</h2>
            <p className="mt-2 max-w-sm text-sm text-muted-foreground">Generated copy and images will appear here once you create them.</p>
          </div>
        ) : (
          <div className="grid items-stretch gap-6 md:grid-cols-2 xl:grid-cols-3 pt-2 pb-8">
            {items.map((item) => (
              <ContentCard key={item.id} content={item} templates={templates} onUpdate={handleUpdate} />
            ))}
          </div>
        )}

        {isLoading && (
          <div className="py-8 flex justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        )}

        {!isLoading && hasMore && items.length > 0 && (
          <div className="py-8 flex justify-center">
            <button 
              onClick={loadMore}
              className="rounded-md border bg-card px-5 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-muted"
            >
              Load More
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
