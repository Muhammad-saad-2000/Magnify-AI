import { useState, useEffect } from "react";
import { X, Loader2 } from "lucide-react";
import { fetchSettings, updateSettings } from "@/lib/api";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const CONTENT_MODEL_OPTIONS = [
  { label: "Gemini Flash", value: "gemini-flash-latest" },
  { label: "Gemini Pro", value: "gemini-pro-latest" },
];

const IMAGE_MODEL_OPTIONS = [
  { label: "Nano Banana Flash", value: "gemini-3.1-flash-image-preview" },
  { label: "Nano Banana Pro", value: "gemini-3-pro-image-preview" },
];

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({
    max_eval_iterations: 3,
    content_model: "gemini-flash-latest",
    rubric_model: "gemini-flash-latest",
    image_model: "gemini-3.1-flash-image-preview",
  });

  useEffect(() => {
    if (isOpen) {
      fetchSettings()
        .then((data) => {
          setFormData({
            max_eval_iterations: data.max_eval_iterations,
            content_model: data.content_model,
            rubric_model: data.rubric_model,
            image_model: data.image_model,
          });
        })
        .catch((err) => console.error("Failed to load settings", err))
        .finally(() => setIsLoading(false));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value, type } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "number" ? parseInt(value, 10) : value,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateSettings(formData);
      onClose();
    } catch (err) {
      console.error(err);
      alert("Failed to save settings");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-card w-full max-w-md rounded-xl shadow-lg border flex flex-col">
        <div className="flex items-center justify-between p-6 border-b">
          <h2 className="text-xl font-semibold">Settings</h2>
          <button onClick={onClose} className="p-2 text-muted-foreground hover:bg-muted rounded-full transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {isLoading ? (
          <div className="p-12 flex justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <form onSubmit={handleSave} className="p-6 space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Max Evaluation Iterations</label>
              <input
                type="number"
                name="max_eval_iterations"
                min={1}
                max={10}
                required
                value={formData.max_eval_iterations}
                onChange={handleChange}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <p className="text-xs text-muted-foreground">Maximum number of refinement loops during generation.</p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Content Model</label>
              <select
                name="content_model"
                required
                value={formData.content_model}
                onChange={handleChange}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {CONTENT_MODEL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({option.value})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Rubric Model</label>
              <select
                name="rubric_model"
                required
                value={formData.rubric_model}
                onChange={handleChange}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {CONTENT_MODEL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({option.value})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Image Model</label>
              <select
                name="image_model"
                required
                value={formData.image_model}
                onChange={handleChange}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {IMAGE_MODEL_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({option.value})
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-4 flex justify-end space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium border rounded-md hover:bg-muted transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center space-x-2"
              >
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Save</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
