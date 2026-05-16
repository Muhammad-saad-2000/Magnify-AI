"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LayoutTemplate, Library, Settings, Plus, LogOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { SettingsModal } from "@/components/settings/SettingsModal";
import { useAuth } from "@/components/auth/AuthProvider";

const HOME_STATE_STORAGE_KEY = "magnify-home-state";
const emptyHomeModeState = {
  topic: "",
  inputContent: "",
  imageEnabled: false,
  selectedTemplates: {},
  selectedImprovementGoals: [],
  events: [],
  content: null,
};

function clearCurrentHomeModeState() {
  const savedState = sessionStorage.getItem(HOME_STATE_STORAGE_KEY);
  if (!savedState) return;

  try {
    const parsed = JSON.parse(savedState);
    const mode = parsed.mode === "improve" ? "improve" : "generate";
    sessionStorage.setItem(
      HOME_STATE_STORAGE_KEY,
      JSON.stringify({
        ...parsed,
        mode,
        [mode]: emptyHomeModeState,
      })
    );
  } catch (err) {
    console.error("Failed to clear home mode state", err);
    sessionStorage.removeItem(HOME_STATE_STORAGE_KEY);
  }
}

export function Sidebar() {
  const pathname = usePathname();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const { user, signOut } = useAuth();

  const links = [
    { name: "Home", href: "/", icon: Home },
    { name: "Templates", href: "/templates", icon: LayoutTemplate },
    { name: "Library", href: "/library", icon: Library },
  ];

  return (
    <>
      <div className="flex h-screen w-64 flex-col border-r bg-card px-4 py-6 text-card-foreground shadow-sm">
        <div className="mb-8 flex items-center px-2">
          <Image
            src="/cropped_logo.png"
            alt="Magnify AI Logo"
            width={200}
            height={40}
            className="object-contain"
          />
        </div>

        <div className="mb-6">
          <Link
            href="/"
            onClick={(e) => {
              clearCurrentHomeModeState();
              if (pathname === "/") {
                e.preventDefault();
                window.dispatchEvent(new Event("magnify:new-generation"));
              }
            }}
            className="flex w-full items-center justify-center space-x-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" />
            <span>New Creation</span>
          </Link>
        </div>

        <nav className="flex-1 space-y-2">
          {links.map((link) => {
            const Icon = link.icon;
            const isActive = pathname === link.href || pathname.startsWith(`${link.href}/`);
            return (
              <Link
                key={link.name}
                href={link.href}
                className={cn(
                  "flex items-center space-x-3 rounded-lg px-3 py-2 text-sm font-medium transition-all hover:bg-accent hover:text-accent-foreground",
                  isActive ? "bg-accent text-accent-foreground" : "text-muted-foreground"
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{link.name}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2 border-t pt-4">
          <div className="truncate px-3 pb-2 text-xs text-muted-foreground" title={user?.email}>
            {user?.email}
          </div>
          <button 
            onClick={() => setIsSettingsOpen(true)}
            className="flex w-full items-center space-x-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-all hover:bg-accent hover:text-accent-foreground"
          >
            <Settings className="h-4 w-4" />
            <span>Settings</span>
          </button>
          <button
            onClick={signOut}
            className="flex w-full items-center space-x-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-all hover:bg-accent hover:text-accent-foreground"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
      
      <SettingsModal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} />
    </>
  );
}
