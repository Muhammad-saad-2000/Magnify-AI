/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState } from "react";
import { Clipboard, Download, FileText, Image as ImageIcon, Pin, Trash2, X } from "lucide-react";
import { togglePin, deleteContentEntry, downloadContentEntry, API_URL } from "@/lib/api";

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

interface ContentCardProps {
  content: ContentEntry;
  templates: Template[];
  onUpdate: () => void;
}

const TEMPLATE_FIELDS = [
  { id: "content_type", label: "Content Type" },
  { id: "tone", label: "Tone" },
  { id: "target_audience", label: "Target Audience" },
  { id: "brand_voice", label: "Brand Voice" },
  { id: "visual_guidelines", label: "Visual Guidelines / Visual Guide" },
  { id: "improvement_goals", label: "Improvement Goals" },
];

const API_ROOT = API_URL.replace(/\/api\/?$/, "");

function getImageUrl(path: string) {
  if (/^https?:\/\//.test(path)) return path;
  return `${API_ROOT}/${path.replace(/^\/+/, "")}`;
}

function normalizeTemplateIds(value: string | string[] | undefined) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

async function convertImageToPng(blob: Blob) {
  const image = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;

  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not prepare image for copying");

  context.drawImage(image, 0, 0);
  image.close();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((pngBlob) => {
      if (pngBlob) resolve(pngBlob);
      else reject(new Error("Could not convert image for copying"));
    }, "image/png");
  });
}

export function ContentCard({ content, templates, onUpdate }: ContentCardProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const copyStatusTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const templatesById = useMemo(
    () => new Map(templates.map((template) => [template.id, template])),
    [templates]
  );

  useEffect(() => {
    return () => {
      if (copyStatusTimeout.current) clearTimeout(copyStatusTimeout.current);
    };
  }, []);

  const handlePin = async (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.stopPropagation();
    try {
      await togglePin(content.id);
      onUpdate();
    } catch (e) {
      console.error(e);
    }
  };

  const handleDelete = async (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.stopPropagation();
    if (!confirm("Delete this content entry?")) return;
    setIsDeleting(true);
    try {
      await deleteContentEntry(content.id);
      setIsOpen(false);
      onUpdate();
    } catch (e) {
      console.error(e);
      setIsDeleting(false);
    }
  };

  const handleDownload = async (event?: React.MouseEvent<HTMLButtonElement>) => {
    event?.stopPropagation();
    try {
      await downloadContentEntry(content.id);
    } catch (e) {
      console.error(e);
    }
  };

  const handleCardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      setIsOpen(true);
    }
  };

  const showCopyStatus = (status: string) => {
    setCopyStatus(status);
    if (copyStatusTimeout.current) clearTimeout(copyStatusTimeout.current);
    copyStatusTimeout.current = setTimeout(() => {
      setCopyStatus(null);
      copyStatusTimeout.current = null;
    }, 2500);
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(content.generated_content || "");
      showCopyStatus("Text copied");
    } catch (e) {
      console.error(e);
      showCopyStatus("Could not copy text");
    }
  };

  const handleCopyImage = async (src: string) => {
    try {
      if (!navigator.clipboard || typeof ClipboardItem === "undefined") {
        throw new Error("Image clipboard is not supported by this browser");
      }

      const response = await fetch(src);
      const blob = await response.blob();
      const pngBlob = blob.type === "image/png" ? blob : await convertImageToPng(blob);
      await navigator.clipboard.write([
        new ClipboardItem({
          "image/png": pngBlob,
        }),
      ]);
      showCopyStatus("Image copied");
    } catch (e) {
      console.error(e);
      showCopyStatus("Could not copy image");
    }
  };

  const imagePaths = content.image_paths || [];
  const primaryImage = imagePaths[0] ? getImageUrl(imagePaths[0]) : null;
  const createdDate = content.created_at ? new Date(content.created_at).toLocaleDateString() : "Unknown";
  const cardTitle = content.topic || (content.mode === "improvement" ? "Improved Content" : "Generated Content");
  const contentLabel = content.mode === "improvement" ? "Improvement" : "Generation";

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsOpen(true)}
        onKeyDown={handleCardKeyDown}
        className={`group h-full overflow-hidden border rounded-xl bg-card shadow-sm transition-all relative cursor-pointer mt-1 hover:-translate-y-1 hover:border-primary/50 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${content.pinned ? 'border-primary ring-1 ring-primary/20' : ''}`}
      >
        {primaryImage && (
          <div className="relative aspect-[4/3] overflow-hidden border-b bg-muted">
            <img
              src={primaryImage}
              alt={cardTitle}
              className="h-full w-full object-contain p-2 transition-transform duration-300 group-hover:scale-[1.02]"
            />
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent" />
            <div className="absolute right-3 top-3 flex gap-1.5">
              <button onClick={handlePin} title={content.pinned ? "Unpin" : "Pin"} className={`inline-flex h-8 w-8 items-center justify-center rounded-full bg-background/90 shadow-sm backdrop-blur transition-all hover:bg-background hover:text-primary hover:shadow-md hover:scale-105 ${content.pinned ? 'text-primary' : 'text-muted-foreground'}`}>
                <Pin className="h-4 w-4" fill={content.pinned ? 'currentColor' : 'none'} />
              </button>
              <button
                type="button"
                title="Download"
                onClick={handleDownload}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-background/90 text-muted-foreground shadow-sm backdrop-blur hover:bg-background hover:text-primary"
              >
                <Download className="h-4 w-4" />
              </button>
              <button onClick={handleDelete} title="Delete" disabled={isDeleting} className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-background/90 text-muted-foreground shadow-sm backdrop-blur hover:bg-background hover:text-destructive disabled:opacity-50">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-1 flex-col p-5">
          <div className="flex justify-between items-start gap-3 mb-3">
            <div className="flex items-center space-x-2 min-w-0">
              <FileText className="h-4 w-4 flex-shrink-0 text-primary" />
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{contentLabel}</span>
            </div>
            {!primaryImage && (
              <div className="flex flex-shrink-0 space-x-1">
                <button onClick={handlePin} title={content.pinned ? "Unpin" : "Pin"} className={`p-1.5 rounded-md transition-colors hover:bg-muted hover:text-primary ${content.pinned ? 'text-primary' : 'text-muted-foreground'}`}>
                  <Pin className="h-4 w-4" fill={content.pinned ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  title="Download"
                  onClick={handleDownload}
                  className="p-1.5 text-muted-foreground hover:text-primary rounded-md hover:bg-muted block"
                >
                  <Download className="h-4 w-4" />
                </button>
                <button onClick={handleDelete} title="Delete" disabled={isDeleting} className="p-1.5 text-muted-foreground hover:text-destructive rounded-md hover:bg-muted disabled:opacity-50">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          <h3 className="font-semibold text-base mb-2 line-clamp-2">{cardTitle}</h3>

          <p className={`text-sm text-muted-foreground line-clamp-3 ${primaryImage ? "mb-5" : "mb-4 flex-1"}`}>
            {content.generated_content || "No generated text saved for this item."}
          </p>

          {!primaryImage && imagePaths.length > 0 && (
            <div className="mb-4 flex space-x-2 overflow-hidden">
              {imagePaths.slice(0, 3).map((p: string, i: number) => (
                <img key={i} src={getImageUrl(p)} alt={`Generated thumbnail ${i + 1}`} className="h-12 w-12 object-cover rounded-md border" />
              ))}
              {imagePaths.length > 3 && (
                <div className="h-12 w-12 rounded-md border bg-muted flex items-center justify-center text-xs font-medium text-muted-foreground">
                  +{imagePaths.length - 3}
                </div>
              )}
            </div>
          )}

          <div className="text-xs text-muted-foreground mt-auto pt-4 border-t flex justify-between items-center">
            <span>{createdDate}</span>
            <span>{content.iteration_count ?? 0} iteration{(content.iteration_count ?? 0) === 1 ? "" : "s"}</span>
          </div>
        </div>
      </div>

      {isOpen && (
        <ContentDetailsModal
          content={content}
          imagePaths={imagePaths}
          templatesById={templatesById}
          copyStatus={copyStatus}
          onClose={() => setIsOpen(false)}
          onCopyText={handleCopyText}
          onCopyImage={handleCopyImage}
          onPin={handlePin}
          onDelete={handleDelete}
          onDownload={() => downloadContentEntry(content.id)}
          isDeleting={isDeleting}
        />
      )}
    </>
  );
}

interface ContentDetailsModalProps {
  content: ContentEntry;
  imagePaths: string[];
  templatesById: Map<string, Template>;
  copyStatus: string | null;
  onClose: () => void;
  onCopyText: () => void;
  onCopyImage: (src: string) => void;
  onPin: () => void;
  onDelete: () => void;
  onDownload: () => void;
  isDeleting: boolean;
}

function ContentDetailsModal({
  content,
  imagePaths,
  templatesById,
  copyStatus,
  onClose,
  onCopyText,
  onCopyImage,
  onPin,
  onDelete,
  onDownload,
  isDeleting,
}: ContentDetailsModalProps) {
  const selectedTemplates = content.template_ids || {};
  const createdAt = content.created_at ? new Date(content.created_at).toLocaleString() : "Unknown";
  const isImprovement = content.mode === "improvement";
  const modalTitle = isImprovement ? "Improved Content" : "Generated Content";
  const contentSectionTitle = isImprovement ? "Improved Content" : "Generated Content";
  const imageSrc = imagePaths[0] ? getImageUrl(imagePaths[0]) : null;
  const templateFields = TEMPLATE_FIELDS.filter(
    (field) => isImprovement === (field.id === "improvement_goals")
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="bg-card w-full max-w-5xl rounded-xl shadow-lg border flex flex-col max-h-[92vh]">
        <div className="flex items-start justify-between gap-4 p-6 border-b">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{content.mode}</p>
            <h2 className="text-2xl font-semibold mt-1">{modalTitle}</h2>
          </div>
          <div className="flex items-center gap-2">
            {copyStatus && <span className="text-xs text-muted-foreground">{copyStatus}</span>}
            <button
              type="button"
              onClick={onPin}
              className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted transition-colors ${content.pinned ? "text-primary" : ""}`}
            >
              <Pin className="h-4 w-4" fill={content.pinned ? "currentColor" : "none"} />
              <span>{content.pinned ? "Unpin" : "Pin"}</span>
            </button>
            <button
              type="button"
              onClick={onDownload}
              className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted transition-colors"
            >
              <Download className="h-4 w-4" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={isDeleting}
              className="inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium text-destructive hover:bg-muted transition-colors disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-muted-foreground hover:bg-muted rounded-md transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-6 space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <InfoBlock label="Created" value={createdAt} />
            <InfoBlock label="Iterations" value={`${content.iteration_count ?? 0}`} />
          </div>

          {!isImprovement && content.topic && (
            <TextSection title="Topic" text={content.topic} />
          )}

          {isImprovement && content.input_content && (
            <TextSection title="Input Content" text={content.input_content} />
          )}

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{contentSectionTitle}</h3>
              <button
                type="button"
                onClick={onCopyText}
                className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted transition-colors"
              >
                <Clipboard className="h-3.5 w-3.5" />
                <span>Copy Text</span>
              </button>
            </div>
            <div className="rounded-md border bg-muted/30 p-4 text-sm leading-6 whitespace-pre-wrap">
              {content.generated_content || "No generated text saved for this item."}
            </div>
          </section>

          {imageSrc && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Generated Image</h3>
                <button
                  type="button"
                  onClick={() => onCopyImage(imageSrc)}
                  className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted transition-colors"
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>Copy Image</span>
                </button>
              </div>
              <div className="rounded-md border overflow-hidden bg-muted/20">
                <img src={imageSrc} alt="Generated image" className="w-full max-h-[420px] object-contain bg-background" />
              </div>
            </section>
          )}

          {!isImprovement && content.input_content && (
            <TextSection title="Input Content" text={content.input_content} />
          )}

          {content.explanation && (
            <TextSection title="Explanation" text={content.explanation} />
          )}

          <section className="space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Templates Used</h3>
            <div className="grid gap-3 lg:grid-cols-2">
              {templateFields.map((field) => {
                const ids = normalizeTemplateIds(selectedTemplates[field.id]);
                const fieldTemplates = ids.map((id) => templatesById.get(id)).filter(Boolean) as Template[];
                return (
                  <TemplateBlock
                    key={field.id}
                    label={field.label}
                    templates={fieldTemplates}
                    missingCount={ids.length - fieldTemplates.length}
                  />
                );
              })}
            </div>
          </section>

          {content.evaluation_results && content.evaluation_results.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Evaluation Results</h3>
              <pre className="rounded-md border bg-muted/30 p-4 text-xs overflow-x-auto whitespace-pre-wrap">
                {JSON.stringify(content.evaluation_results, null, 2)}
              </pre>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border bg-muted/20 p-3 min-w-0">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm truncate">{value}</div>
    </div>
  );
}

function TextSection({ title, text }: { title: string; text: string }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="rounded-md border bg-muted/30 p-4 text-sm leading-6 whitespace-pre-wrap">{text}</div>
    </section>
  );
}

function TemplateBlock({
  label,
  templates,
  missingCount,
}: {
  label: string;
  templates: Template[];
  missingCount: number;
}) {
  return (
    <div className="rounded-md border p-4 space-y-3">
      <h4 className="text-sm font-semibold">{label}</h4>
      {templates.length === 0 && missingCount === 0 ? (
        <p className="text-sm text-muted-foreground">Not selected</p>
      ) : (
        <div className="space-y-2">
          {templates.map((template) => (
            <div key={template.id} className="text-sm font-medium">
              {template.name}
            </div>
          ))}
          {missingCount > 0 && (
            <p className="text-sm text-muted-foreground">{missingCount} selected template could not be loaded.</p>
          )}
        </div>
      )}
    </div>
  );
}
