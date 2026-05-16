/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { Loader2, Image as ImageIcon, Download, RefreshCw, Copy, Check } from "lucide-react";
import { API_URL, downloadContentEntry } from "@/lib/api";

type Template = {
  id: string;
  name: string;
};

interface ChatMessageProps {
  content: {
    id: string;
    mode?: string | null;
    topic?: string | null;
    generated_content?: string | null;
    explanation?: string | null;
    image_paths?: string[] | null;
  };
  visualGuidelineTemplates: Template[];
  onRegenerateImage: (visualGuidelinesTemplateId: string) => void;
  isStreaming: boolean;
}

function getAssetUrl(path: string) {
  const assetBaseUrl = API_URL.replace(/\/api$/, "");
  return `${assetBaseUrl}/${path}`;
}

function renderGeneratedText(text: string) {
  return text.split(/(\s+)/).map((part, index) => {
    const isHashtag = /^#[A-Za-z0-9_-]+$/.test(part);
    return (
      <span key={`${part}-${index}`} className={isHashtag ? "font-semibold text-blue-600" : undefined}>
        {part}
      </span>
    );
  });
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

export function ChatMessage({ content, visualGuidelineTemplates, onRegenerateImage, isStreaming }: ChatMessageProps) {
  const [visualGuidelinesTemplateId, setVisualGuidelinesTemplateId] = useState("");
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImageIndex, setCopiedImageIndex] = useState<number | null>(null);
  const hasImages = Boolean(content.image_paths?.length);
  const canRegenerateImage = content.mode !== "improvement" && hasImages;
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const title = content.topic && !uuidPattern.test(content.topic)
    ? content.topic
    : content.mode === "improvement" ? "Improved Content" : "Generated Content";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!visualGuidelinesTemplateId) return;
    onRegenerateImage(visualGuidelinesTemplateId);
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(content.generated_content || "");
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 1600);
    } catch (err) {
      console.error("Failed to copy text", err);
    }
  };

  const handleCopyImage = async (path: string, index: number) => {
    try {
      const response = await fetch(getAssetUrl(path));
      if (!response.ok) throw new Error("Could not load image");

      const blob = await response.blob();
      const pngBlob = blob.type === "image/png" ? blob : await convertImageToPng(blob);
      await navigator.clipboard.write([
        new ClipboardItem({
          "image/png": pngBlob,
        }),
      ]);
      setCopiedImageIndex(index);
      window.setTimeout(() => setCopiedImageIndex(null), 1600);
    } catch (err) {
      console.error("Failed to copy image", err);
    }
  };

  return (
    <div className="space-y-4">
      <div className="mx-auto max-w-2xl overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex items-start justify-between gap-4 border-b bg-muted/20 p-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {content.mode === "improvement" ? "Improved Content" : "Generated Content"}
            </p>
            <h3 className="mt-1 text-lg font-semibold">
              {title}
            </h3>
          </div>
          <div className="flex flex-shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={handleCopyText}
              disabled={!content.generated_content}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border bg-background text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
              title="Copy text"
            >
              {copiedText ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => downloadContentEntry(content.id)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border bg-background text-muted-foreground transition-colors hover:text-foreground"
              title="Download ZIP"
            >
              <Download className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div>
          <div className={`bg-background px-4 py-4 text-sm leading-6 whitespace-pre-wrap md:px-5 md:py-5 md:text-base md:leading-7 ${hasImages ? "border-b" : ""}`}>
            {renderGeneratedText(content.generated_content || "")}
          </div>

          {hasImages && (
            <div className="space-y-0 bg-background">
              {content.image_paths?.map((path: string, i: number) => (
                <div key={i} className="group relative border-b last:border-b-0">
                  <img
                    src={getAssetUrl(path)}
                    alt={`Generated ${i + 1}`}
                    className="w-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyImage(path, i)}
                    className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full border bg-background/90 text-muted-foreground shadow-sm backdrop-blur transition-colors hover:text-foreground"
                    title="Copy image"
                  >
                    {copiedImageIndex === i ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              ))}
            </div>
          )}

          {content.explanation && (
            <div className="border-t bg-muted/20 px-5 py-4 text-xs text-muted-foreground">
              {content.explanation}
            </div>
          )}
        </div>
      </div>

      {canRegenerateImage && (
        <div className="mx-auto w-full max-w-2xl rounded-xl border bg-card p-3 shadow-sm">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-muted-foreground flex-shrink-0" />
            <select
              value={visualGuidelinesTemplateId}
              onChange={(e) => setVisualGuidelinesTemplateId(e.target.value)}
              className="min-w-0 flex-1 bg-muted border-transparent text-sm rounded-md px-3 py-2 outline-none focus:ring-2 focus:ring-primary"
              disabled={isStreaming}
            >
              <option value="">VISUAL GUIDELINES</option>
              {visualGuidelineTemplates.map(template => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={isStreaming || !visualGuidelinesTemplateId}
              className="bg-primary text-primary-foreground p-2 rounded-full hover:bg-primary/90 disabled:opacity-50 transition-colors flex-shrink-0"
              title="Regenerate image"
            >
              {isStreaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
