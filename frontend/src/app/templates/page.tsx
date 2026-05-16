"use client";

import { useState, useEffect } from "react";
import { Plus, Pencil, Trash2 } from "lucide-react";
import { fetchTemplates, deleteTemplate } from "@/lib/api";
import { TemplateEditor } from "@/components/templates/TemplateEditor";

const TEMPLATE_KINDS = [
  { id: "content_type", label: "Content Type" },
  { id: "tone", label: "Tone" },
  { id: "target_audience", label: "Target Audience" },
  { id: "brand_voice", label: "Brand Voice" },
  { id: "visual_guidelines", label: "Visual Guidelines" },
  { id: "improvement_goals", label: "Improvement Goals" },
];

type Template = {
  id: string;
  user_id?: string | null;
  source_template_id?: string | null;
  kind: string;
  name: string;
  template: string;
  evaluation_rubrics?: string[] | null;
  excerpts?: string[] | null;
  created_at: string;
  updated_at: string;
};

export default function TemplatesPage() {
  const [activeKind, setActiveKind] = useState("content_type");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);

  const loadTemplates = async () => {
    try {
      const data = await fetchTemplates(activeKind);
      setTemplates(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    let cancelled = false;

    fetchTemplates(activeKind)
      .then((data) => {
        if (!cancelled) setTemplates(data);
      })
      .catch(console.error);

    return () => {
      cancelled = true;
    };
  }, [activeKind]);

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this template?")) return;
    try {
      await deleteTemplate(id);
      loadTemplates();
    } catch (err) {
      console.error(err);
    }
  };

  const openEditor = (template: Template | null = null) => {
    setEditingTemplate(template);
    setIsEditorOpen(true);
  };

  return (
    <div className="p-8 max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight">Templates</h1>
        <p className="text-muted-foreground mt-2">
          Manage your reusable templates for content generation and improvement.
        </p>
      </div>

      <div className="flex space-x-1 border-b mb-8 overflow-x-auto">
        {TEMPLATE_KINDS.map((kind) => (
          <button
            key={kind.id}
            onClick={() => setActiveKind(kind.id)}
            className={`px-4 py-2 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              activeKind === kind.id
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground hover:border-muted"
            }`}
          >
            {kind.label}
          </button>
        ))}
      </div>

      <div className="flex justify-between items-center mb-6">
        <h2 className="text-xl font-semibold">
          {TEMPLATE_KINDS.find((k) => k.id === activeKind)?.label} Templates
        </h2>
        <button
          onClick={() => openEditor()}
          className="flex items-center space-x-2 bg-primary text-primary-foreground px-4 py-2 rounded-md text-sm font-medium hover:bg-primary/90"
        >
          <Plus className="h-4 w-4" />
          <span>New Template</span>
        </button>
      </div>

      {templates.length === 0 ? (
        <div className="text-center py-12 border rounded-lg border-dashed bg-muted/30">
          <p className="text-muted-foreground">No templates found for this category.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {templates.map((template) => (
            <div
              key={template.id}
              className="group border rounded-lg p-5 flex flex-col bg-card shadow-sm transition-all hover:shadow-md"
            >
              <div className="flex justify-between items-start mb-2">
                <div className="flex flex-col">
                  <h3 className="font-semibold text-lg line-clamp-1">{template.name}</h3>
                  {!template.user_id && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400 w-fit mt-1">
                      Default
                    </span>
                  )}
                  {template.source_template_id && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400 w-fit mt-1">
                      Customized default
                    </span>
                  )}
                </div>
                <div className="flex space-x-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={() => openEditor(template)}
                    className="p-1.5 text-muted-foreground hover:text-primary rounded-md hover:bg-muted"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  {template.user_id && (
                    <button
                      onClick={() => handleDelete(template.id)}
                      className="p-1.5 text-muted-foreground hover:text-destructive rounded-md hover:bg-muted"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-sm text-muted-foreground line-clamp-3 mb-4 flex-1">
                {template.template}
              </p>
              <div className="text-xs text-muted-foreground mt-auto pt-4 border-t">
                Last updated {new Date(template.updated_at).toLocaleDateString()}
              </div>
            </div>
          ))}
        </div>
      )}

      {isEditorOpen && (
        <TemplateEditor
          template={editingTemplate}
          kind={activeKind}
          kindLabel={TEMPLATE_KINDS.find((k) => k.id === activeKind)?.label || activeKind}
          onClose={() => setIsEditorOpen(false)}
          onSaved={() => {
            setIsEditorOpen(false);
            loadTemplates();
          }}
        />
      )}
    </div>
  );
}
