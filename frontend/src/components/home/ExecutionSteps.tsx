import { useState } from "react";
import { CheckCircle2, ChevronDown, CircleDashed, XCircle } from "lucide-react";
import { StreamEvent } from "@/hooks/useStreamingContent";

export function ExecutionSteps({ events }: { events: StreamEvent[] }) {
  const [isOpen, setIsOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);

  if (events.length === 0) return null;

  const formatText = (text: string) => {
    return text
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50"
      >
        <div>
          <h3 className="text-sm font-semibold">Execution Progress</h3>
          <p className="text-xs text-muted-foreground">{events.length} live update{events.length === 1 ? "" : "s"}</p>
        </div>
        <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <>
          <div className={`space-y-3 overflow-y-auto border-t px-4 py-4 ${showAll ? "max-h-[70vh]" : "max-h-64"}`}>
            {events.map((ev) => {
              const isRubric = ev.type === "rubric_check";
              const title = isRubric
                ? `Checking: ${formatText(ev.rubric || "")}`
                : `Step: ${formatText(ev.name || "")}`;
              const key = isRubric
                ? `rubric_${ev.rubric}_${ev.iteration ?? 0}`
                : `step_${ev.name}_${ev.iteration ?? 0}`;

              let Icon = CircleDashed;
              let iconColor = "text-muted-foreground animate-spin";

              if (ev.status === "passed") {
                Icon = CheckCircle2;
                iconColor = "text-emerald-500";
              } else if (ev.status === "failed") {
                Icon = XCircle;
                iconColor = "text-destructive";
              }

              return (
                <div
                  key={key}
                  className={`flex items-start gap-3 rounded-lg bg-muted/25 px-3 py-2 text-sm ${
                    isRubric ? "ml-4 border-l-2 border-muted" : ""
                  }`}
                >
                  <Icon className={`mt-0.5 h-4 w-4 flex-shrink-0 ${iconColor}`} />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {title} {ev.iteration && !isRubric ? `(Iter: ${ev.iteration})` : ""}
                    </p>
                    {ev.feedback && (
                      <p className="mt-1 text-xs text-muted-foreground">{ev.feedback}</p>
                    )}
                    {ev.error && (
                      <p className="mt-1 text-xs text-destructive">{ev.error}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="border-t bg-muted/20 px-4 py-2">
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {showAll ? "Show less" : "Show more"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
