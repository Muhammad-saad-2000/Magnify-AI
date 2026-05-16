"use client";

import { useState } from "react";
import { X, Sparkles, Loader2, Plus, Trash2 } from "lucide-react";
import { createTemplate, updateTemplate, generateAI } from "@/lib/api";

type Template = {
  id: string;
  name: string;
  template: string;
  evaluation_rubrics?: string[] | null;
  excerpts?: string[] | null;
};

interface TemplateEditorProps {
  template: Template | null;
  kind: string;
  kindLabel: string;
  onClose: () => void;
  onSaved: () => void;
}

export function TemplateEditor({ template, kind, kindLabel, onClose, onSaved }: TemplateEditorProps) {
  const isEditing = !!template;
  const [isSaving, setIsSaving] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);

  const [name, setName] = useState<string>(template?.name ?? "");
  const [templateContent, setTemplateContent] = useState<string>(template?.template ?? "");
  const [rubrics, setRubrics] = useState<string[]>(template?.evaluation_rubrics ?? []);
  const [excerpts, setExcerpts] = useState<string[]>(template?.excerpts ?? []);

  // ── List helpers ─────────────────────────────────────────────────────────

  const addItem = (setter: React.Dispatch<React.SetStateAction<string[]>>) =>
    setter((prev) => [...prev, ""]);

  const updateItem = (
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    index: number,
    value: string
  ) =>
    setter((prev) => prev.map((v, i) => (i === index ? value : v)));

  const removeItem = (setter: React.Dispatch<React.SetStateAction<string[]>>, index: number) =>
    setter((prev) => prev.filter((_, i) => i !== index));

  // ── Save ─────────────────────────────────────────────────────────────────

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const payload = {
        kind,
        name,
        template: templateContent,
        evaluation_rubrics: rubrics.filter((r) => r.trim() !== ""),
        excerpts: excerpts.filter((ex) => ex.trim() !== ""),
      };
      if (isEditing) {
        await updateTemplate(template.id, payload);
      } else {
        await createTemplate(payload);
      }
      onSaved();
    } catch (err) {
      console.error(err);
      alert("Failed to save template");
    } finally {
      setIsSaving(false);
    }
  };

  // ── Generate rubrics with AI ──────────────────────────────────────────────

  const handleGenerateRubricsAI = async () => {
    if (!templateContent.trim()) {
      alert("Please enter the template content first.");
      return;
    }
    setIsGenerating(true);
    try {
      const res = await generateAI(templateContent, kind);
      setRubrics(res.evaluation_rubrics ?? []);
    } catch (err) {
      console.error(err);
      alert("Failed to generate rubrics");
    } finally {
      setIsGenerating(false);
    }
  };

  // ── UI ────────────────────────────────────────────────────────────────────

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card w-full max-w-2xl rounded-xl shadow-lg border flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-semibold">
            {isEditing ? "Edit" : "New"} {kindLabel} Template
          </h2>
          <button
            onClick={onClose}
            className="p-2 text-muted-foreground hover:bg-muted rounded-full transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-6 flex-1">

          {/* Name */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="e.g. Friendly & Casual"
            />
          </div>

          {/* Template Content */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Template Content</label>
            <p className="text-xs text-muted-foreground">
              The core reusable prompt text for this template. It is added to the generation prompt whenever this
              template is selected.
            </p>
            <textarea
              required
              value={templateContent}
              onChange={(e) => setTemplateContent(e.target.value)}
              className="w-full min-h-[120px] rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder={`Enter the ${kindLabel.toLowerCase()} template content...`}
            />
          </div>

          {/* Rubrics */}
          <ListField
            label="Evaluation Rubrics"
            description="Checklist criteria used to judge generated content. During generation, each rubric is checked and failed items guide refinement."
            action={
              <button
                type="button"
                onClick={handleGenerateRubricsAI}
                disabled={isGenerating}
                className="flex items-center space-x-1.5 text-xs text-primary font-medium border border-primary/30 rounded-md px-3 py-1.5 hover:bg-primary/10 transition-colors disabled:opacity-50"
              >
                {isGenerating ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Sparkles className="h-3 w-3" />
                )}
                <span>Generate Rubrics with AI</span>
              </button>
            }
            items={rubrics}
            addLabel="Add Rubric"
            placeholder="e.g. The content starts with a hook"
            onAdd={() => addItem(setRubrics)}
            onChange={(i, v) => updateItem(setRubrics, i, v)}
            onRemove={(i) => removeItem(setRubrics, i)}
          />

          {/* Excerpts */}
          <ListField
            label="Excerpts"
            description="Short examples of the desired output. They are included as examples so the model can match the template's style, tone, or structure."
            items={excerpts}
            addLabel="Add Excerpt"
            placeholder="e.g. 'Exciting news! Here's what we launched today...'"
            onAdd={() => addItem(setExcerpts)}
            onChange={(i, v) => updateItem(setExcerpts, i, v)}
            onRemove={(i) => removeItem(setExcerpts, i)}
          />
        </form>

        {/* Footer */}
        <div className="p-6 border-t bg-muted/20 flex justify-end space-x-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium border rounded-md hover:bg-muted transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center space-x-2"
          >
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>Save Template</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Reusable list-field sub-component ────────────────────────────────────────

interface ListFieldProps {
  label: string;
  description: string;
  action?: React.ReactNode;
  items: string[];
  addLabel: string;
  placeholder: string;
  onAdd: () => void;
  onChange: (index: number, value: string) => void;
  onRemove: (index: number) => void;
}

function ListField({ label, description, action, items, addLabel, placeholder, onAdd, onChange, onRemove }: ListFieldProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <label className="text-sm font-medium">{label}</label>
        {action}
      </div>
      <p className="text-xs text-muted-foreground">{description}</p>

      {items.length === 0 && (
        <p className="text-xs text-muted-foreground italic">No {label.toLowerCase()} yet.</p>
      )}

      <div className="space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex items-start gap-2">
            <textarea
              value={item}
              onChange={(e) => onChange(i, e.target.value)}
              rows={2}
              className="flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
              placeholder={placeholder}
            />
            <button
              type="button"
              onClick={() => onRemove(i)}
              className="mt-1 p-1.5 text-muted-foreground hover:text-destructive rounded-md hover:bg-muted transition-colors"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={onAdd}
        className="flex items-center gap-1.5 text-xs text-primary font-medium hover:underline"
      >
        <Plus className="h-3.5 w-3.5" />
        {addLabel}
      </button>
    </div>
  );
}
