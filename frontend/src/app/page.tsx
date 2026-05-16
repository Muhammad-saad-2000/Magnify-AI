"use client";

import { useState, useEffect, useRef } from "react";
import { fetchTemplates, getContent } from "@/lib/api";
import { useStreamingContent } from "@/hooks/useStreamingContent";
import { ExecutionSteps } from "@/components/home/ExecutionSteps";
import { ChatMessage } from "@/components/home/ChatMessage";
import { ArrowUp, Check, Loader2, Image as ImageIcon } from "lucide-react";

const HOME_STATE_STORAGE_KEY = "magnify-home-state";
type Mode = "generate" | "improve";

type Template = {
  id: string;
  kind: string;
  name: string;
};

type ContentEntry = {
  id: string;
  mode?: string | null;
  topic?: string | null;
  input_content?: string | null;
  generated_content?: string | null;
  explanation?: string | null;
  evaluation_results?: unknown[];
  image_paths?: string[] | null;
};

const generationTemplateFields = [
  { kind: "content_type", label: "Content Type" },
  { kind: "tone", label: "Tone" },
  { kind: "target_audience", label: "Target Audience" },
  { kind: "brand_voice", label: "Brand Voice" },
  { kind: "visual_guidelines", label: "Visual Guidelines" },
];

type HomeState = {
  mode: Mode;
  generate: HomeModeState;
  improve: HomeModeState;
};

type HomeModeState = {
  topic: string;
  inputContent: string;
  imageEnabled: boolean;
  selectedTemplates: Record<string, string>;
  selectedImprovementGoals: string[];
  events: ReturnType<typeof useStreamingContent>["events"];
  content: ContentEntry | null;
};

const defaultHomeModeState: HomeModeState = {
  topic: "",
  inputContent: "",
  imageEnabled: false,
  selectedTemplates: {},
  selectedImprovementGoals: [],
  events: [],
  content: null,
};

const defaultHomeState: HomeState = {
  mode: "generate",
  generate: { ...defaultHomeModeState },
  improve: { ...defaultHomeModeState },
};

function parseModeState(parsed: Partial<HomeModeState>): HomeModeState {
  return {
    topic: typeof parsed.topic === "string" ? parsed.topic : "",
    inputContent: typeof parsed.inputContent === "string" ? parsed.inputContent : "",
    imageEnabled: typeof parsed.imageEnabled === "boolean" ? parsed.imageEnabled : false,
    selectedTemplates: parsed.selectedTemplates && typeof parsed.selectedTemplates === "object"
      ? parsed.selectedTemplates
      : {},
    selectedImprovementGoals: Array.isArray(parsed.selectedImprovementGoals)
      ? parsed.selectedImprovementGoals
      : [],
    events: Array.isArray(parsed.events) ? parsed.events : [],
    content: parsed.content || null,
  };
}

function isPageReload() {
  if (typeof window === "undefined") return false;

  const [navigation] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
  return navigation?.type === "reload";
}

function getSavedHomeState(): HomeState {
  if (typeof window === "undefined") return defaultHomeState;
  if (isPageReload()) {
    sessionStorage.removeItem(HOME_STATE_STORAGE_KEY);
    return defaultHomeState;
  }

  const savedState = sessionStorage.getItem(HOME_STATE_STORAGE_KEY);
  if (!savedState) return defaultHomeState;

  try {
    const parsed = JSON.parse(savedState) as Partial<HomeState>;
    const legacyState = parsed as Partial<HomeModeState>;
    const generate = parsed.generate
      ? parseModeState(parsed.generate)
      : parseModeState(legacyState);

    return {
      mode: parsed.mode === "improve" ? "improve" : "generate",
      generate,
      improve: parsed.improve ? parseModeState(parsed.improve) : defaultHomeModeState,
    };
  } catch (err) {
    console.error("Failed to restore home page state", err);
    sessionStorage.removeItem(HOME_STATE_STORAGE_KEY);
    return defaultHomeState;
  }
}

export default function Home() {
  const hasRestoredHomeState = useRef(false);
  const activeStreamMode = useRef<Mode>(defaultHomeState.mode);
  const [mode, setMode] = useState<Mode>(defaultHomeState.mode);
  const [modeStates, setModeStates] = useState<Record<Mode, HomeModeState>>({
    generate: defaultHomeState.generate,
    improve: defaultHomeState.improve,
  });
  
  const [templates, setTemplates] = useState<Template[]>([]);
  
  const { events, isStreaming, contentId, startStream, setEvents } = useStreamingContent();
  const activeState = modeStates[mode];

  const updateActiveState = (patch: Partial<HomeModeState>) => {
    setModeStates(prev => ({
      ...prev,
      [mode]: {
        ...prev[mode],
        ...patch,
      },
    }));
  };

  useEffect(() => {
    Promise.all([
      fetchTemplates("content_type"),
      fetchTemplates("tone"),
      fetchTemplates("target_audience"),
      fetchTemplates("brand_voice"),
      fetchTemplates("visual_guidelines"),
      fetchTemplates("improvement_goals"),
    ]).then(([types, tones, audiences, voices, visuals, goals]) => {
      setTemplates([...types, ...tones, ...audiences, ...voices, ...visuals, ...goals]);
    }).catch(console.error);
  }, []);

  useEffect(() => {
    if (!hasRestoredHomeState.current) return;

    const nextModeStates = {
      ...modeStates,
      [mode]: {
        ...modeStates[mode],
        events,
      },
    };

    const state: HomeState = {
      mode,
      generate: nextModeStates.generate,
      improve: nextModeStates.improve,
    };

    sessionStorage.setItem(HOME_STATE_STORAGE_KEY, JSON.stringify(state));
  }, [
    mode,
    modeStates,
    events,
  ]);

  useEffect(() => {
    let cancelled = false;

    queueMicrotask(() => {
      if (cancelled) return;

      const savedState = getSavedHomeState();
      setMode(savedState.mode);
      activeStreamMode.current = savedState.mode;
      setModeStates({
        generate: savedState.generate,
        improve: savedState.improve,
      });
      setEvents(savedState[savedState.mode].events);
      hasRestoredHomeState.current = true;
    });

    return () => {
      cancelled = true;
    };
  }, [setEvents]);

  useEffect(() => {
    if (contentId) {
      const targetMode = activeStreamMode.current;
      getContent(contentId)
        .then(data => {
          setModeStates(prev => ({
            ...prev,
            [targetMode]: {
              ...prev[targetMode],
              content: data,
            },
          }));
          // Auto-scroll to bottom could go here
        })
        .catch(console.error);
    }
  }, [contentId]);

  const getTemplatesByKind = (kind: string) => templates.filter(t => t.kind === kind);

  const handleModeChange = (nextMode: Mode) => {
    setModeStates(prev => ({
      ...prev,
      [mode]: {
        ...prev[mode],
        events,
      },
    }));
    setMode(nextMode);
    setEvents(modeStates[nextMode].events);
  };

  const handleTemplateChange = (kind: string, id: string) => {
    setModeStates(prev => {
      const selectedTemplates = { ...prev[mode].selectedTemplates };
      if (!id) delete selectedTemplates[kind];
      else selectedTemplates[kind] = id;
      return {
        ...prev,
        [mode]: {
          ...prev[mode],
          selectedTemplates,
        },
      };
    });
  };

  const toggleImprovementGoal = (id: string) => {
    setModeStates(prev => {
      const selectedImprovementGoals = prev[mode].selectedImprovementGoals.includes(id)
        ? prev[mode].selectedImprovementGoals.filter(goalId => goalId !== id)
        : [...prev[mode].selectedImprovementGoals, id];
      return {
        ...prev,
        [mode]: {
          ...prev[mode],
          selectedImprovementGoals,
        },
      };
    });
  };

  const clearActiveContent = () => {
    setEvents([]);
    setModeStates(prev => ({
      ...prev,
      [mode]: { ...defaultHomeModeState },
    }));
  };

  const setTopic = (topic: string) => updateActiveState({ topic });
  const setInputContent = (inputContent: string) => updateActiveState({ inputContent });
  const setImageEnabled = (imageEnabled: boolean) => updateActiveState({ imageEnabled });

  const resetActiveOutput = () => {
    setEvents([]);
    updateActiveState({ content: null, events: [] });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isStreaming) return;
    if (mode === "generate" && !activeState.topic) return;
    if (mode === "improve" && (!activeState.selectedImprovementGoals.length || !activeState.inputContent)) return;

    activeStreamMode.current = mode;
    resetActiveOutput();

    const templateIds = mode === "generate"
      ? activeState.selectedTemplates
      : {};
    const improvementGoals = activeState.selectedImprovementGoals.length === 1
      ? activeState.selectedImprovementGoals[0]
      : activeState.selectedImprovementGoals;

    const payload = {
      ...(mode === "generate" ? { topic: activeState.topic } : { input_content: activeState.inputContent }),
      ...(mode === "improve" ? { improvement_goals: improvementGoals } : {}),
      template_ids: templateIds,
      ...(mode === "generate" ? { image_enabled: activeState.imageEnabled } : {})
    };

    startStream(mode, payload);
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Enter" || !e.ctrlKey) return;

    e.preventDefault();
    e.currentTarget.form?.requestSubmit();
  };

  const handleRegenerateImage = (visualGuidelinesTemplateId: string) => {
    const id = activeState.content?.id || contentId;
    if (!id) return;
    activeStreamMode.current = mode;
    startStream(`image/${id}`, { visual_guidelines_template_id: visualGuidelinesTemplateId });
  };

  useEffect(() => {
    const handleNewGeneration = () => {
      clearActiveContent();
    };

    window.addEventListener("magnify:new-generation", handleNewGeneration);
    return () => {
      window.removeEventListener("magnify:new-generation", handleNewGeneration);
    };
  });

  const selectedTemplates = activeState.selectedTemplates;
  const selectedImprovementGoals = activeState.selectedImprovementGoals;
  const imageEnabled = activeState.imageEnabled;
  const topic = activeState.topic;
  const inputContent = activeState.inputContent;
  const content = activeState.content;
  const showRequestSummary = events.length > 0 || isStreaming;
  const templateNamesById = new Map(templates.map(template => [template.id, template.name]));
  const selectedTemplateItems = mode === "generate"
    ? generationTemplateFields
        .map(field => ({
          label: field.label,
          value: selectedTemplates[field.kind] ? templateNamesById.get(selectedTemplates[field.kind]) : null,
        }))
        .filter((item): item is { label: string; value: string } => Boolean(item.value))
    : selectedImprovementGoals
        .map(goalId => templateNamesById.get(goalId))
        .filter((name): name is string => Boolean(name))
        .map(name => ({ label: "Goal", value: name }));
  const requestText = mode === "generate" ? topic : inputContent;

  return (
    <div className="mx-auto flex h-full max-w-5xl flex-col px-4 py-5 md:px-8 md:py-8">
      <div className="mb-8 flex justify-center">
        <div className="inline-flex rounded-xl border bg-card p-1 shadow-sm">
          <button
            onClick={() => handleModeChange("generate")}
            className={`rounded-lg px-5 py-2 text-sm font-medium transition-all ${mode === "generate" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"}`}
          >
            Content Generator
          </button>
          <button
            onClick={() => handleModeChange("improve")}
            className={`rounded-lg px-5 py-2 text-sm font-medium transition-all ${mode === "improve" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-accent/70 hover:text-foreground"}`}
          >
            Content Improver
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-6 overflow-y-auto pb-6 pr-1">
        {showRequestSummary && (
          <div className="mx-auto w-full max-w-2xl rounded-xl border bg-card p-5 shadow-sm">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Original Request
                </p>
                <p className="mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap text-sm leading-6">
                  {requestText}
                </p>
              </div>
              {selectedTemplateItems.length > 0 && (
                <div className="flex max-w-full flex-wrap gap-2 md:max-w-sm md:justify-end">
                  {selectedTemplateItems.map(item => (
                    <span
                      key={`${item.label}-${item.value}`}
                      className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted/40 px-3 py-1 text-xs"
                    >
                      <span className="text-muted-foreground">{item.label}:</span>
                      <span className="truncate font-medium">{item.value}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {events.length > 0 && (
          <div className="mx-auto w-full max-w-2xl">
            <ExecutionSteps events={events} />
          </div>
        )}
        
        {content && (
           <ChatMessage
             content={content}
             visualGuidelineTemplates={getTemplatesByKind("visual_guidelines")}
             onRegenerateImage={handleRegenerateImage}
             isStreaming={isStreaming}
           />
        )}
      </div>

      {!content && (
        <div className="mx-auto mt-auto w-full max-w-3xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="rounded-2xl border bg-card p-3 shadow-lg transition-all focus-within:border-primary/30 focus-within:shadow-xl focus-within:shadow-primary/10">
              {mode === "generate" ? (
                <div className="min-h-32">
                  <textarea
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder="What do you want to create?"
                    className="min-h-24 w-full resize-none border-0 bg-transparent p-3 text-base leading-6 placeholder:text-muted-foreground outline-none focus:outline-none focus:ring-0"
                    rows={3}
                  />
                </div>
              ) : (
                <textarea
                  value={inputContent}
                  onChange={(e) => setInputContent(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder="Paste content to improve..."
                  className="min-h-36 w-full resize-none border-0 bg-transparent p-3 text-base leading-6 placeholder:text-muted-foreground outline-none focus:outline-none focus:ring-0"
                />
              )}

              <div className="flex items-center gap-2 border-t px-1 pt-3">
                {mode === "generate" && (
                  <button
                    type="button"
                    onClick={() => setImageEnabled(!imageEnabled)}
                    className={`inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm font-medium transition-colors ${
                      imageEnabled ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                    title="Toggle image generation"
                  >
                    <ImageIcon className="h-4 w-4" />
                    <span>{imageEnabled ? "Image On" : "Image Off"}</span>
                  </button>
                )}

                <div className="flex-1" />

                <button
                  type="submit"
                  disabled={isStreaming || (mode === "generate" ? !topic : !inputContent || !selectedImprovementGoals.length)}
                  className="inline-flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-50"
                  title={mode === "generate" ? "Generate content" : "Improve content"}
                >
                  {isStreaming ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowUp className="h-5 w-5" />}
                </button>
              </div>
            </div>

            {mode === "generate" && (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                {generationTemplateFields.map(field => (
                  <select
                    key={field.kind}
                    value={selectedTemplates[field.kind] || ""}
                    onChange={(e) => handleTemplateChange(field.kind, e.target.value)}
                    disabled={field.kind === "visual_guidelines" && !imageEnabled}
                    className="h-11 min-w-0 rounded-xl border bg-card px-3 text-sm font-medium shadow-sm outline-none transition-colors focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <option value="">{field.label}</option>
                    {getTemplatesByKind(field.kind).map(t => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                ))}
              </div>
            )}

            {mode === "improve" && (
              <div className="rounded-xl border bg-card p-3 shadow-sm">
                <div className="mb-2 text-xs font-medium text-muted-foreground">Improvement goals</div>
                <div className="flex flex-wrap gap-2">
                  {getTemplatesByKind("improvement_goals").map(goal => {
                    const isSelected = selectedImprovementGoals.includes(goal.id);
                    return (
                      <button
                        key={goal.id}
                        type="button"
                        onClick={() => toggleImprovementGoal(goal.id)}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-2 text-sm transition-colors ${
                          isSelected
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {isSelected && <Check className="h-3.5 w-3.5" />}
                        <span>{goal.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
